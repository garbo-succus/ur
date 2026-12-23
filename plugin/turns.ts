import type { Project as Folder } from '@probability-nz/sdk';
import { type Doc, getConflicts } from '@automerge/automerge';

export interface Turn {
  revision: number;
  value: string;
  pending?: string;
  boardHeads?: string[];
  reserveRecord?: string;
  log?: Uint8Array;
}
export type Project = Folder & {
  plugin?: Record<string, Turn>;
};

// Keep a bounded snapshot in the same conflict register as the turn.
// Bytes avoid making each character a separate Automerge operation.
export function readLog(turn: Turn): string[] {
  if (!turn.log) return [];
  return JSON.parse(new TextDecoder().decode(turn.log));
}

export function turns<S>(
  key: string,
  describe: (before: S, after: S) => string[],
) {
  if (key === 'entry') throw Error('The plugin entry is reserved.');
  function currentTurn({ plugin }: Doc<Project>): Turn {
    let best = plugin?.[key];
    if (!best) return { revision: 0, value: 'null' };
    const conflicts = getConflicts(plugin!, key);
    for (const id of Object.keys(conflicts ?? {}).sort()) {
      const other = conflicts![id] as unknown as Turn;
      if (
        other.revision > best.revision ||
        (other.revision === best.revision && best.pending && !other.pending)
      )
        best = other;
    }
    return best;
  }

  function updateTurn(
    doc: Project,
    heads: string[],
    change: (turn: Turn) => void,
    expected?: Turn,
  ) {
    if (!doc.plugin) return;
    const prev = currentTurn(doc);
    // Concurrent tabs can choose different actions at the same revision.
    if (
      expected &&
      (prev.revision !== expected.revision ||
        prev.value !== expected.value ||
        prev.pending !== expected.pending)
    )
      return;
    const turn = { ...prev, boardHeads: heads };
    change(turn);
    if (turn.revision === prev.revision && turn.pending === prev.pending)
      return;
    if (turn.value === 'null') delete turn.log;
    else if (!turn.pending) {
      // Only announce a move once its board edit has actually landed.
      const before = prev.pending
        ? (JSON.parse(prev.pending).previous ?? prev.value)
        : prev.value;
      if (before !== turn.value) {
        const lines = describe(JSON.parse(before), JSON.parse(turn.value));
        if (lines.length)
          turn.log = new TextEncoder().encode(
            JSON.stringify([...readLog(prev), ...lines].slice(-100)),
          );
      }
    }
    doc.plugin[key] = turn;
  }
  return { currentTurn, updateTurn };
}
