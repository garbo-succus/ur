import { connect } from './connect';
import { getHeads, hasHeads, save } from '@automerge/automerge';
import { practice, describeTurn, type GameState } from './rules';
import { usePanel, gameOptions } from './store';
import { previewFrames } from './preview';
import { pendingBoard, validMoveTargets } from './pending';
import { type EditRecord, moveEdit, reserveEdit, validReserves } from './edits';

import { snapshot } from './board';
import { companion } from './presence';
import { turns, readLog, type Turn } from './turns';

export async function startPractice() {
  const show = usePanel.getState().show;
  const { currentTurn, updateTurn } = turns<GameState>('ur', describeTurn);
  const controller = new AbortController();
  const { signal } = controller;
  window.addEventListener(
    'pagehide',
    (event) => {
      if (!event.persisted) controller.abort();
    },
    { signal },
  );
  const { root, game, repo } = await connect(signal);
  const { publish, leading } = companion(game, repo.id);
  const check = () => signal.throwIfAborted();
  const changeTurn = (expected: Turn, change: (turn: Turn) => void) =>
    root.change((doc) =>
      updateTurn(doc, getHeads(game.doc()!), change, expected),
    );
  async function mergeEdit(preparing: ReturnType<typeof moveEdit>) {
    const project = root.doc();
    const before = game.doc();
    const edit = await preparing;
    check();
    // A remote turn or local drop may arrive while the edit is being prepared.
    // Re-evaluate before importing a change against an obsolete board.
    if (project !== root.doc() || before !== game.doc()) {
      dirty = true;
      return false;
    }
    if (!hasHeads(game.doc()!, getHeads(edit))) {
      await repo.import(save(edit), { docId: game.documentId });
      check();
      await repo.flush();
    }
    return true;
  }
  let automaticSteps = 0,
    busy = false,
    dirty = false;
  let preview:
    | { key: string; frames: ReturnType<typeof previewFrames>; nextAt: number }
    | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function reset(expected: Turn) {
    check();
    return changeTurn(expected, (d) => {
      d.revision++;
      d.value = 'null';
      if (d.reserveRecord) d.pending = JSON.stringify({ reserves: 'restore' });
      else delete d.pending;
    });
  }
  const select = (id: string) => {
    automaticSteps = 0;
    void run(id);
  };
  let queuedAction: string | undefined;
  async function settlePending(
    current: Turn,
    pending: string,
    action?: string,
  ): Promise<{ previous: string } | undefined> {
    const plan = JSON.parse(pending);
    async function finish(update?: (turn: Turn) => void) {
      check();
      await changeTurn(current, (d) => {
        update?.(d);
        delete d.pending;
      });
      automaticSteps = 0;
      dirty = true;
    }
    if (plan.reserves === 'remove' || plan.reserves === 'restore') {
      if (!current.reserveRecord) throw Error('Missing reserve record.');
      const record: EditRecord = JSON.parse(current.reserveRecord);
      if (!hasHeads(game.doc()!, record.heads)) return;
      const restoring = plan.reserves === 'restore';
      if (!(await mergeEdit(reserveEdit(game.doc()!, record, restoring)))) {
        return;
      }
      await finish((d) => {
        if (restoring) delete d.reserveRecord;
      });
      return;
    }
    // The saved board heads already identify the exact pre-move layout.
    const board = game.doc()!;
    const heads = current.boardHeads;
    if (!heads) throw Error('Missing board version.');
    const unchanged = getHeads(board).join() === heads.join();
    const before = snapshot(board, unchanged ? undefined : heads);
    if (!validMoveTargets(before, plan.moves))
      throw Error('Invalid pending move.');
    const status = unchanged
      ? 'original'
      : pendingBoard(before, plan.moves, snapshot(board));
    if (status !== 'original') {
      // A peer finished the move, or an intervening edit invalidated the preview.
      // In the latter case let the same rules evaluate the actual board again.
      if (action === 'Stop') queuedAction = action;
      await finish((d) => {
        if (status === 'changed') d.value = plan.previous;
      });
      return;
    }
    if (action === 'Stop') return plan;
    if (plan.preview) {
      const key = `${current.revision}/${pending}`;
      if (preview?.key !== key) {
        preview = {
          key,
          frames: previewFrames(plan.moves, plan.selected),
          nextAt: 0,
        };
      }
      // A delayed timer advances only one frame, preserving its full visible hold.
      if (performance.now() >= preview.nextAt) {
        const frame = preview.frames.shift();
        if (frame) {
          publish(true, frame.selection, frame.moves, frame.rotations);
          preview.nextAt = performance.now() + frame.hold;
        }
      }
      const remaining = preview.nextAt - performance.now();
      if (remaining > 0 || preview.frames.length) {
        timer = setTimeout(() => void run(), Math.max(1, remaining));
        show(
          readLog(current),
          String(plan.preview).slice(0, 512),
          ['Stop'],
          select,
        );
        return;
      }
    }
    if (queuedAction === 'Stop') return;
    const edit = moveEdit(game.doc()!, {
      revision: current.revision,
      heads,
      moves: plan.moves,
    });
    if (await mergeEdit(edit)) await finish();
  }
  async function run(action?: string) {
    if (signal.aborted) return;
    if (busy) {
      if (action) queuedAction = action;
      dirty = true;
      return;
    }
    busy = true;
    clearTimeout(timer);
    try {
      const doc = root.doc()!;
      const current = currentTurn(doc);
      // The project and board sync independently. A late board is not a new edit.
      if (current.boardHeads && !hasHeads(game.doc()!, current.boardHeads))
        return;
      const interrupted = current.pending
        ? await settlePending(current, current.pending, action)
        : undefined;
      if (current.pending && !interrupted) return;
      check();
      const pieces = snapshot(game.doc()!);
      const value = JSON.parse(interrupted?.previous ?? current.value);
      const result = practice({
        ...gameOptions(usePanel.getState().settings),
        rolls: action?.startsWith('roll ')
          ? Array.from({ length: 4 }, Math.random)
          : [],
        title: game.doc()!.title,
        pieces,
        state: value,
        seed: game.documentId,
        revision: current.revision,
        action,
      });
      if ('state' in result) {
        if (!action) throw Error('A transition requires an action.');
        if (result.moves?.length && !validMoveTargets(pieces, result.moves)) {
          throw Error('Invalid move targets.');
        }
        const { setAside, moves, state, preview, selected } = result;
        if (
          setAside &&
          (current.reserveRecord ||
            !validReserves(setAside) ||
            moves?.length ||
            result.restoreReserves)
        )
          throw Error('Invalid reserve request.');
        if (++automaticSteps > 16) throw Error('Script paused.');
        check();
        await changeTurn(current, (d) => {
          delete d.pending;
          d.value = JSON.stringify(state);
          d.revision++;
          if (setAside) {
            d.reserveRecord = JSON.stringify({
              heads: d.boardHeads,
              revision: current.revision,
              moves: setAside,
            });
            d.pending = JSON.stringify({ reserves: 'remove' });
          } else if (
            (result.restoreReserves || state === null) &&
            d.reserveRecord
          ) {
            d.pending = JSON.stringify({ reserves: 'restore' });
          } else if (moves?.length) {
            d.pending = JSON.stringify({
              previous: current.value,
              moves,
              preview,
              selected,
            });
          }
        });
        dirty = true;
      } else {
        publish(
          value !== null && result.active !== false,
          result.selected ? [result.selected] : [],
        );
        if (!result.automatic) {
          automaticSteps = 0;
          show(readLog(current), result.text, result.buttons, select);
        } else {
          // Give the visible companion first chance. If its tab is suspended
          // or disconnected, another tab can still advance the same turn.
          const advance = () => {
            if (doc === root.doc() && !dirty) void run(result.automatic);
          };
          if (leading()) queueMicrotask(advance);
          else timer = setTimeout(advance, 300);
        }
      }
    } catch (error) {
      if (signal.aborted) return;
      const text =
        error instanceof Error ? error.message : 'Game script failed.';
      publish(false);
      const turn = currentTurn(root.doc()!);
      show(
        [],
        text,
        turn.value !== 'null' || turn.pending ? ['Reset'] : [],
        () => reset(turn),
      );
    } finally {
      busy = false;
      if (dirty) {
        dirty = false;
        const next = queuedAction;
        queuedAction = undefined;
        queueMicrotask(() => void run(next));
      }
    }
  }
  const refresh = () => void run();
  root.on('change', refresh);
  game.on('change', refresh);

  signal.addEventListener(
    'abort',
    () => {
      clearTimeout(timer);
      root.off('change', refresh);
      game.off('change', refresh);
      publish(false);
    },
    { once: true },
  );
  await run();
}
