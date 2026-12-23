import { diceFaces } from './dice';
import { type Move, type Result, type Input } from './evaluate';
import catalog from '../catalog.json';
type Side = 'blue' | 'white';
type Track = Record<string, number>;
interface Playing {
  side: Side;
  turn: number;
  round: number;
  players: number;
  count: number;
  baseline: (string | null)[];
  roll: number | null;
  track: Track;
  paused?: boolean;
  last?: string;
  selected?: string;
  reserves?: string[];
  reservesRemoved?: boolean;
  winner?: string;
}
export type GameState = Playing | { resetting: true; paused?: boolean } | null;

// Derive the phase from the existing turn rather than persisting it twice.
type Phase =
  | { kind: 'setup' }
  | { kind: 'resetting' }
  | { kind: 'paused' }
  | { kind: 'won'; winner: string }
  | { kind: 'roll' }
  | { kind: 'move'; roll: number };

export function phaseOf(state: GameState): Phase {
  if (!state) return { kind: 'setup' };
  if (state.paused) return { kind: 'paused' };
  if ('resetting' in state) return { kind: 'resetting' };
  if (state.winner) return { kind: 'won', winner: state.winner };
  return state.roll === null
    ? { kind: 'roll' }
    : { kind: 'move', roll: state.roll };
}

type Piece = Input<GameState>['pieces'][number];
type UrInput = Input<GameState> & {
  players?: number;
  count?: number;
  rolls: number[];
};

const faces = catalog.pieces.find(
  (p) => p.src === 'pieces/ur-dice.gltf',
)!.faces;
const { scoreFace, rollDice } = diceFaces(faces);
const colorOf = (side: Side) => (side === 'blue' ? 'Blue' : 'White');
const isHuman = (side: Side, players: number) =>
  side === 'blue' ? players === 2 : players > 0;
const rollPrompt = ({ players, turn, side }: Playing) =>
  players === 2 && turn === 1 && side === 'blue'
    ? 'Whoever wants to go first, roll all 4 dice. Then move a blue gem.'
    : colorOf(side) + ', roll all 4 dice.';

const team = (id: string): Side => (id.startsWith('white') ? 'white' : 'blue');
const isSharedSquare = (n: number) => n >= 5 && n <= 12;
const home = (id: string): [number, number] => [
  (team(id) === 'white' ? 1 : -1) * 0.15,
  (Number(id.slice(-1)) - 3) * 0.035,
];
function square(id: string, n: number): [number, number] {
  if (!n) return home(id);
  const side = team(id) === 'white' ? 1 : -1;
  if (n === 15) return [side * 0.2, home(id)[1]];
  const row = n <= 4 ? 4 - n : n <= 12 ? n - 5 : 20 - n;
  return [isSharedSquare(n) ? 0 : side * 0.06, 0.21 - row * 0.06];
}

const commit = (next: GameState, moves?: Move[]) => ({
  state: next,
  moves,
});

function resetBoard(pieces: Piece[], card?: Piece) {
  const targets: Move[] = [];
  const parents = new Set<string>();
  for (const p of pieces) {
    const die = p.id.startsWith('die');
    const parent = die && card ? card.id : null;
    const index = Number(p.id.slice(3));
    const [x, z] = die
      ? [
          (card?.x ?? 0) + (index % 2 ? 0.018 : -0.018),
          (card?.z ?? -0.33) + (index >= 2 ? 0.017 : -0.017),
        ]
      : home(p.id);
    if (
      Math.abs(p.x - x) < 1e-8 &&
      Math.abs(p.z - z) < 1e-8 &&
      p.parent === parent &&
      !p.locked &&
      p.rotation.every((n) => n === 0)
    )
      continue;
    if (p.parent) parents.add(p.parent);
    targets.push({
      id: p.id,
      x,
      z,
      parent,
      rotation: [0, 0, 0],
      ...(p.locked ? { locked: false } : {}),
    });
  }
  if (!targets.length) return commit(null);
  // Lift stacked pieces first. The runner accepts eight moves per change.
  const moves = targets.filter((m) => !parents.has(m.id)).slice(0, 8);
  return commit({ resetting: true }, moves);
}

// One evaluation reads the public table. Only an accepted action changes state.
export function practice(input: UrInput): Result<GameState> {
  const {
    title,
    rolls,
    state: saved,
    pieces,
    action,
    seed,
    revision,
    count = 7,
  } = input;
  const phase = phaseOf(saved);
  const state = saved && 'resetting' in saved ? null : saved;

  const allGems = pieces.filter((p) => /^(blue|white)[0-6]$/.test(p.id));
  const gems = allGems.filter((p) => !state?.reserves?.includes(p.id));
  const dice = pieces.filter((p) => /^die[0-3]$/.test(p.id));
  const players = state?.players ?? input.players ?? 1;
  function at(p: Piece, n: number) {
    const white = team(p.id) === 'white';
    if (n === 15 && (white || players === 2))
      return (white ? p.x : -p.x) > 0.18;
    const [x, z] = square(p.id, n);
    return Math.hypot(p.x - x, p.z - z) < 0.029;
  }
  const baseline = dice.map((p) => p.orientationId);
  const show = (text: string, automatic?: string) => ({
    text,
    buttons: ['Stop'],
    automatic,
    active: state?.players !== 2,
    selected: state?.selected,
  });
  const setup = 'Set out the dice and gems.';
  const removed = state?.reservesRemoved === true;
  const complete =
    pieces.some((p) => p.id === 'board') &&
    dice.length === 4 &&
    (removed
      ? allGems.length === 6 && gems.length === 6
      : allGems.length === 14);
  if (action === 'Stop' && saved) return commit({ ...saved, paused: true });
  const unpack = phase.kind === 'setup' && allGems.some((p) => p.locked);
  if (action === 'Reset' || unpack || phase.kind === 'resetting') {
    if (removed)
      return { ...commit({ resetting: true }), restoreReserves: true };
    if (!complete)
      return { text: 'Return missing pieces to reset.', buttons: [] };
    if (action !== 'set up' && action !== 'Reset')
      return show('Setting out the pieces…', 'set up');
    return resetBoard(
      [...allGems, ...dice],
      pieces.find((p) => p.id === 'card'),
    );
  }
  const ready = complete && gems.every((p) => at(p, 0));
  const displaced = state ? gems.filter((p) => !at(p, state.track[p.id])) : [];
  // A stray drop or a legal exit can also leave the track empty.
  if (ready && displaced.length) {
    if (action === 'board cleared') return commit(null);
    return show('', 'board cleared');
  }
  if (saved?.paused) {
    if (action === 'Resume') return commit({ ...saved, paused: false });
    return {
      text: 'Game stopped.',
      buttons: ['Resume', 'Reset'],
      active: false,
    };
  }
  if (!state) {
    const buttons = ready ? ['Start'] : ['Start', 'Reset'];
    const prompt = (text: string) => ({ text, buttons, active: false });
    if (action !== 'Start')
      return prompt(
        ready
          ? `Welcome to ${title?.slice(0, 120) || 'Ur'}! This is one of the world’s oldest known board games.\n\nRace the gems to the exit.`
          : setup,
      );
    if (!complete) return prompt(setup);
    const squares = Array.from({ length: 16 }, (_, i) => i);
    const track: Track = {};
    const occupied = new Set<number | string>();
    for (const p of gems) {
      const id = p.id;
      const n = squares.find((i) => at(p, i));
      if (n === undefined) return prompt('Place gems on squares or at home.');
      track[id] = n;
      if (n === 0 || n === 15) continue;
      const squareId = isSharedSquare(n) ? n : team(id) + n;
      if (occupied.has(squareId))
        return prompt('Place only one gem on each square.');
      occupied.add(squareId);
    }
    const sides = ['blue', 'white'] as const;
    const positions = (side: Side) =>
      gems.filter((p) => team(p.id) === side).map((p) => track[p.id]);
    if (
      sides.some((side) => positions(side).filter((n) => n > 0).length > count)
    )
      return prompt('Reset the board for a short game.');
    const finished = sides.filter(
      (side) => positions(side).filter((n) => n === 15).length === count,
    );
    if (finished.length === 2) return prompt(setup);
    return commit({
      side: ready ? 'blue' : 'white',
      turn: 1,
      round: revision ?? 0,
      roll: null,
      baseline,
      track,
      count,
      players,
      ...(finished[0] && { winner: colorOf(finished[0]) }),
    });
  }
  if (state.count === 3 && !removed && complete) {
    if (action !== 'remove reserves') return show('', 'remove reserves');
    const reserves =
      state.reserves ??
      ['blue', 'white'].flatMap((side) =>
        allGems
          .filter((p) => team(p.id) === side && state.track[p.id] === 0)
          .map((p) => p.id)
          .sort()
          .slice(-4),
      );
    const track = { ...state.track };
    for (const id of reserves) delete track[id];
    const setAside = reserves.map((id) => {
      const [x, z] = home(id);
      return { id, x, z, parent: null };
    });
    return {
      ...commit({ ...state, track, reserves, reservesRemoved: true }),
      setAside,
    };
  }
  if (phase.kind === 'won')
    return { text: phase.winner + ' wins.', buttons: ['Reset'], active: false };
  const { side, turn, track } = state;
  const other = side === 'white' ? 'blue' : 'white';
  if (!complete) return show('Return the missing pieces.');
  const human = isHuman(side, players);
  const color = colorOf(side);
  const settled = displaced.length === 0;
  if (human && displaced.some((p) => team(p.id) !== side))
    return show('Put the ' + other + ' gem back.');
  if (human && displaced.length > 1)
    return show('Put all but one ' + side + ' gem back.');
  const advance = (nextSide: Side, last: string): Playing => ({
    ...state,
    last,
    side: nextSide,
    turn: turn + 1,
    roll: null,
    baseline,
  });
  if (phase.kind === 'roll') {
    const remaining: Piece[] = [];
    let subtotal = 0;
    for (const [i, die] of dice.entries()) {
      if (human && die.orientationId !== state.baseline[i]) {
        const score = scoreFace(die.rotation);
        if (Number.isFinite(score)) {
          subtotal += score;
          continue;
        }
      }
      remaining.push(die);
    }
    if (!remaining.length) {
      if (action !== 'read dice')
        return show('Counting white tips…', 'read dice');
      return commit({ ...state, last: '', roll: subtotal });
    }
    if (!settled)
      return show(
        human
          ? 'Put the gem back. Roll first.'
          : 'Put the gem back for ' + color + '.',
      );
    const command = 'roll ' + side;
    if (action !== command) {
      if (!human) return show(color + ' is rolling...', command);
      const n = remaining.length;
      const label =
        n === 4
          ? 'Roll all 4 dice'
          : `Roll the remaining ${n} ${n === 1 ? 'die' : 'dice'}`;
      return {
        ...show(n === 4 ? rollPrompt(state) : label + '.'),
        buttons: [{ id: command, label }, 'Stop'],
      };
    }
    const { moves, roll } = rollDice(
      remaining,
      human ? rolls : `${seed}/${state.round ?? 0}/${turn}`,
    );
    return {
      ...commit({ ...state, last: '', roll: subtotal + roll }, moves),
      preview: color + ' is rolling...',
      selected: remaining[0].id,
    };
  }
  if (phase.kind !== 'move') throw Error('Invalid turn phase.');
  const { roll } = phase;
  const ids = Object.keys(track);
  const mine = ids.filter((id) => team(id) === side);
  const opponentAt = (end: number) =>
    isSharedSquare(end) &&
    ids.find((id) => team(id) === other && track[id] === end);
  const rosette = (end: number) => [4, 8, 14].includes(end);
  const deployed = mine.filter((id) => track[id] > 0).length;
  const legal = mine
    .filter((id) => {
      if (!roll || (!track[id] && deployed >= (state.count ?? 7))) return false;
      const end = track[id] + roll;
      if (end === 15) return true;
      if (end > 15 || (end === 8 && opponentAt(end))) return false;
      return !mine.some((j) => track[j] === end);
    })
    .sort();
  if (!legal.length) {
    if (!settled) return show('No legal move. Put the gem back.');
    const pass =
      roll === 0
        ? color + ' rolled zero and passed.'
        : color + ' rolled ' + roll + ' and had no legal move.';
    if (action !== 'pass') return show(pass, 'pass');
    return commit(advance(other, pass));
  }
  const activeGems = mine.filter(
    (id) => track[id] > 0 && track[id] < 15,
  ).length;
  const score = (id: string) => {
    const end = track[id] + roll;
    return (
      (rosette(end) ? 100 : 0) +
      (opponentAt(end) ? 50 : 0) +
      (end === 15 ? 30 : 0) +
      (activeGems < 2 && track[id] === 0 ? 20 : 0) +
      track[id]
    );
  };
  const id = !human
    ? legal.sort((a, b) => score(b) - score(a))[0]
    : legal.find((id) =>
        gems.some((p) => p.id === id && at(p, track[id] + roll)),
      );
  const distance = roll + (roll === 1 ? ' space' : ' spaces');
  if (!id) {
    const canEnter = legal.some((key) => track[key] === 0);
    const canAdvance = legal.some((key) => track[key] > 0);
    const destination = !canAdvance
      ? ' from home'
      : canEnter
        ? ' (new or old)'
        : legal.every((key) => track[key] + roll === 15)
          ? ' to the exit'
          : '';
    return show(
      (settled
        ? color + ' rolled, move '
        : 'Wrong square. Move a ' + side + ' gem ') +
        distance +
        destination +
        '.',
    );
  }
  const entering = !human && track[id] === 0;
  const [entryX, firstZ] = square(id, 1);
  const entryZ = firstZ - 0.06;
  const gem = gems.find((p) => p.id === id);
  if (!gem) return show('Return the missing pieces.');
  const staged = entering && Math.hypot(gem.x - entryX, gem.z - entryZ) < 1e-8;
  if (displaced.some((p) => p.id !== id || (!human && !staged)))
    return show('Put the other gems back.');
  if (entering && !staged) {
    if (action !== 'stage')
      return show(color + ' is bringing in a gem.', 'stage');
    return {
      ...commit({ ...state, selected: id }, [
        { id, x: entryX, z: entryZ, parent: null },
      ]),
      preview: color + ' is bringing in a gem.',
      selected: id,
    };
  }
  const end = track[id] + roll;
  const captured = opponentAt(end);
  const preview = color + ' is moving ' + distance + '.';
  if (action !== 'move')
    return show(!human ? preview : color + ' moved ' + distance + '.', 'move');
  const nextTrack = { ...track, [id]: end };
  const moves: Move[] = [];
  function place(id: string, n: number) {
    const [x, z] = square(id, n);
    moves.push({
      id,
      x,
      z,
      parent: n > 0 && n < 15 ? 'board' : null,
    });
  }
  // The player has already moved their gem. Normalize its placement only
  // on capture, when the ordinary drop may have stacked it on the other piece.
  if (!human || captured) place(id, end);
  if (!human) {
    if (entering) moves[0].fromZero = true;
    moves[0].path = Array.from({ length: roll }, (_, i) =>
      square(id, track[id] + i + 1),
    );
  }
  if (captured) {
    nextTrack[captured] = 0;
    place(captured, 0);
  }
  const capture = colorOf(other) + '’s gem goes home.';
  const messages = [color + ' moved ' + distance + '.'];
  if (rosette(end)) messages.push("It's a rosette! " + color + ' rolls again.');
  if (captured) messages.push(capture);
  if (end === 15) messages.push(color + ' reached the exit.');
  const next = advance(rosette(end) ? side : other, messages.join('\n\n'));
  next.track = nextTrack;
  if (!human) next.selected = id;
  if (mine.filter((j) => nextTrack[j] === 15).length >= (state.count ?? 7))
    next.winner = color;
  const result = commit(next, moves);
  return moves.length
    ? { ...result, preview: human ? capture : preview, selected: id }
    : result;
}

export function describeTurn(before: GameState, after: GameState): string[] {
  if (!after || !('track' in after)) return [];
  if (!before)
    return [
      after.players === 1 ? 'Welcome to Ur! You play White.' : 'Welcome to Ur!',
      `First to get ${after.count} gems to the exit wins.`,
    ];
  if (!!before.paused !== !!after.paused)
    return [after.paused ? 'Game stopped.' : 'Game resumed.'];
  if (!('track' in before) || after.turn !== before.turn + 1) return [];
  const lines = after.last?.split('\n\n') ?? [];
  if (!after.winner && isHuman(after.side, after.players))
    lines.push(rollPrompt(after));
  return lines;
}
