import { create } from 'zustand';
import type { Action, Show } from './sdk/evaluate';

export const options = {
  Players: { 'Player vs Bot': 1, 'Player vs Player': 2, 'Bot vs Bot': 0 },
  'Game time?': { 'Short (3 gems)': 3, 'Long (7 gems)': 7 },
} satisfies Record<string, Record<string, number>>;
export type Settings = {
  [K in keyof typeof options]: keyof (typeof options)[K];
};

export function gameOptions(settings: Settings) {
  return {
    players: options.Players[settings.Players],
    count: options['Game time?'][settings['Game time?']],
  };
}

interface Panel {
  settings: Settings;
  lines: string[];
  actions: Action[];
  select: (id: string) => void;
  configure: (key: keyof Settings, value: string) => void;
  show: Show;
}

// Only local preferences and the current view live here. Automerge owns turns.
export const usePanel = create<Panel>((set) => ({
  settings: {
    Players: 'Player vs Bot',
    'Game time?': 'Short (3 gems)',
  },
  lines: ['Connecting to the table…'],
  actions: [],
  select: () => {},
  configure: (key, value) =>
    set(({ settings }) => ({ settings: { ...settings, [key]: value } })),
  show(history, text, buttons = [], select = () => {}) {
    const prompt = text.split(/\n\s*\n/u).filter(Boolean);
    let overlap = Math.min(history.length, prompt.length);
    const matches = (n: number) =>
      prompt.slice(0, n).every((line, i) => history.at(i - n) === line);
    while (overlap && !matches(overlap)) overlap--;
    set({
      lines: [...history, ...prompt.slice(overlap)].slice(-100),
      actions: buttons.map((action) =>
        typeof action === 'string' ? { id: action, label: action } : action,
      ),
      select,
    });
  },
}));
