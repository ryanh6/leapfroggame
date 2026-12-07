import type { Puzzle } from './leapfrog';

export type DailyStats = {
  /** Players who stacked today's puzzle. */
  solvers: number;
  /** Players who stacked it in par. */
  perfect: number;
};

export type InitResponse = {
  type: 'init';
  postId: string;
  username: string | null;
  dayNumber: number;
  dayName: string;
  feel: string;
  puzzle: Puzzle;
  /** This player's fewest moves on this puzzle, if they've solved it. */
  best: number | null;
  stats: DailyStats;
};

export type CompleteRequest = {
  moves: number[];
};

export type CompleteResponse = {
  type: 'complete';
  /** False if the moves didn't solve the puzzle, or the player isn't logged in. */
  recorded: boolean;
  best: number | null;
  stats: DailyStats;
};

export type ErrorResponse = {
  status: 'error';
  message: string;
};
