import { Hono } from 'hono';
import { context, reddit } from '@devvit/web/server';
import type { CompleteRequest, CompleteResponse, ErrorResponse, InitResponse, ProgressResponse, Result } from '../../shared/api';
import { checkSolution, dayInfo, DIFFICULTIES, isDifficulty, type Difficulty } from '../../shared/leapfrog';
import { getBest, getDailyPuzzle, getStats, getStreak, postDay, recordSolve, recordStreak } from '../core/daily';

export const api = new Hono();

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : 'Unknown error');

/** Runs `get` for every difficulty at once and returns the results keyed by difficulty. */
const perDifficulty = async <T>(get: (d: Difficulty) => Promise<T>): Promise<Record<Difficulty, T>> => {
  const [easy, medium, hard] = await Promise.all(DIFFICULTIES.map(get));
  if (easy === undefined || medium === undefined || hard === undefined) throw new Error('Missing difficulty');
  return { easy, medium, hard };
};

api.get('/init', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'postId is required but missing from context' }, 400);
  }
  try {
    const day = postDay();
    const [puzzles, username, stats] = await Promise.all([
      perDifficulty((d) => getDailyPuzzle(day, d)),
      reddit.getCurrentUsername(),
      perDifficulty((d) => getStats(day, d)),
    ]);
    const [best, streak] = await Promise.all([
      perDifficulty(async (d) => (username ? await getBest(day, d, username) : null)),
      username ? getStreak(username) : 0,
    ]);
    const info = dayInfo(day);
    return c.json<InitResponse>({
      type: 'init',
      postId,
      username: username ?? null,
      dayNumber: day,
      dayName: info.name,
      puzzles,
      best,
      stats,
      streak,
    });
  } catch (error) {
    console.error(`API init error for post ${postId}:`, error);
    return c.json<ErrorResponse>({ status: 'error', message: `Initialization failed: ${errorMessage(error)}` }, 400);
  }
});

api.post('/complete', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'postId is required' }, 400);
  }
  try {
    const body = await c.req.json<CompleteRequest>();
    const moves: unknown = body.moves;
    const difficulty: unknown = body.difficulty;
    if (!isDifficulty(difficulty)) {
      return c.json<ErrorResponse>({ status: 'error', message: 'difficulty must be easy, medium or hard' }, 400);
    }
    if (!Array.isArray(moves) || moves.length > 500 || !moves.every((m) => typeof m === 'number')) {
      return c.json<ErrorResponse>({ status: 'error', message: 'moves must be a list of directions' }, 400);
    }
    const day = postDay();
    const [puzzle, username] = await Promise.all([getDailyPuzzle(day, difficulty), reddit.getCurrentUsername()]);
    // The server replays the moves itself, so a score only counts if it really solves the puzzle.
    const solved = checkSolution(puzzle, moves);
    const best = username && solved ? await recordSolve(day, difficulty, username, moves.length, puzzle.par) : null;
    const streak = username ? await (solved ? recordStreak(username, day) : getStreak(username)) : 0;
    return c.json<CompleteResponse>({
      type: 'complete',
      recorded: best !== null,
      best: best ?? (username ? await getBest(day, difficulty, username) : null),
      stats: await getStats(day, difficulty),
      streak,
    });
  } catch (error) {
    console.error(`API complete error for post ${postId}:`, error);
    return c.json<ErrorResponse>({ status: 'error', message: errorMessage(error) }, 400);
  }
});

// The title page's view of today: which puzzles this player has stacked, and their streak.
api.get('/progress', async (c) => {
  try {
    const day = postDay();
    const username = await reddit.getCurrentUsername();
    if (!username) {
      return c.json<ProgressResponse>({
        type: 'progress',
        dayNumber: day,
        results: { easy: 'none', medium: 'none', hard: 'none' },
        streak: 0,
      });
    }
    const [results, streak] = await Promise.all([
      perDifficulty(async (d): Promise<Result> => {
        const best = await getBest(day, d, username);
        if (best === null) return 'none';
        const puzzle = await getDailyPuzzle(day, d);
        return best <= puzzle.par ? 'perfect' : 'solved';
      }),
      getStreak(username),
    ]);
    return c.json<ProgressResponse>({ type: 'progress', dayNumber: day, results, streak });
  } catch (error) {
    console.error('API progress error:', error);
    return c.json<ErrorResponse>({ status: 'error', message: errorMessage(error) }, 400);
  }
});
