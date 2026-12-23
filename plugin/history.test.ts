import { change, clone, from, merge, save, load } from '@automerge/automerge';
import { expect, it } from 'vitest';
import { type Project, turns, readLog } from './sdk/turns';

const { currentTurn, updateTurn } = turns<string | null>('ur', (_, next) =>
  next ? [next] : [],
);
const base = () => from<Project>({ docs: [], plugin: {} });
function play(doc: Project, value: string | null, pending = false) {
  return change(doc, (d) =>
    updateTurn(d, ['board'], (t) => {
      if (pending) t.pending = JSON.stringify({ previous: t.value });
      t.revision++;
      t.value = JSON.stringify(value);
    }),
  );
}
function finish(doc: Project, rollback = false) {
  return change(doc, (d) =>
    updateTurn(d, ['after'], (t) => {
      if (rollback) t.value = JSON.parse(t.pending!).previous;
      delete t.pending;
    }),
  );
}
const log = (doc: Project) => readLog(currentTurn(doc));

it('shows only settled moves on late join and starts over on reset', () => {
  const pending = play(play(base(), 'start'), 'move', true);
  expect(log(pending)).toEqual(['start']);
  const done = finish(load<Project>(save(pending)));
  expect(log(done)).toEqual(['start', 'move']);
  expect(log(play(play(done, null), 'new'))).toEqual(['new']);
});

it('does not announce an invalidated move', () => {
  const restored = finish(play(play(base(), 'start'), 'move', true), true);
  expect(log(restored)).toEqual(['start']);
  expect(currentTurn(restored).value).toBe('"start"');
});

it('bounds the shared log even after reloading the document', () => {
  let doc = base();
  for (let i = 0; i < 150; i++) doc = play(doc, String(i));
  const lines = log(load<Project>(save(doc)));
  expect(lines).toHaveLength(100);
  expect(lines[0]).toBe('50');
  expect(lines.at(-1)).toBe('149');
});

it('prefers completed work over a concurrent pending copy', () => {
  const doc = base();
  const done = finish(play(clone(doc), 'reset', true));
  const pending = play(clone(doc), 'reset', true);
  const merged = merge(done, pending);
  expect(currentTurn(merged).boardHeads).toEqual(['after']);
  expect(log(merged)).toEqual(['reset']);
  expect(log(play(merged, null))).toEqual([]);
});

it('keeps the winning log and turn atomic in either merge order', () => {
  const doc = play(base(), 'start');
  const left = play(clone(doc, { actor: '00' }), 'longer losing move');
  const right = play(clone(doc, { actor: 'ff' }), 'win');
  const merged = merge(clone(left), right);
  expect(log(merged)).toEqual(log(merge(right, left)));
  expect(JSON.parse(currentTurn(merged).value)).toBe('win');
  expect(log(play(merged, 'next'))).toEqual(['start', 'win', 'next']);
});

it('continues the newest revision when a delayed earlier turn wins the map key', () => {
  const doc = base();
  const newer = change(clone(doc, { actor: '00' }), (d) =>
    updateTurn(d, [], (t) => {
      t.revision = 3;
      t.value = '"new"';
    }),
  );
  const merged = merge(newer, play(clone(doc, { actor: 'ff' }), 'old'));
  expect(merged.plugin!.ur.revision).toBe(1);
  expect(currentTurn(merged).revision).toBe(3);
  expect(log(play(merged, 'next'))).toEqual(['new', 'next']);
});

it('ignores a delayed edit evaluated against a competing turn at the same revision', () => {
  const doc = base();
  const a = play(clone(doc, { actor: '00' }), 'first');
  const b = play(clone(doc, { actor: 'ff' }), 'second');
  const expected = currentTurn(a);
  const merged = merge(a, b);
  const after = change(merged, (d) =>
    updateTurn(
      d,
      [],
      (t) => {
        t.revision++;
        t.value = '"stale"';
      },
      expected,
    ),
  );
  expect(log(after)).toEqual(['second']);
});

it('keeps the release entry separate from plugin state', () => {
  expect(() => turns('entry', () => [])).toThrow('reserved');
});
