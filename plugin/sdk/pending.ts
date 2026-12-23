import { validMove, type Move } from './evaluate';

type Pose = Omit<Move, 'rotation'> & {
  rotation: readonly number[];
  orientationId?: string | null;
};

const matches = (a: Pose, b: Pose) =>
  a.parent === b.parent &&
  !!a.locked === !!b.locked &&
  Math.abs(a.x - b.x) < 1e-8 &&
  Math.abs(a.z - b.z) < 1e-8 &&
  a.rotation.length === b.rotation.length &&
  a.rotation.every((angle, i) => Math.abs(angle - b.rotation[i]!) < 1e-8);

// Board changes are atomic, but board and script state synchronize separately.
export function pendingBoard(before: Pose[], moves: Move[], actual: Pose[]) {
  if (actual.length !== before.length) return 'changed';
  let original = true;
  let applied = true;
  let moved = false;
  for (const piece of actual) {
    const start = before.find((p) => p.id === piece.id);
    if (!start) return 'changed';
    const move = moves.find((m) => m.id === piece.id);
    const end = move
      ? {
          ...move,
          locked: move.locked ?? start.locked,
          rotation: move.rotation ?? start.rotation,
        }
      : start;
    // A die can land on the same face. Its rotation still has a new identity.
    const rotated = piece.orientationId !== start.orientationId;
    original &&= !rotated && matches(piece, start);
    if (move) {
      const expectsRotation =
        !!move.rotation && start.orientationId !== undefined;
      applied &&= (!expectsRotation || rotated) && matches(piece, end);
      moved ||= expectsRotation || !matches(start, end);
    }
  }
  if (original) return 'original';
  return moved && applied ? 'applied' : 'changed';
}

export function validMoveTargets(before: Pose[], moves: Move[]) {
  if (!Array.isArray(moves) || !moves.length || moves.length > 8) return false;
  const parents = new Map(before.map((p) => [p.id, p.parent]));
  const moving = new Set<string>();
  for (const move of moves) {
    if (
      !validMove(move) ||
      moving.has(move.id) ||
      !parents.has(move.id) ||
      (move.parent !== null && !parents.has(move.parent))
    ) {
      return false;
    }
    moving.add(move.id);
    parents.set(move.id, move.parent);
  }
  for (const id of moving) {
    const path = new Set<string>();
    let parent: string | null = id;
    while (parent !== null) {
      if (path.has(parent)) {
        return false;
      }
      path.add(parent);
      parent = parents.get(parent) ?? null;
    }
  }
  return true;
}
