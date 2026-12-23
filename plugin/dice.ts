import { Euler, Quaternion } from 'three';
import type { Angles as Radians3 } from './board';
import type { Input, Move } from './evaluate';

const pose = (angles: Radians3) =>
  new Quaternion().setFromEuler(new Euler(...angles));

// A die turned around the vertical axis still shows the same face.
function match(current: Radians3, faces: Radians3[]) {
  for (const [index, face] of faces.entries()) {
    const yaw = pose(current).multiply(pose(face).invert());
    if (Math.hypot(yaw.x, yaw.z) <= 1e-6) return { index, yaw };
  }
}

function faceRotation(
  current: Radians3,
  faces: Radians3[],
  index: number,
): Radians3 {
  const found = match(current, faces);
  if (found?.index === index) return current;
  if (!found || Math.abs(found.yaw.y) < 1e-12) return faces[index];
  const { x, y, z } = new Euler().setFromQuaternion(
    found.yaw.multiply(pose(faces[index])),
  );
  return [x, y, z];
}

type Die = Input<unknown>['pieces'][number];

/** Score authored die faces and compute roll moves from a seed or samples. */
export function diceFaces(faces: { name: string; rotation: number[] }[]) {
  const rotations = faces.map(({ rotation: [x, y, z] }): Radians3 => [x, y, z]);
  function scoreFace(rotation: Radians3) {
    const face = match(rotation, rotations);
    return face ? Number(faces[face.index].name) : NaN;
  }

  // A shared seed gives every tab the same bot roll. Human rolls use samples.
  function rollDice(remaining: Die[], random: string | number[]) {
    let bits = 2166136261;
    if (typeof random === 'string') {
      for (let i = 0; i < random.length; i++)
        bits = Math.imul(bits ^ random.charCodeAt(i), 16777619);
    }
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
