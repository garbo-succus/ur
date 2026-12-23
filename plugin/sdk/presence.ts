import {
  createOrientationPreview,
  orientationPreviewOperations,
} from '@probability-nz/play/src/model/orientation-preview';
import { gestureCue } from '@probability-nz/play/src/presence/gesture';
import { PlayPresence } from '@probability-nz/play/src/presence/play-presence';
import type { Channels } from '@probability-nz/play/src/presence/channels';
import type { PresenceHandle } from '@automerge/automerge-repo';

import { publicScriptPieces } from './board';
import { moveIntentOperations } from '@probability-nz/play/src/presence/operations';
import { documentPositionForDrop } from '@probability-nz/play/src/model/piece-actions';
import type { liveGame } from '@probability-nz/play/src/model/live-game';
import type { Move } from './evaluate';

export function companion(game: ReturnType<typeof liveGame>, origin: string) {
  const seed = `companion:${game.url}`;
  const peer = new PlayPresence<Channels>({
    handle: game as typeof game & PresenceHandle,
  });
  let lastPreview = '';
  // Use the same tie break as Play's companion display.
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
    const selection = selected.flatMap((id) => {
      const piece = pieces.get(id);
      return piece ? [piece.objectId] : [];
    });
    const targets = rotations.map((m) => pieces.get(m.id)!);
    const from = createOrientationPreview(targets, targets);
    const to = {
      ...from,
      members: from.members.map((member, i) => ({
        ...member,
        rotation: rotations[i]!.rotation!,
      })),
    };
    const ops = rotations.length
      ? orientationPreviewOperations(to)
      : moves.flatMap((m) => {
          const source = pieces.get(m.id);
          const parent = m.parent ? pieces.get(m.parent) : null;
          if (!source || parent === undefined) {
            throw Error('Missing preview piece.');
          }
          return moveIntentOperations({
            piece: source.objectId,
            parent: parent?.objectId ?? null,
            position: documentPositionForDrop(parent, [m.x, 0, m.z]),
          });
        });
    const key = JSON.stringify([selection, ops, rotations.length]);
    if (peer.running && key === lastPreview) return;
    lastPreview = key;
    if (peer.running) {
      peer.broadcast({ sel: selection, ops });
    } else {
      peer.start({
        initialState: {
          user: { color: '#143393', seed },
          sel: selection,
          view: null,
          cursors: {},
          text: null,
          'tldraw-prob': null,
          ops,
        },
        heartbeatMs: 1500,
        peerTtlMs: 7500,
      });
    }
    if (rotations.length && leading())
      peer.broadcastGesture(gestureCue({ kind: 'Roll', from, to }));
  }
  return { publish, leading };
}
