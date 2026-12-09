// Small helpers shared by the daily game and the tutorial.
import type { Dir, GameState } from '../../shared/leapfrog';

/** The states so far (the start first) and the moves between them. */
export type Played = { history: GameState[]; moves: Dir[] };

const OPPOSITE: Record<Dir, Dir> = { 0: 2, 1: 3, 2: 0, 3: 1 };
/** Facing before a frog has moved: towards the player. */
const START_FACING: readonly Dir[] = [2, 3, 2];

/** The direction each frog last actually travelled. Flip travels against the input. */
export const frogFacing = (game: Played): Dir[] =>
  START_FACING.map((start, k) => {
    for (let i = game.history.length - 1; i > 0; i--) {
      const d = game.moves[i - 1];
      if (
        d !== undefined &&
        game.history[i]?.frogs[k] !== game.history[i - 1]?.frogs[k]
      )
        return k === 1 ? OPPOSITE[d] : d;
    }
    return start;
  });

export const sameState = (a: GameState, b: GameState) =>
  a.sunk === b.sunk &&
  a.frogs[0] === b.frogs[0] &&
  a.frogs[1] === b.frogs[1] &&
  a.frogs[2] === b.frogs[2];

/** How long the stack celebrates before the result pops up. */
export const winDelay = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 300 : 1500;
