import { Euler, Quaternion, Vector3 } from 'three';
import { snapshot, type Angles as Radians3 } from './board';
import { urGame } from './fixture';
import { gameOptions } from './store';
import catalog from '../catalog.json';
import { phaseOf, practice, describeTurn } from './rules';

import { describe, expect, it } from 'vitest';

const orientation = (r: Radians3) =>
  new Quaternion().setFromEuler(new Euler(...r));
function turned(r: Radians3): Radians3 {
  const yaw = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.7);
  const { x, y, z } = new Euler().setFromQuaternion(
    yaw.multiply(orientation(r)),
  );
  return [x, y, z];
}

const step = (args: Partial<Parameters<typeof practice>[0]>) =>
  practice({
    title: 'Ur',
    seed: 'local',
    revision: 0,
    state: null,
    pieces,
    rolls: [0, 0, 0, 0],
    ...args,
  });
const pieces = snapshot(urGame()).map((p) => ({
  ...p,
  orientationId: 'before',
}));
const initial = step({ action: 'Start', pieces, state: null }).state;
const call = (state: typeof initial, action?: string, board = pieces) =>
  step({ state, action, pieces: board });
function stagedBoard(state: typeof initial, board = pieces) {
  const entry = call(state, 'stage', board);
  const target = entry.moves[0];
  return board.map((p) =>
    p.id === target.id ? { ...p, x: target.x, z: target.z } : p,
  );
}
function removeReserves(state: typeof initial) {
  const removal = call(state, 'remove reserves');
  expect(
    removal.setAside.every((m: { parent: string | null }) => m.parent === null),
  ).toBe(true);
  const ids = removal.setAside.map((p: { id: string }) => p.id);
  return {
    state: removal.state,
    board: pieces.filter((p) => !ids.includes(p.id)),
  };
}
const whiteTurn = { ...initial, side: 'white' };
describe('Ur companion', () => {
  it('starts the selected player mode and game length', () => {
    for (const [players, label] of [
      [0, 'Bot vs Bot'],
      [1, 'Player vs Bot'],
      [2, 'Player vs Player'],
    ] as const) {
      const state = step({
        state: null,
        action: 'Start',
        pieces,
        ...gameOptions({ Players: label, 'Game time?': 'Short (3 gems)' }),
      }).state;
      expect(state.players).toBe(players);
      expect(state.count).toBe(3);
      expect(call(state).automatic).toBe('remove reserves');
      const parked = removeReserves(state);
      expect(call(parked.state, undefined, parked.board).automatic).toBe(
        players === 2 ? undefined : 'roll blue',
      );
      expect(
        call({ ...parked.state, side: 'white' }, undefined, parked.board)
          .automatic,
      ).toBe(players === 0 ? 'roll white' : undefined);
    }
  });
  it('removes eight reserves and requests their restoration on reset', () => {
    const { state, board } = removeReserves({ ...initial, count: 3 });
    expect(Object.keys(state.track)).toHaveLength(6);
    expect(board.filter((p) => /^(?:white|blue)/u.test(p.id))).toHaveLength(6);
    expect(call(state, 'Reset', board)).toMatchObject({
      state: { resetting: true },
      restoreReserves: true,
    });
  });
  it('ends a short game when the third gem exits', () => {
    const state = {
      ...whiteTurn,
      count: 3,
      reservesRemoved: true,
      reserves: [
        'blue3',
        'blue4',
        'blue5',
        'blue6',
        'white3',
        'white4',
        'white5',
        'white6',
      ],
      roll: 1,
      track: { ...initial.track, white0: 15, white1: 15, white2: 14 },
    };
    const board = pieces.map((p) =>
      ['white0', 'white1', 'white2'].includes(p.id) ? { ...p, x: 0.2 } : p,
    );
    const shortBoard = board.filter((p) => !state.reserves.includes(p.id));
    expect(call(state, 'move', shortBoard).state.winner).toBe('White');
    expect(
      call(
        { ...state, count: 7, reservesRemoved: false, reserves: [] },
        'move',
        board,
      ).state.winner,
    ).toBeUndefined();
  });
  it('resumes a saved roll without moving any pieces', () => {
    const current = { ...whiteTurn, turn: 7, roll: 3, last: 'Blue moved.' };
    const paused = call(current, 'Stop').state;
    expect(call(paused).buttons).toEqual(['Resume', 'Reset']);
    const resumed = call(paused, 'Resume');
    expect(resumed.moves).toBeUndefined();
    expect(resumed.state).toEqual({ ...current, paused: false });
  });
  it('offers Reset on the setup prompt and restores the whole set in bounded batches', () => {
    const board = pieces.map((p) => ({
      ...p,
      parent: null as string | null,
      x: p.id === 'card' ? p.x : 0.37,
      rotation: p.id === 'card' ? p.rotation : [1, 0, 0],
    }));
    expect(call(null, undefined, board).buttons).toContain('Reset');
    let result = call(null, 'Reset', board);
    let batches = 0;
    while (result.moves && batches++ < 4) {
      expect(result.moves.length).toBeLessThanOrEqual(8);
      for (const move of result.moves)
        Object.assign(
          board.find((p) => p.id === move.id)!,
          move,
        );
      result = call(result.state, 'set up', board);
    }
    expect(batches).toBe(3);
    for (const p of pieces.filter((p) => p.id !== 'board')) {
      const restored = board.find((b) => b.id === p.id)!;
      expect(restored.parent).toBe(p.parent);
      expect(restored.x).toBeCloseTo(p.x);
      expect(restored.z).toBeCloseTo(p.z);
      expect(restored.rotation).toEqual([0, 0, 0]);
    }
    expect(result.state).toBeNull();
    const welcome = call(result.state, undefined, board);
    expect(welcome.buttons).toEqual(['Start']);
    expect(welcome.automatic).toBeUndefined();
    expect(welcome.text).toContain('Welcome to Ur');
  });
  it('starts practice by rolling for Blue before asking the player to act', () => {
    expect(initial.side).toBe('blue');
    expect(call(initial).automatic).toBe('roll blue');
    const rolled = call(initial, 'roll blue');
    expect(rolled.moves).toHaveLength(4);
    const state = { ...initial, roll: 2 };
    const moved = call(state, 'move', stagedBoard(state));
    expect(moved.state.side).toBe('white');
    expect(
      call(
        moved.state,
        undefined,
        pieces.map((p) =>
          p.id === moved.selected
            ? { ...p, x: moved.moves[0].x, z: moved.moves[0].z }
            : p,
        ),
      ).automatic,
    ).toBeUndefined();
  });
  it('invites either player to roll only on the opening Blue turn', () => {
    const state = { ...initial, players: 2 };
    expect(call(state).text).toBe(
      'Whoever wants to go first, roll all 4 dice. Then move a blue gem.',
    );
    expect(call({ ...state, turn: 2 }).text).toBe('Blue, roll all 4 dice.');
  });
  it('separates the handoff and clears the move summary once the player rolls', () => {
    const state = {
      ...whiteTurn,
      last: 'Blue moved 1 space to send one of your gems home.',
    };
    expect(call(state).text).toBe('White, roll all 4 dice.');
    const rolled = pieces.map((p) =>
      p.id.startsWith('die') ? { ...p, orientationId: 'after' } : p,
    );
    const read = call(state, 'read dice', rolled);
    expect(call(read.state, undefined, rolled).text).toMatch(
      /^White rolled, move 4 spaces from home\./,
    );
  });
  it('explains a roll of one in the singular', () => {
    expect(call({ ...whiteTurn, roll: 1 }).text).toMatch(
      /^White rolled, move 1 space from home\./,
    );
  });
  it('offers entry only when a spare and an on-board gem can both move', () => {
    const state = {
      ...whiteTurn,
      roll: 2,
      track: { ...whiteTurn.track, white0: 1 },
    };
    const board = pieces.map((p) =>
      p.id === 'white0' ? { ...p, x: 0.06, z: 0.03 } : p,
    );
    expect(call(state, undefined, board).text).toBe(
      'White rolled, move 2 spaces (new or old).',
    );
    const blocked = { ...state, track: { ...state.track, white0: 2 } };
    expect(
      call(
        blocked,
        undefined,
        board.map((p) => (p.id === 'white0' ? { ...p, z: 0.09 } : p)),
      ).text,
    ).toBe('White rolled, move 2 spaces.');
  });
  it('flags premature, wrong-color and multiple drops without advancing the turn', () => {
    const displaced = (...ids: string[]) =>
      pieces.map((p) => (ids.includes(p.id) ? { ...p, x: 0.06, z: 0.09 } : p));
    expect(call(whiteTurn, undefined, displaced('white0')).text).toContain(
      'Roll first',
    );
    const rolled = { ...whiteTurn, roll: 2 };
    for (const [ids, warning] of [
      [['blue0'], 'blue gem'],
      [['white0', 'white1'], 'one white gem'],
    ] as const) {
      const result = call(rolled, 'move', displaced(...ids));
      expect(result.text).toContain(warning);
      expect(result.state).toBeUndefined();
      expect(result.automatic).toBeUndefined();
    }
    expect(
      call({ ...rolled, roll: 0 }, 'pass', displaced('white0')).state,
    ).toBeUndefined();
    expect(
      call({ ...rolled, roll: 1 }, undefined, displaced('white0')).text,
    ).toBe('Wrong square. Move a white gem 1 space from home.');
    expect(call(rolled, undefined, displaced('white0')).automatic).toBe('move');
  });
  it('keeps the counted roll through a missing gem and extra dice changes', () => {
    const state = { ...whiteTurn, roll: 2 };
    const rerolled = pieces.map((p) =>
      p.id.startsWith('die') ? { ...p, orientationId: 'again' } : p,
    );
    const missing = rerolled.filter((p) => p.id !== 'blue0');
    expect(call(state, 'move', missing).text).toBe(
      'Return the missing pieces.',
    );
    const restored = rerolled.map((p) =>
      p.id === 'white0' ? { ...p, x: 0.06, z: 0.09 } : p,
    );
    const next = call(state, 'move', restored).state;
    expect(next.track.white0).toBe(2);
    expect(next.baseline).toEqual(Array(4).fill('again'));
    expect(next.turn).toBe(state.turn + 1);
  });
  it('waits for all four native rolls, including a repeated face', () => {
    const partial = pieces.map((p) =>
      p.id === 'die0' ? { ...p, orientationId: 'after' } : p,
    );
    expect(call(whiteTurn, undefined, partial).automatic).toBeUndefined();
    const rolled = pieces.map((p) =>
      p.id.startsWith('die') ? { ...p, orientationId: 'after' } : p,
    );
    expect(call(whiteTurn, undefined, rolled).automatic).toBe('read dice');
    expect(call(whiteTurn, 'read dice', rolled).state.roll).toBe(4);
  });
  it.each(['blue', 'white'])(
    'names the %s player in the shared turn log',
    (side) => {
      const color = side === 'blue' ? 'Blue' : 'White';
      const other = side === 'blue' ? 'White' : 'Blue';
      const state = { ...initial, side, players: 2, roll: 1 };
      const board = pieces.map((p) =>
        p.id === side + '0'
          ? { ...p, x: side === 'blue' ? -0.06 : 0.06, z: 0.03 }
          : p,
      );
      const summary = color + ' moved 1 space.';
      expect(call(state, undefined, board).text).toBe(summary);
      const moved = call(state, 'move', board).state;
      const handoff = other + ', roll all 4 dice.';
      expect(describeTurn(state, moved)).toEqual([summary, handoff]);
      expect(call(moved, undefined, board).text).toBe(handoff);
    },
  );
  it('recognizes the white drop and awards a rosette without another control', () => {
    const state = { ...whiteTurn, roll: 4 };
    const board = pieces.map((p) =>
      p.id === 'white0' ? { ...p, x: 0.06, z: 0.21 } : p,
    );
    expect(call(state, undefined, board).buttons).toEqual(['Stop']);
    expect(call(state, undefined, board).automatic).toBe('move');
    const result = call(state, 'move', board);
    expect(result.state.side).toBe('white');
    expect(result.state.track.white0).toBe(4);
    expect(result.state.last).toBe(
      "White moved 4 spaces.\n\nIt's a rosette! White rolls again.",
    );
    expect(result.moves).toEqual([]);
  });
  it('keeps a legal white roll open until a runner lands on its destination', () => {
    const rolled = pieces.map((p) =>
      p.id.startsWith('die') ? { ...p, orientationId: 'after' } : p,
    );
    const waiting = call(whiteTurn, 'read dice', rolled).state;
    for (const action of [undefined, 'move', 'roll blue']) {
      const result = call(waiting, action, rolled);
      expect(result.automatic).toBeUndefined();
      expect(result.state).toBeUndefined();
    }
    const earlyDrop = rolled.map((p) =>
      p.id === 'white0' ? { ...p, x: 0.06, z: 0.21 } : p,
    );
    expect(call(whiteTurn, undefined, earlyDrop).automatic).toBe('read dice');
    expect(call(waiting, undefined, earlyDrop).automatic).toBe('move');
  });
  it('rolls the four board dice then counts every tile around the corner', () => {
    const state = { ...initial, side: 'blue' };
    const result = call(state, 'roll blue');
    expect(result.moves.map((m: { id: string }) => m.id)).toEqual([
      'die0',
      'die1',
      'die2',
      'die3',
    ]);
    expect(result.preview).toBe('Blue is rolling...');
    const track = { ...initial.track, blue0: 3 };
    for (let i = 1; i < 7; i++) track['blue' + i] = 15;
    const board = pieces.map((p) =>
      p.id === 'blue0'
        ? { ...p, x: -0.06, z: 0.15 }
        : p.id.startsWith('blue')
          ? { ...p, x: -0.2 }
          : p,
    );
    const resultMove = call({ ...state, track, roll: 4 }, 'move', board);
    expect(resultMove.preview).toBe('Blue is moving 4 spaces.');
    const move = resultMove.moves[0];
    expect(move.id).toBe('blue0');
    expect(move.fromZero).toBeUndefined();
    expect(
      move.path.map(([x, z]: number[]) => [x, Number(z!.toFixed(2))]),
    ).toEqual([
      [-0.06, 0.21],
      [0, 0.21],
      [0, 0.15],
      [0, 0.09],
    ]);
  });
  it('announces a repeatable Blue move and remembers the selected runner', () => {
    const state = { ...initial, side: 'blue', roll: 3 };
    const board = stagedBoard(state);
    expect(call(state).automatic).toBe('stage');
    const entryPreview = call(state, 'stage');
    expect(entryPreview.moves[0].parent).toBeNull();
    expect(entryPreview.preview).toBe('Blue is bringing in a gem.');
    expect(entryPreview.selected).toBe(entryPreview.moves[0].id);
    const result = call(state, 'move', board);
    expect(result).toEqual(call(state, 'move', board));
    expect(result.preview).toBe('Blue is moving 3 spaces.');
    expect(result.selected).toBe(result.moves[0].id);
    const entry = result.moves[0];
    expect(entry.parent).toBe('board');
    const zero = board.find((p) => p.id === entry.id)!;
    expect(zero.x).toBe(entry.path[0][0]);
    expect(entry.path[0][1] - zero.z).toBeCloseTo(0.06);
    expect(entry.path).toHaveLength(3);
    expect(result.state.selected).toBe(result.selected);
    expect(result.state.last).toBe('Blue moved 3 spaces.');
  });
  it('brings a second blue gem into play when either gem could move', () => {
    const state = {
      ...initial,
      track: { ...initial.track, blue0: 3 },
      roll: 2,
    };
    const board = pieces.map((p) =>
      p.id === 'blue0' ? { ...p, x: -0.06, z: 0.15 } : p,
    );
    const result = call(state, 'move', stagedBoard(state, board));
    expect(result.selected).toBe('blue1');
    expect(result.state.track.blue0).toBe(3);
    expect(result.state.track.blue1).toBe(2);
    expect(result.moves).toHaveLength(1);
  });
  it('explains Blue’s extra roll on a rosette', () => {
    const state = { ...initial, roll: 4 };
    const result = call(state, 'move', stagedBoard(state));
    expect(result.state.side).toBe('blue');
    expect(result.state.last).toBe(
      "Blue moved 4 spaces.\n\nIt's a rosette! Blue rolls again.",
    );
  });
  it('recognizes a manual clear after play, including when paused', () => {
    const state = { ...whiteTurn, track: { ...initial.track, blue0: 1 } };
    for (const paused of [true, false]) {
      expect(call({ ...state, paused }).automatic).toBe('board cleared');
      expect(call({ ...state, paused }, 'board cleared').state).toBeNull();
    }
    expect(call(initial).automatic).toBe('roll blue');
    expect(
      call(
        state,
        undefined,
        pieces.filter((p) => p.id !== 'blue0'),
      ).automatic,
    ).toBeUndefined();
  });
  it('keeps a saved roll when the last active gem misses the board', () => {
    const state = {
      ...whiteTurn,
      roll: 2,
      track: { ...initial.track, white0: 5 },
    };
    const board = pieces.map((p) =>
      p.id === 'white0' ? { ...p, x: 0.12, z: 0.21 } : p,
    );
    const prompt = call(state, undefined, board);
    expect(prompt.automatic).toBeUndefined();
    expect(prompt.text).toContain('Wrong square.');
    expect(call({ ...state, paused: true }, undefined, board).buttons).toEqual([
      'Resume',
      'Reset',
    ]);
  });
  it('keeps the turn open when the last gem tries to exit early', () => {
    const state = {
      ...whiteTurn,
      roll: 1,
      track: { ...initial.track, white0: 13 },
    };
    const board = pieces.map((p) => (p.id === 'white0' ? { ...p, x: 0.2 } : p));
    const result = call(state, undefined, board);
    expect(result.automatic).toBeUndefined();
    expect(result.text).toContain('Wrong square.');
  });
  it('rejects stacked starts and allows opposite private lanes', () => {
    const board = (shared: boolean) =>
      pieces.map((p) =>
        ['blue0', 'white0'].includes(p.id)
          ? { ...p, x: shared ? 0 : p.id === 'blue0' ? -0.06 : 0.06, z: 0.21 }
          : p,
      );
    expect(call(null, 'Start', board(true)).state).toBeUndefined();
    expect(call(null, 'Start', board(false)).state.track).toMatchObject({
      blue0: 4,
      white0: 4,
    });
  });
  it('recognizes a finished Blue position on two-player setup', () => {
    const board = pieces.map((p) =>
      /^blue[0-2]$/.test(p.id) ? { ...p, x: -0.23 } : p,
    );
    const result = step({
      pieces: board,
      state: null,
      action: 'Start',
      players: 2,
      count: 3,
    });
    expect(result.state.winner).toBe('Blue');
    expect(
      call(
        null,
        'Start',
        pieces.filter((p) => p.id !== 'board'),
      ).state,
    ).toBeUndefined();
  });
  it('accepts an exact exit with no gems left on the track', () => {
    const state = {
      ...whiteTurn,
      roll: 1,
      track: { ...initial.track, white0: 14 },
    };
    const board = pieces.map((p) => (p.id === 'white0' ? { ...p, x: 0.2 } : p));
    expect(call(state, 'move', board).state.track.white0).toBe(15);
  });
  it('reconstructs a single Blue move and its rosette from turn states', () => {
    const rolled = { ...initial, roll: 4 };
    const moved = call(rolled, 'move', stagedBoard(rolled)).state;
    expect([
      ...describeTurn(null, initial),
      ...describeTurn(rolled, moved),
    ]).toEqual([
      'Welcome to Ur! You play White.',
      'First to get 7 gems to the exit wins.',
      'Blue moved 4 spaces.',
      "It's a rosette! Blue rolls again.",
    ]);
    expect(describeTurn(null, null)).toEqual([]);
  });
  it('leaves a white on the protected middle rosette', () => {
    const track = { ...initial.track, blue0: 7, white0: 8 };
    const board = pieces.map((p) =>
      p.id === 'blue0'
        ? { ...p, x: 0, z: 0.09 }
        : p.id === 'white0'
          ? { ...p, x: 0, z: 0.03 }
          : p,
    );
    const result = call(
      { ...initial, track, side: 'blue', roll: 1 },
      'move',
      stagedBoard({ ...initial, track, side: 'blue', roll: 1 }, board),
    );
    expect(result.selected).toBe('blue1');
    expect(result.state.track.white0).toBe(8);
  });
});

it('scores the catalog faces after a table-axis turn and rolls only missing dice', () => {
  const faces = catalog.pieces[0]!.faces;
  const rotations = faces.map((face) => face.rotation as unknown as Radians3);
  const board = pieces.map((p) =>
    p.id.startsWith('die')
      ? {
          ...p,
          orientationId: 'after',
          rotation: turned(rotations[Number(p.id.at(-1))]!),
        }
      : p,
  );
  expect(call(whiteTurn, 'read dice', board).state.roll).toBe(2);
  const partial = board.map((p) =>
    p.id === 'die3' ? { ...p, orientationId: 'before' } : p,
  );
  const prompt = call(whiteTurn, undefined, partial);
  expect(prompt.buttons[0]).toEqual({
    id: 'roll white',
    label: 'Roll the remaining 1 die',
  });
  for (const [i, rotation] of rotations.entries()) {
    const rolled = step({
      state: whiteTurn,
      action: 'roll white',
      pieces: partial,
      rolls: [i / rotations.length],
    });
    expect(rolled.moves.map((m: { id: string }) => m.id)).toEqual(['die3']);
    expect(
      orientation(rolled.moves[0].rotation).angleTo(
        orientation(turned(rotation)),
      ),
    ).toBeLessThan(1e-6);
    expect(rolled.state.roll).toBe(1 + Number(faces[i]!.name));
  }
});

it('scores all 256 combinations of the four catalog dice, including repeated faces', () => {
  const faces = catalog.pieces[0]!.faces;
  for (let code = 0; code < 256; code++) {
    let total = 0;
    const board = pieces.map((p) => {
      if (!p.id.startsWith('die')) return p;
      const face = faces[(code >> (2 * Number(p.id.at(-1)))) & 3]!;
      total += Number(face.name);
      return { ...p, orientationId: 'after', rotation: face.rotation };
    });
    expect(call(whiteTurn, undefined, board).automatic).toBe('read dice');
    const scored = call(whiteTurn, 'read dice', board).state;
    expect(scored.roll).toBe(total);
    expect(call(scored, undefined, board).automatic).toBe(
      total ? undefined : 'pass',
    );
  }
});

it('finishes every partial roll using only the dice still outstanding', () => {
  for (let mask = 0; mask < 15; mask++) {
    const board = pieces.map((p) =>
      p.id.startsWith('die') && mask & (1 << Number(p.id.at(-1)))
        ? { ...p, orientationId: 'after' }
        : p,
    );
    const missing = board.filter(
      (p) => p.id.startsWith('die') && p.orientationId === 'before',
    );
    const result = call(whiteTurn, 'roll white', board);
    expect(result.moves.map((m: { id: string }) => m.id).sort()).toEqual(
      missing.map((p) => p.id).sort(),
    );
  }
});

it.each([3, 7])(
  'plays complete %i-gem games using only the suggested actions',
  (count) => {
    for (let round = 0; round < 8; round++) {
      let state = { ...initial, players: 0, count, round };
      let board = pieces;
      if (count === 3) ({ state, board } = removeReserves(state));
      for (let i = 0; i < 1500 && !state.winner; i++) {
        const prompt = call(state, undefined, board);
        if (!prompt.automatic) throw Error(prompt.text);
        const next = call(state, prompt.automatic, board);
        state = next.state;
        if (next.moves)
          board = board.map((p) => {
            const move = next.moves.find((m: { id: string }) => m.id === p.id);
            if (!move) return p;
            return {
              ...p,
              ...move,
              orientationId: move.rotation ? String(i) : p.orientationId,
            };
          });
      }
      expect(state.winner).toMatch(/^(Blue|White)$/);
    }
  },
);

it('derives phases from existing saved turns, including zero rolls and interrupted resets', () => {
  expect(phaseOf(null).kind).toBe('setup');
  expect(phaseOf(initial).kind).toBe('roll');
  expect(phaseOf({ ...initial, roll: 0 })).toEqual({ kind: 'move', roll: 0 });
  expect(phaseOf({ ...initial, winner: 'Blue' })).toEqual({
    kind: 'won',
    winner: 'Blue',
  });
  const reset = { resetting: true } as const;
  expect(phaseOf(reset).kind).toBe('resetting');
  const paused = call(reset, 'Stop').state;
  expect(phaseOf(paused).kind).toBe('paused');
  expect(phaseOf(call(paused, 'Resume').state).kind).toBe('resetting');
});

it('waits for a misplaced piece before a bot passes on zero', () => {
  const state = { ...initial, roll: 0 };
  const moved = pieces.map((p) => (p.id === 'white0' ? { ...p, x: 0 } : p));
  expect(call(state, undefined, moved).automatic).toBeUndefined();
  expect(call(state, 'pass', moved).state).toBeUndefined();
  expect(call(state).automatic).toBe('pass');
});

it('resets a full stack from the top without dropping a support first', () => {
  const board = pieces.filter((p) => ['card', 'board'].includes(p.id));
  for (const p of pieces) {
    if (p.id !== 'board' && p.id !== 'card')
      board.push({ ...p, x: 0, z: 0, parent: board.at(-1)!.id });
  }
  let result = call(null, 'Reset', board);
  let steps = 0;
  while (result.moves && steps++ < board.length) {
    expect(result.moves).toHaveLength(1);
    const move = result.moves[0];
    expect(move.parent).toBe(move.id.startsWith('die') ? 'card' : null);
    expect(board.some((p) => p.parent === move.id)).toBe(false);
    Object.assign(
      board.find((p) => p.id === move.id)!,
      move,
    );
    result = call(result.state, 'set up', board);
  }
  expect(steps).toBe(18);
  expect(result.state).toBeNull();
});

it('starts every gem on the table and resets stale board attachments', () => {
  const gems = pieces.filter((p) => /^(blue|white)/.test(p.id));
  expect(gems).toHaveLength(14);
  expect(gems.every((p) => p.parent === null)).toBe(true);
  const stale = pieces.map((p) =>
    p.id === 'blue0' ? { ...p, parent: 'board' } : p,
  );
  expect(call(null, 'Reset', stale).moves).toMatchObject([
    { id: 'blue0', parent: null },
  ]);
});

it('returns a captured gem to the table', () => {
  const state = {
    ...initial,
    roll: 1,
    track: { ...initial.track, blue0: 4, white0: 5 },
  };
  const board = pieces.map((p) =>
    p.id === 'blue0' || p.id === 'white0'
      ? { ...p, x: p.id === 'blue0' ? -0.06 : 0, z: 0.21, parent: 'board' }
      : p,
  );
  expect(call(state, 'move', board).moves).toMatchObject([
    { id: 'blue0', parent: 'board' },
    { id: 'white0', parent: null },
  ]);
});

it('places the bot’s finishing gem on the table', () => {
  const state = {
    ...initial,
    roll: 1,
    track: { ...initial.track, blue0: 14 },
  };
  const board = pieces.map((p) =>
    p.id === 'blue0' ? { ...p, x: -0.06, z: -0.15, parent: 'board' } : p,
  );
  expect(call(state, 'move', board).moves).toMatchObject([
    { id: 'blue0', x: -0.2, parent: null },
  ]);
});
