import { expect, it } from 'vitest';
import { pendingBoard, validMoveTargets } from './sdk/pending';

it('distinguishes previews, applied moves and concurrent board edits', () => {
  const start = { id: 'die', parent: null, x: 0, z: 0, rotation: [0, 0, 0] };
  const move = {
    ...start,
    parent: 'board',
    rotation: [1, 0, 0] as [number, number, number],
  };
  expect(pendingBoard([start], [move], [start])).toBe('original');
  expect(pendingBoard([start], [move], [move])).toBe('applied');
  expect(
    pendingBoard([start], [move], [{ ...start, rotation: [0, 1, 0] }]),
  ).toBe('changed');
  expect(pendingBoard([start], [move], [{ ...move, parent: null }])).toBe(
    'changed',
  );
  expect(pendingBoard([start], [], [])).toBe('changed');
});

it('recognizes a completed move even after the human rolls their dice', () => {
  const gem = { id: 'blue0', parent: 'board', x: 0, z: 0, rotation: [0, 0, 0] };
  const die = { ...gem, id: 'die0', parent: null };
  const move = { id: gem.id, parent: 'board', x: 0.06, z: 0 };
  const rolled = { ...die, rotation: [1, 0, 0] };
  expect(pendingBoard([gem, die], [move], [{ ...gem, ...move }, rolled])).toBe(
    'applied',
  );
  expect(pendingBoard([gem, die], [move], [gem, rolled])).toBe('changed');
});

it('rejects duplicate moves and cycles before they enter the shared state', () => {
  const a = { id: 'a', parent: null, x: 0, z: 0, rotation: [0, 0, 0] };
  const b = { ...a, id: 'b', parent: 'a' };
  const move = { id: 'a', parent: 'b', x: 0, z: 0 };
  expect(validMoveTargets([a, b], [move])).toBe(false);
  expect(
    validMoveTargets([a, b], [move, { ...move, id: 'b', parent: null }]),
  ).toBe(true);
  expect(validMoveTargets([a, b], [move, move])).toBe(false);
  expect(validMoveTargets([a, b], [{ ...move, parent: 'missing' }])).toBe(
    false,
  );
});

it('recognizes a roll applied by a peer even if every face repeats', () => {
  const die = {
    id: 'die0',
    parent: null,
    x: 0,
    z: 0,
    rotation: [0, 0, 0] as [number, number, number],
    orientationId: 'before',
  };
  expect(pendingBoard([die], [die], [die])).toBe('original');
  const other = { ...die, id: 'die1' };
  const both = [die, other];
  expect(
    pendingBoard(both, both, [{ ...die, orientationId: 'after' }, other]),
  ).toBe('changed');
  expect(pendingBoard([die], [die], [{ ...die, orientationId: 'after' }])).toBe(
    'applied',
  );
});
