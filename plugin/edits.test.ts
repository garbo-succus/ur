import { snapshot } from './sdk/board';
import { pendingBoard } from './sdk/pending';
import release from '../release.json';
import {
  clone,
  from,
  getHeads,
  merge,
  change,
} from '@probability-nz/play/src/model/test-game';
import { parsePublishedRelease } from '@probability-nz/play/src/release/published-format';
import { expect, it } from 'vitest';
import { moveEdit, reserveEdit } from './sdk/edits';
import { flattenPieces } from '@probability-nz/play/src/model/scene';
import type { MutableGameDocument } from '@probability-nz/play/src/model/document';

const ur = parsePublishedRelease(release).game;

it('removes the spare gems and restores exactly one copy across peers', async () => {
  const game = from({ ...ur });
  // An extra script tag is not a second addressable piece.
  const aliased = change(clone(game), (d) => {
    const die = (d as MutableGameDocument).children.find(
      (p) => p.tags?.['script:die0'],
    )!;
    die.tags = { ...die.tags, 'script:die0alias': true };
  });
  await expect(
    reserveEdit(
      aliased,
      {
        revision: 1,
        heads: getHeads(aliased),
        moves: ['die0', 'die0alias'].map((id) => ({
          id,
          x: 0,
          z: 0,
          parent: null,
        })),
      },
      false,
    ),
  ).rejects.toThrow('Piece cannot be set aside.');
  const pieces = flattenPieces(game);
  const moves = snapshot(game)
    .filter((p) => /^(blue|white)[3-6]$/.test(p.id))
    .map(({ id, x, z, parent }) => ({ id, x, z, parent }));
  expect(moves).toHaveLength(8);
  const record = { revision: 2, heads: getHeads(game), moves };
  const a = await reserveEdit(game, record, false);
  expect(flattenPieces(a)).toHaveLength(pieces.length - 8);
  const b = change(clone(a), (d) => {
    (d as MutableGameDocument).children[0]!.tint = '#112233ff';
  });
  const restored = await reserveEdit(a, record, true);
  const replay = await reserveEdit(b, record, true);
  expect(getHeads(replay)).toEqual(getHeads(restored));
  const joined = merge(b, restored);
  expect(joined.children[0]!.tint).toBe('#112233ff');
  const restoredPieces = flattenPieces(joined);
  expect(restoredPieces).toHaveLength(pieces.length);
  for (const move of moves) {
    const matches = restoredPieces.filter(
      (p) => p.piece.tags?.['script:' + move.id],
    );
    expect(matches).toHaveLength(1);
    expect(matches[0]?.worldPosition[0]).toBeCloseTo(move.x);
    expect(matches[0]?.worldPosition[2]).toBeCloseTo(move.z);
  }
});

it('counts a shared roll once when two tabs finish the preview together', async () => {
  const game = from({ ...ur });
  const moves = snapshot(game)
    .filter((p) => p.id.startsWith('die'))
    .map(({ id, x, z, parent }) => ({
      id,
      x,
      z,
      parent,
      rotation: [0, 0, 0] as [number, number, number],
    }));
  expect(moves).toHaveLength(4);
  const record = { revision: 4, heads: getHeads(game), moves };
  const a = await moveEdit(game, record);
  const b = await moveEdit(clone(game), record);
  expect(getHeads(a)).not.toEqual(getHeads(game));
  expect(getHeads(a)).toEqual(getHeads(b));
  const before = getHeads(a);
  expect(getHeads(merge(a, b))).toEqual(before);
  const next = await moveEdit(b, { ...record, revision: 5, heads: before });
  expect(getHeads(next)).not.toEqual(before);
});

it('recovers the original board by heads when a remote roll arrives first', async () => {
  const game = from({ ...ur });
  const before = snapshot(game);
  const die = before.find((p) => p.id === 'die0')!;
  const heads = getHeads(game);
  const moves = [
    {
      id: die.id,
      x: die.x,
      z: die.z,
      parent: die.parent,
      rotation: [...die.rotation] as [number, number, number],
    },
  ];
  const after = await moveEdit(game, { heads, moves, revision: 1 });
  const prior = snapshot(after, heads);
  expect(prior).toEqual(before);
  expect(pendingBoard(prior, moves, snapshot(after))).toBe('applied');
});
