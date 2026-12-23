import {
  change,
  clone,
  view,
  type Doc,
  type Heads,
} from '@automerge/automerge';
import type { GameDocument, KeyedGame } from '@probability-nz/game-schema';
import { locateMutablePiece } from '@probability-nz/play/src/model/document';
import {
  editTree,
  pieceId,
  projectGame,
  projection,
} from '@probability-nz/play/src/model/live-game';
import { gesture, pieceKeys } from '@probability-nz/play/src/model/keyed-game';
import {
  applyDrops,
  documentPositionForDrop,
} from '@probability-nz/play/src/model/piece-actions';
import { publicScriptPieces } from './board';
import { validMove, type Move } from './evaluate';

export interface EditRecord {
  heads: Heads;
  moves: Move[];
  revision: number;
}

export function validReserves(moves: unknown): moves is Move[] {
  return (
    Array.isArray(moves) &&
    moves.length > 0 &&
    moves.length <= 8 &&
    moves.every(
      (m) => validMove(m) && !m.rotation && !m.path && m.locked === undefined,
    ) &&
    new Set(moves.map((m) => m.id)).size === moves.length
  );
}

// All peers make the same two changes against the same historical pieces.
// Merging a replay after a refresh or partition cannot insert another copy.
export async function reserveEdit(
  doc: Doc<GameDocument>,
  record: EditRecord,
  restore: boolean,
) {
  if (!validReserves(record.moves)) throw Error('Invalid reserve pieces.');
  const { base, table, entries } = await prepareEdit(doc, record, true);
  const { poses } = projection(table)!;
  const remove = gesture(
    poses,
    entries.map(({ source }) => ({ id: source.objectId, at: null })),
  );
  const removed = change(base, { time: 0 }, remove);
  if (!restore) return projectGame(removed);
  const place = gesture(
    poses,
    entries.map(({ source, parent, move }) => {
      const [x, , z] = documentPositionForDrop(parent, [move.x, 0, move.z]);
      return {
        id: source.objectId,
        at: [x, parent?.objectId ?? null, z] as const,
      };
    }),
  );
  return projectGame(
    change(removed, { time: 0 }, (draft) => {
      place(draft);
      for (const { source } of entries) {
        const row = draft.pieces[source.objectId];
        if (row.tags?.['plugin-lock']) {
          delete (row.tags as Record<string, boolean>)['plugin-lock'];
          Reflect.deleteProperty(row, 'fixed');
        }
      }
    }),
  );
}

// A pending action can be completed by any tab. Replay it with one actor and
// timestamp so simultaneous commits have identical Automerge rotation IDs.
async function prepareEdit(
  doc: Doc<GameDocument>,
  record: EditRecord,
  reserves: boolean,
) {
  const scope = reserves ? 'plugin reserves/' : 'plugin move/';
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(scope + JSON.stringify(record)),
  );
  const actor = Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');

  const base = clone(
    view(doc, record.heads) as unknown as Doc<KeyedGame>,
    actor,
  );
  const table = projectGame(base);
  const pieces = publicScriptPieces(table);
  const ids = new Set(record.moves.map((m) => pieces.get(m.id)?.objectId));
  const entries = record.moves.map((move) => {
    const source = pieces.get(move.id);
    const parent = move.parent === null ? null : pieces.get(move.parent);
    if (
      !source ||
      parent === undefined ||
      source === parent ||
      (reserves && parent && ids.has(parent.objectId)) ||
      (source.piece.fixed &&
        !(
          source.piece.tags?.['plugin-lock'] &&
          (reserves || move.locked === false)
        )) ||
      source.piece.children.some((child) => !ids.has(pieceId(child)!))
    )
      throw Error(
        reserves ? 'Piece cannot be set aside.' : 'Piece cannot be moved.',
      );
    return { source, parent, move };
  });
  return { base, table, entries };
}

export async function moveEdit(doc: Doc<GameDocument>, record: EditRecord) {
  const { base, table, entries } = await prepareEdit(doc, record, false);
  const drops = entries.flatMap(({ source, parent: destination, move: m }) => {
    if (
      source.parent === (destination?.objectId ?? null) &&
      Math.abs(source.worldPosition[0] - m.x) < 1e-8 &&
      Math.abs(source.worldPosition[2] - m.z) < 1e-8
    )
      return [];
    const worldPosition = [m.x, 0, m.z] as const;
    return [{ source, destination, worldPosition }];
  });

  return projectGame(
    change(base, { time: 0 }, (draft) =>
      editTree(draft, projection(table)!, pieceKeys(), (d) => {
        for (const { source, move: m } of entries) {
          const target = locateMutablePiece(d, source.objectId, source.path);
          if (!target) throw Error('Piece cannot be moved.');
          const { piece } = target;
          if (m.rotation) {
            // A repeated face still needs a new Automerge rotation ID.
            Object.assign(draft.pieces[source.objectId], {
              rotation: [...m.rotation],
            });
          }
          if (m.locked === true) {
            piece.fixed = true;
            const tags = (piece.tags ??= {}) as Record<string, boolean>;
            tags['plugin-lock'] = true;
          } else if (m.locked === false && piece.tags?.['plugin-lock']) {
            delete piece.fixed;
            delete (piece.tags as Record<string, boolean>)['plugin-lock'];
          }
        }
        applyDrops(d, drops);
      }),
    ),
  );
}
