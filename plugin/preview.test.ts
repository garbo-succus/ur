import { expect, it } from 'vitest';
import { previewFrames } from './preview';
import type { Move } from './evaluate';

const gem: Move = { id: 'blue0', x: 0, z: 2, parent: 'board' };
it('holds the landing, then both capture intents before dropping', () => {
  const captured = { ...gem, id: 'white0', x: 1 };
  const frames = previewFrames(
    [
      {
        ...gem,
        path: [
          [0, 1],
          [0, 2],
        ],
      },
      captured,
    ],
    gem.id,
  );
  expect(frames.map((f) => f.moves.map((m) => [m.id, m.z]))).toEqual([
    [],
    [['blue0', 1]],
    [['blue0', 2]],
    [
      ['blue0', 2],
      ['white0', 2],
    ],
  ]);
  expect(frames.map((f) => f.hold)).toEqual([500, 500, 1500, 1500]);
  expect(frames.at(-1)?.selection).toEqual(['blue0', 'white0']);
});
it('holds entry and dice previews before applying either change', () => {
  const entry = previewFrames([gem], gem.id);
  expect(entry[0]?.moves).toEqual([]);
  expect(entry[1]?.moves).toEqual([gem]);
  expect(entry[1]?.hold).toBeGreaterThanOrEqual(1000);
  const dice = Array.from({ length: 4 }, (_, i): Move => ({
    ...gem,
    id: 'die' + i,
    rotation: [1, 0, 0],
  }));
  const [select, roll] = previewFrames(dice, 'die0');
  expect(select?.selection).toEqual(dice.map((d) => d.id));
  expect(select?.rotations).toEqual([]);
  expect(roll?.rotations).toEqual(dice);
  expect(roll?.hold).toBeGreaterThanOrEqual(1000);
});

it('keeps the runner on the board until the exit step', () => {
  const frames = previewFrames(
    [
      {
        ...gem,
        parent: null,
        path: [
          [-0.06, -0.09],
          [-0.2, 0],
        ],
      },
    ],
    gem.id,
  );
  expect(frames.slice(1).map((f) => f.moves[0].parent)).toEqual([
    'board',
    null,
  ]);
});
