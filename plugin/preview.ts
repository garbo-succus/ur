import type { Move } from './evaluate';

interface Frame {
  selection: string[];
  moves: Move[];
  rotations: Move[];
  hold: number;
}

export function previewFrames(moves: Move[], selected: string): Frame[] {
  const primary = moves.find((m) => m.id === selected);
  if (!primary) throw Error('Missing preview piece.');
  const rotations = moves.filter((m) => m.rotation);
  const selection = rotations.length ? rotations.map((m) => m.id) : [selected];
  const start = {
    selection,
    moves: [],
    rotations: [],
    hold: primary.fromZero ? 1000 : 500,
  };
  if (rotations.length)
    return [
      { ...start, hold: 200 },
      { ...start, rotations, hold: 1000 },
    ];

  const path = primary.path ?? [[primary.x, primary.z]];
  const frames: Frame[] = [start];
  for (const [index, [x, z]] of path.entries()) {
    const last = index === path.length - 1;
    frames.push({
      ...start,
      moves: [{ ...primary, x, z, parent: last ? primary.parent : 'board' }],
      hold: last ? 1500 : 500,
    });
  }
  if (moves.length > 1) {
    frames.push({
      ...start,
      selection: moves.map((m) => m.id),
      moves,
      hold: 1500,
    });
  }
  return frames;
}
