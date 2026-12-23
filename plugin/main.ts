import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { Panel } from './Panel';
import { startPractice } from './practice';
import { usePanel } from './store';

createRoot(document.getElementById('root')!).render(createElement(Panel));
try {
  await startPractice();
} catch (error) {
  usePanel.getState().show([], String(error));
}
