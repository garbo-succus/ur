import type { snapshot } from './board';
export interface Action {
  id: string;
  label: string;
}
export interface Move {
  id: string;
  x: number;
  z: number;
  parent: string | null;
  locked?: boolean;
  fromZero?: boolean;
  path?: [number, number][];
  rotation?: [number, number, number];
}
interface Prompt {
  text: string;
  buttons: (string | Action)[];
  active?: boolean;
  automatic?: string;
  selected?: string;
}
interface Transition<S> {
  state: S;
  text?: never;
  moves?: Move[];
  setAside?: Move[];
  restoreReserves?: boolean;
  selected?: string;
  preview?: string;
}
export type Result<S> = Prompt | Transition<S>;

function validPoint(point: unknown) {
  return (
    Array.isArray(point) &&
    point.length === 2 &&
    point.every((n) => Number.isFinite(n) && Math.abs(n) <= 10)
  );
}
export function validMove(m: Move) {
  return (
    m &&
    typeof m.id === 'string' &&
    m.id.length > 0 &&
    m.id.length <= 128 &&
    (m.locked === undefined || typeof m.locked === 'boolean') &&
    (m.fromZero === undefined ||
      (typeof m.fromZero === 'boolean' && m.path !== undefined)) &&
    (m.path === undefined ||
      (Array.isArray(m.path) &&
        m.path.length > 0 &&
        m.path.length <= 16 &&
        m.path.every(validPoint))) &&
    (m.rotation === undefined ||
      (Array.isArray(m.rotation) &&
        m.rotation.length === 3 &&
        m.rotation.every(Number.isFinite))) &&
    (m.parent === null ||
      (typeof m.parent === 'string' &&
        m.parent.length > 0 &&
        m.parent.length <= 128)) &&
    [m.x, m.z].every((n) => Number.isFinite(n) && Math.abs(n) <= 10)
  );
}

export interface Input<S> {
  title?: string;
  state: S;
  pieces: ReturnType<typeof snapshot>;
  action?: string;
  seed: string;
  revision: number;
}
export type Show = (
  lines: string[],
  text: string,
  buttons?: Prompt['buttons'],
  select?: (id: string) => void,
) => void;
