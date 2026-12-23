import { getObjectId, view, type Doc } from '@automerge/automerge';
import type { Game, Piece } from './connect';
import { placements } from './placements';

export type Angles = readonly [number, number, number];
interface Token {
  key: string;
  piece: Piece;
  parent: string | null;
  x: number;
  z: number;
  rotation: Angles;
  orientationId: string | null;
  children: string[];
}

const cache = new WeakMap<Doc<Game>, Map<string, Token>>();

export function publicScriptPieces(doc: Doc<Game>) {
  const cached = cache.get(doc);
  if (cached) return cached;
  if (doc['@patchwork']?.type !== 'probability1')
    throw Error('Unsupported game.');
  const poses = placements(doc);
  const children = new Map<string | null, string[]>();
  for (const [key, { at }] of Object.entries(poses)) {
    if (!at) continue;
    const parent = at[1] === null ? null : String(at[1]);
    const group = children.get(parent) ?? [];
    group.push(key);
    children.set(parent, group);
  }
  const result = new Map<string, Token>();
  // Walking from the table excludes withdrawn branches and private areas.
  const queue = [{ key: null as string | null, x: 0, z: 0 }];
  for (const parent of queue) {
    for (const key of children.get(parent.key) ?? []) {
      const piece = doc.pieces[key];
      if (piece.tags?.['private-play-area']) continue;
      const { at, rotation } = poses[key];
      const x = parent.x + at![0],
        z = parent.z + at![2];
      queue.push({ key, x, z });
      const tag = Object.keys(piece.tags ?? {}).find(
        (t) => t.startsWith('script:') && piece.tags![t],
      );
      if (!tag) continue;
      const name = tag.slice(7);
      if (result.has(name)) throw Error('Two pieces share a script tag.');
      result.set(name, {
        key,
        piece,
        parent: parent.key,
        x,
        z,
        rotation: rotation ?? [0, 0, 0],
        orientationId: getObjectId(rotation),
        children: children.get(key) ?? [],
      });
    }
  }
  cache.set(doc, result);
  return result;
}

export function snapshot(game: Doc<Game>, heads?: string[]) {
  const pieces = publicScriptPieces(heads ? view(game, heads) : game);
  const tags = new Map([...pieces].map(([tag, p]) => [p.key, tag]));
  return [...pieces]
    .map(([id, p]) => ({
      id,
      x: p.x,
      z: p.z,
      parent: p.parent ? (tags.get(p.parent) ?? null) : null,
      locked: !!p.piece.fixed && !!p.piece.tags?.['plugin-lock'],
      rotation: p.rotation,
      orientationId: p.orientationId,
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
}
