import { runTable } from './sdk/table';
import { practice, describeTurn, type GameState } from './rules';
import { usePanel, gameOptions } from './store';

export function startPractice() {
  return runTable<GameState>({
    key: 'ur',
    show: usePanel.getState().show,
    describe: describeTurn,
    evaluate: (input) =>
      practice({
        ...input,
        ...gameOptions(usePanel.getState().settings),
        rolls: input.action?.startsWith('roll ')
          ? Array.from({ length: 4 }, Math.random)
          : [],
      }),
  });
}
