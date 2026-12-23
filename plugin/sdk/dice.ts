import type { Radians3 } from '@probability-nz/game-schema';
import { faceRotation } from '@probability-nz/play/src/model/rotation';
import { hash } from '@probability-nz/play/src/presence/hash';
import type { Input, Move } from './evaluate';

type Die = Input<unknown>['pieces'][number];

export function diceFaces(faces: { name: string; rotation: number[] }[]) {
  const rotations = faces.map(({ rotation: [x, y, z] }): Radians3 => [x, y, z]);
  function scoreFace(rotation: Radians3) {
    // Selecting the current face preserves the exact pose, including yaw.
    const index = rotations.findIndex((face) =>
      faceRotation(rotation, [face], 0)!.every((v, i) => v === rotation[i]),
    );
    return Number(faces[index]?.name);
  }

  // A shared seed gives every tab the same bot roll. Human rolls use samples.
  function rollDice(remaining: Die[], random: string | number[]) {
    let bits = typeof random === 'string' ? hash(random) : 0;
    bits = Math.imul(bits ^ (bits >>> 16), 0x45d9f3b);
    bits ^= bits >>> 16;
    let roll = 0;
    const moves = remaining.map<Move>(({ id, x, z, parent, rotation }, i) => {
      const index =
        typeof random === 'string'
          ? ((bits >>> (8 * i)) & 255) % faces.length
          : Math.floor(random[i] * faces.length);
      roll += Number(faces[index].name);
      return {
        id,
        x,
        z,
        parent,
        rotation: [...faceRotation(rotation, rotations, index)!],
      };
    });
    return { moves, roll };
  }
  return { scoreFace, rollDice };
}
