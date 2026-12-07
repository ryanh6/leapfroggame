import { Hono } from 'hono';
import { context, reddit } from '@devvit/web/server';
import type { CompleteRequest, CompleteResponse, ErrorResponse, InitResponse } from '../../shared/api';
import { checkSolution, dayInfo } from '../../shared/leapfrog';
import { getBest, getDailyPuzzle, getStats, postDay, recordSolve } from '../core/daily';

export const api = new Hono();

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : 'Unknown error');

api.get('/init', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'postId is required but missing from context' }, 400);
  }
  try {
    const day = postDay();
    const [puzzle, username, stats] = await Promise.all([
      getDailyPuzzle(day),
      reddit.getCurrentUsername(),
      getStats(day),
    ]);
    const info = dayInfo(day);
    return c.json<InitResponse>({
      type: 'init',
      postId,
      username: username ?? null,
      dayNumber: day,
      dayName: info.name,
      feel: info.feel,
      puzzle,
      best: username ? await getBest(day, username) : null,
      stats,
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
    if (!Array.isArray(moves) || moves.length > 500 || !moves.every((m) => typeof m === 'number')) {
      return c.json<ErrorResponse>({ status: 'error', message: 'moves must be a list of directions' }, 400);
    }
    const day = postDay();
    const [puzzle, username] = await Promise.all([getDailyPuzzle(day), reddit.getCurrentUsername()]);
    // The server replays the moves itself, so a score only counts if it really solves the puzzle.
    const solved = checkSolution(puzzle, moves);
    const best = username && solved ? await recordSolve(day, username, moves.length, puzzle.par) : null;
    return c.json<CompleteResponse>({
      type: 'complete',
      recorded: best !== null,
      best: best ?? (username ? await getBest(day, username) : null),
      stats: await getStats(day),
    });
  } catch (error) {
    console.error(`API complete error for post ${postId}:`, error);
    return c.json<ErrorResponse>({ status: 'error', message: errorMessage(error) }, 400);
  }
});
