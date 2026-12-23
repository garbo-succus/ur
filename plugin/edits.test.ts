import {
  change,
  clone,
  getHeads,
  merge,
  ImmutableString,
} from '@automerge/automerge';
import { snapshot, publicScriptPieces } from './board';
import { pendingBoard } from './pending';
import { moveEdit, reserveEdit } from './edits';
import { urGame } from './fixture';
import { expect, it } from 'vitest';

it('removes the spare gems and restores exactly one copy across peers', async () => {
  const game = urGame();
  // An extra script tag is not a second addressable piece.
  const aliased = change(clone(game), (d) => {
    const die = Object.values(d.pieces).find((p) => p.tags?.['script:die0'])!;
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
  const pieces = snapshot(game);
  const moves = snapshot(game)
    .filter((p) => /^(blue|white)[3-6]$/.test(p.id))
    .map(({ id, x, z, parent }) => ({ id, x, z, parent }));
  expect(moves).toHaveLength(8);
  const record = { revision: 2, heads: getHeads(game), moves };
  const a = await reserveEdit(game, record, false);
  expect(snapshot(a)).toHaveLength(pieces.length - 8);
  const b = change(clone(a), (d) => {
    d.pieces.p0.tint = new ImmutableString('#112233ff');
  });
  const restored = await reserveEdit(a, record, true);
  const replay = await reserveEdit(b, record, true);
  expect(getHeads(replay)).toEqual(getHeads(restored));
  const joined = merge(b, restored);
  expect(String(joined.pieces.p0.tint)).toBe('#112233ff');
  const restoredPieces = snapshot(joined);
  expect(restoredPieces).toHaveLength(pieces.length);
  for (const move of moves) {
    const matches = restoredPieces.filter((p) => p.id === move.id);
    expect(matches).toHaveLength(1);
    expect(matches[0]?.x).toBeCloseTo(move.x);
    expect(matches[0]?.z).toBeCloseTo(move.z);
  }
});

it('counts a shared roll once when two tabs finish the preview together', async () => {
  const game = urGame();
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
  const game = urGame();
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

it('settles simultaneous drops in hash order and preserves a concurrent move over removal', () => {
  const game = urGame();
  const { key } = publicScriptPieces(game).get('white0')!;
  const drop = (x: number | null) =>
    change(clone(game), (d) => {
      d.pieces[key].at = x === null ? null : [x, null, 0];
    });
  const a = drop(1),
    b = drop(2),
    removed = drop(null);
  const expected = getHeads(a)[0] < getHeads(b)[0] ? 1 : 2;
  const x = (g: typeof game) => publicScriptPieces(g).get('white0')?.x;
  expect(x(merge(clone(a), clone(b)))).toBe(expected);
  expect(x(merge(clone(b), clone(a)))).toBe(expected);
  expect(x(merge(clone(removed), clone(a)))).toBe(1);
});

it('keeps the rotation ID of the accepted roll across concurrent rolls', () => {
  const game = urGame();
  const { key } = publicScriptPieces(game).get('die0')!;
  const roll = (angle: number) =>
    change(clone(game), (d) => {
      d.pieces[key].rotation = [angle, 0, 0];
    });
  const a = roll(1);
  const b = roll(2);
  const die = (doc: typeof game) => snapshot(doc).find((p) => p.id === 'die0')!;
  const accepted = die(getHeads(a)[0] < getHeads(b)[0] ? a : b);
  expect(die(merge(clone(a), clone(b)))).toEqual(accepted);
  expect(die(merge(clone(b), clone(a)))).toEqual(accepted);
});
