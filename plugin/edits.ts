import {
  change,
  clone,
  view,
  ImmutableString,
  type Doc,
  type Heads,
} from '@automerge/automerge';
import type { Game, Piece } from './connect';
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
  doc: Doc<Game>,
  record: EditRecord,
  restore: boolean,
) {
  if (!validReserves(record.moves)) throw Error('Invalid reserve pieces.');
  const { base, entries } = await prepareEdit(doc, record, true);
  const removed = change(base, { time: 0 }, (draft) => {
    for (const { source } of entries) draft.pieces[source.key].at = null;
  });
  if (!restore) return removed;
  return change(removed, { time: 0 }, (draft) => {
    for (const { source, at } of entries) {
      const row = draft.pieces[source.key];
      row.at = at;
      unlock(row);
    }
  });
}

function unlock(row: Piece) {
  if (row.tags?.['plugin-lock']) {
    delete row.tags['plugin-lock'];
    delete row.fixed;
  }
}

// A pending action can be completed by any tab. Replay it with one actor and
// timestamp so simultaneous commits have identical Automerge rotation IDs.
async function prepareEdit(
  doc: Doc<Game>,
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

  const base = clone(view(doc, record.heads), actor);
  const pieces = publicScriptPieces(base);
  const ids = new Set(record.moves.map((m) => pieces.get(m.id)?.key));
  const entries = record.moves.map((move) => {
    const source = pieces.get(move.id);
    const parent = move.parent === null ? null : pieces.get(move.parent);
    if (
      !source ||
      parent === undefined ||
      source === parent ||
      (reserves && parent && ids.has(parent.key)) ||
      (source.piece.fixed &&
        !(
          source.piece.tags?.['plugin-lock'] &&
          (reserves || move.locked === false)
        )) ||
      source.children.some((child) => !ids.has(child))
    )
      throw Error(
        reserves ? 'Piece cannot be set aside.' : 'Piece cannot be moved.',
      );
    const at: Piece['at'] = [
      move.x - (parent?.x ?? 0),
      parent ? new ImmutableString(parent.key) : null,
      move.z - (parent?.z ?? 0),
    ];
    return { source, parent, move, at };
  });
  return { base, entries };
}

export async function moveEdit(doc: Doc<Game>, record: EditRecord) {
  const { base, entries } = await prepareEdit(doc, record, false);
  return change(base, { time: 0 }, (draft) => {
    for (const { source, parent, move, at } of entries) {
      const row = draft.pieces[source.key];
      if (
        source.parent !== (parent?.key ?? null) ||
        Math.abs(source.x - move.x) >= 1e-8 ||
        Math.abs(source.z - move.z) >= 1e-8
      )
        row.at = at;
      // Repeated faces still need fresh rotation IDs.
      if (move.rotation) row.rotation = [...move.rotation];
      if (move.locked) {
        row.fixed = true;
        if (!row.tags) row.tags = {};
        row.tags['plugin-lock'] = true;
      } else if (move.locked === false) unlock(row);
    }
  });
}
