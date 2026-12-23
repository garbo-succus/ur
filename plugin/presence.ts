import {
  Presence,
  type DocHandle,
  type PresenceHandle,
} from '@automerge/automerge-repo';
import type { Game } from './connect';
import { publicScriptPieces } from './board';
import type { Move } from './evaluate';

let sequence = 0;

export function companion(game: DocHandle<Game>, origin: string) {
  const seed = 'companion:' + game.url;
  const handle = game as DocHandle<Game> & PresenceHandle;
  const peer = new Presence<{
    user: { color: string; seed: string };
    sel: string[];
    ops: unknown[];
    view: null;
    cursors: object;
    text: null;
    'tldraw-prob': null;
  }>({ handle });
  let lastPreview = '';
  const leading = () =>
    !peer.running ||
    !Object.values(peer.getPeerStates().value).some(
      (p) => p.originId < origin && p.value?.user?.seed === seed,
    );
  function publish(
    active: boolean,
    selected: string[] = [],
    moves: Move[] = [],
    rotations: Move[] = [],
  ) {
    if (!active) {
      peer.stop();
      lastPreview = '';
      return;
    }
    const pieces = publicScriptPieces(game.doc()!);
    function token(id: string) {
      const p = pieces.get(id);
      if (!p) throw Error('Missing preview piece.');
      return p;
    }
    const sel = selected.flatMap((id) => pieces.get(id)?.key ?? []);
    const dice = rotations.map((m) => token(m.id));
    const ops = rotations.length
      ? rotations.map((m, i) => ({
          action: 'put',
          path: [dice[i].key, 'rotation'],
          value: m.rotation,
        }))
      : moves.map((m) => {
          const parent = m.parent ? token(m.parent) : null;
          return {
            action: 'put',
            path: [token(m.id).key, 'at'],
            value: [
              m.x - (parent?.x ?? 0),
              parent?.key ?? null,
              m.z - (parent?.z ?? 0),
            ],
          };
        });
    const key = JSON.stringify([sel, ops]);
    if (peer.running && key === lastPreview) return;
    lastPreview = key;
    if (peer.running) {
      peer.broadcast('sel', sel);
      peer.broadcast('ops', ops);
    } else {
      peer.start({
        initialState: {
          user: { color: '#143393', seed },
          sel,
          ops,
          view: null,
          cursors: {},
          text: null,
          'tldraw-prob': null,
        },
        heartbeatMs: 1500,
        peerTtlMs: 7500,
      });
    }
    if (dice.length && leading()) {
      const ids = new Set(dice.map((d) => d.key));
      const value = {
        kind: 'Roll',
        ids: dice
          .filter((d) => !d.parent || !ids.has(d.parent))
          .map((d) => d.key),
        turns: dice.map((d, i) => [
          d.key,
          d.rotation,
          rotations[i].rotation,
          !!d.parent && ids.has(d.parent),
        ]),
        seed: crypto.getRandomValues(new Uint32Array(1))[0],
      };
      handle.broadcast({
        __presence: { type: 'gesture', value, sequence: ++sequence },
      });
    }
  }
  return { publish, leading };
}
