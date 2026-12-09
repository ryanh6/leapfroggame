import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import type { Difficulty } from '../../shared/leapfrog';
import { App } from '../game';

/** Shows the game on a page, starting on the difficulty picked on the main screen. */
export const startGame = (difficulty: Difficulty) => {
  document.body.classList.add('pond');
  const root = document.getElementById('root');
  if (!root) throw new Error('Missing #root element');
  createRoot(root).render(
    <StrictMode>
      <App start={difficulty} />
    </StrictMode>
  );
};
