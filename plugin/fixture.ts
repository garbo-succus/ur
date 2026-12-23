import { from, ImmutableString } from '@automerge/automerge';
import type { Game } from './connect';
import release from '../release.json';

interface Token {
  children: Token[];
  position: (number | null)[];
  rotation: number[];
  tags?: Record<string, boolean | undefined>;
  fixed?: boolean;
}

// Build the fields Ur reads from its own release tree.
export function urGame() {
  const game: Game = { '@patchwork': { type: 'probability1' }, pieces: {} };
  let n = 0;
  function add(p: Token, parent: string | null) {
    const key = 'p' + n++;
    const [x, , z] = p.position;
    const [rx, ry, rz] = p.rotation;
    game.pieces[key] = {
      at: [x!, parent ? new ImmutableString(parent) : null, z!],
      ...(p.fixed && { fixed: true }),
      ...(p.tags && { tags: { ...p.tags } as Record<string, boolean> }),
      ...(p.rotation.some(Boolean) && { rotation: [rx, ry, rz] }),
    };
    p.children.forEach((c) => add(c, key));
  }
  for (const p of release.game.children) add(p, null);
  return from<Game>(game);
}
