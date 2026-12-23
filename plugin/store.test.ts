import { afterEach, expect, it, vi } from 'vitest';
import { usePanel } from './store';

afterEach(() => usePanel.setState(usePanel.getInitialState(), true));

it('keeps local setup choices across remote updates and replaces stale actions', () => {
  const { configure, show } = usePanel.getState();
  const start = vi.fn();
  const roll = vi.fn();
  show([], 'Welcome', ['Start'], start);
  configure('Players', 'Player vs Player');
  show(
    ['Welcome'],
    'Roll',
    [{ id: 'roll blue', label: 'Roll all 4 dice' }],
    roll,
  );
  const panel = usePanel.getState();
  expect(panel.settings.Players).toBe('Player vs Player');
  panel.select(panel.actions[0].id);
  expect(roll).toHaveBeenCalledWith('roll blue');
  expect(start).not.toHaveBeenCalled();
  show([], 'Disconnected');
  expect(usePanel.getState().actions).toEqual([]);
});

it('combines prompts with the shared log without repeating the last messages', () => {
  const history = Array.from({ length: 105 }, (_, i) => String(i));
  usePanel.getState().show(history, '103\n\n104\n\nRoll');
  const { lines } = usePanel.getState();
  expect(lines).toHaveLength(100);
  expect(lines.slice(-4)).toEqual(['102', '103', '104', 'Roll']);
});
