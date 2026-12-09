import type { Difficulty, Puzzle } from './leapfrog';

export type DailyStats = {
  /** Players who stacked this puzzle. */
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
  /** Today's puzzle for each difficulty. */
  puzzles: Record<Difficulty, Puzzle>;
  /** This player's fewest moves on each puzzle, if they've solved it. */
  best: Record<Difficulty, number | null>;
  stats: Record<Difficulty, DailyStats>;
  /** Days in a row this player has stacked at least one puzzle, counting today or yesterday. */
  streak: number;
};

/** How a player did on one puzzle. */
export type Result = 'none' | 'solved' | 'perfect';

/** What the title page shows: today's results and the player's streak. Cheap to fetch. */
export type ProgressResponse = {
  type: 'progress';
  dayNumber: number;
  results: Record<Difficulty, Result>;
  streak: number;
};

export type CompleteRequest = {
  difficulty: Difficulty;
  moves: number[];
};

export type CompleteResponse = {
  type: 'complete';
  /** False if the moves didn't solve the puzzle, or the player isn't logged in. */
  recorded: boolean;
  best: number | null;
  stats: DailyStats;
  streak: number;
};

export type ErrorResponse = {
  status: 'error';
  message: string;
};
