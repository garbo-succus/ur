import * as A from '@automerge/automerge';
import type { Game, Piece } from './connect';

type Pose = Pick<Piece, 'at' | 'rotation'>;
type Field = keyof Pose;
type Write = { id: string; field: Field; pose: Pose };

// Most turns just extend a single chain of valid placements.
let lastLinearHead: string | undefined;

// A physical move can touch several pieces. Play accepts the first concurrent
// move as a unit, whereas Automerge resolves each property independently.
export function placements(doc: A.Doc<Game>) {
  const history = new Map<
    string,
    NonNullable<ReturnType<typeof A.inspectChange>>
  >();
  const pending = A.getHeads(doc).slice();
  if (pending.length === 1) {
    let head: string | undefined = pending[0];
    while (head && head !== lastLinearHead) {
      const deps: string[] = A.inspectChange(doc, head)!.deps;
      if (deps.length > 1) break;
      head = deps[0];
    }
    if (!head || head === lastLinearHead) {
      lastLinearHead = pending[0];
      return doc.pieces;
    }
  }
  const following = new Map<string, string[]>();
  const ready: string[] = [];
  while (pending.length) {
    const hash = pending.pop()!;
    if (history.has(hash)) continue;
    const change = A.inspectChange(doc, hash)!;
    if (!change.deps.length) ready.push(hash);
    for (const dep of change.deps) {
      const next = following.get(dep) ?? [];
      next.push(hash);
      following.set(dep, next);
    }
    history.set(hash, change);
    pending.push(...change.deps);
  }

  const ids = new Map(
    Object.entries(doc.pieces).map(([id, p]) => [A.getObjectId(p), id]),
  );
  const clocks = new Map<string, Map<string, number>>();
  const writes = new Map<string, Write[]>();
  const moves = new Map<string, string[]>();

  // Resolve ties by hash among changes whose dependencies have landed.
  while (ready.length) {
    const hash = ready.sort().shift()!;
    const change = history.get(hash)!;

    const clock = new Map([[change.actor, change.seq]]);
    for (const dep of change.deps) {
      for (const [actor, seq] of clocks.get(dep)!)
        clock.set(actor, Math.max(seq, clock.get(actor) ?? 0));
    }
    clocks.set(hash, clock);
    for (const next of following.get(hash) ?? []) {
      if (history.get(next)!.deps.every((dep) => clocks.has(dep)))
        ready.push(next);
    }
    const changes: Write[] = [];
    let atChange: A.Doc<Game> | undefined;
    for (const op of change.ops) {
      const id = ids.get(op.obj);
      const field = op.key;
      if (!id || (field !== 'at' && field !== 'rotation')) continue;
      atChange ??= A.view(doc, [hash]);
      const pose = atChange.pieces[id];
      changes.push({ id, field, pose });
      if (field === 'at' && pose.at) {
        const list = moves.get(id) ?? [];
        list.push(hash);
        moves.set(id, list);
      }
    }
    writes.set(hash, changes);
  }
  function includes(hash: string, other: string) {
    const { actor, seq } = history.get(other)!;
    return (clocks.get(hash)!.get(actor) ?? 0) >= seq;
  }
  const result: Record<string, Pose> = Object.create(null);
  const owners = new Map<string, string>();
  for (const [hash, batch] of writes) {
    const active = batch.filter(({ id, field, pose }) => {
      if (field !== 'at' || pose.at) return true;
      // A simultaneous move takes priority over putting the piece away.
      if (
        !moves.get(id)?.some((h) => !includes(hash, h) && !includes(h, hash))
      ) {
        (result[id] ??= { at: null }).at = null;
        owners.set('at/' + id, hash);
      }
      return false;
    });
    const supports = new Map(
      active.filter((w) => w.field === 'at').map((w) => [w.id, w.pose.at]),
    );
    const conflict = active.some(({ id, field }) => {
      const prior = owners.get(field + '/' + id);
      if (prior && !includes(hash, prior)) return true;
      if (field !== 'at') return false;
      const path = new Set<string>();
      for (let key = id; key;) {
        if (path.has(key)) return true;
        path.add(key);
        key = String((supports.get(key) ?? result[key]?.at)?.[1] ?? '');
      }
      return false;
    });
    const inserted = new Set(
      active.filter((w) => !result[w.id]).map((w) => w.id),
    );
    for (const { id, field, pose } of active) {
      if (conflict && !inserted.has(id)) continue;
      owners.set(field + '/' + id, hash);
      const dest = (result[id] ??= { at: null });
      if (field === 'at') dest.at = pose.at;
      else dest.rotation = pose.rotation;
    }
  }
  return result;
}
