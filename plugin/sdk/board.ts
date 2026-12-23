import { projectGame } from '@probability-nz/play/src/model/live-game';
import { type Doc, getObjectId, view } from '@automerge/automerge';
import type { GameDocument, KeyedGame } from '@probability-nz/game-schema';
import {
  flattenPieces,
  type ScenePiece,
} from '@probability-nz/play/src/model/scene';

export function publicScriptPieces(doc: GameDocument) {
  const hidden = new Set<string>();
  const result = new Map<string, ScenePiece>();
  for (const piece of flattenPieces(doc)) {
    if (
      piece.piece.tags?.['private-play-area'] ||
      (piece.parent && hidden.has(piece.parent))
    ) {
      hidden.add(piece.objectId);
      continue;
    }
    const tag = Object.keys(piece.piece.tags ?? {}).find(
      (k) => k.startsWith('script:') && piece.piece.tags?.[k],
    );
    if (tag) {
      if (result.has(tag.slice(7))) {
        throw Error('Two pieces share a script tag.');
      }
      result.set(tag.slice(7), piece);
    }
  }
  return result;
}

export function snapshot(game: Doc<GameDocument>, heads?: string[]) {
  const raw = game as unknown as Doc<KeyedGame>;
  const doc = heads ? view(raw, heads) : raw;
  const pieces = publicScriptPieces(heads ? projectGame(doc) : game);
  const tags = new Map([...pieces].map(([tag, p]) => [p.objectId, tag]));
  return [...pieces]
    .map(([id, p]) => ({
      id,
      x: p.worldPosition[0],
      z: p.worldPosition[2],
      parent: p.parent ? (tags.get(p.parent) ?? null) : null,
      locked: Boolean(p.piece.fixed) && Boolean(p.piece.tags?.['plugin-lock']),
      rotation: p.piece.rotation,
      orientationId: getObjectId(doc.pieces[p.objectId].rotation),
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
}
