import { context, redis } from '@devvit/web/server';
import { dailyPuzzle, dayNumberOf, type Puzzle } from '../../shared/leapfrog';
import type { DailyStats } from '../../shared/api';

const puzzleKey = (day: number) => `puzzle:${day}`;
const scoresKey = (day: number) => `scores:${day}`;
const statsKey = (day: number) => `stats:${day}`;

const isNumberArray = (v: unknown): v is number[] =>
  Array.isArray(v) && v.every((x) => typeof x === 'number');

const isPuzzle = (v: unknown): v is Puzzle => {
  if (typeof v !== 'object' || v === null) return false;
  if (!('n' in v && 'frogCount' in v && 'tiles' in v && 'frogs' in v && 'par' in v && 'solution' in v)) return false;
  return (
    typeof v.n === 'number' &&
    (v.frogCount === 2 || v.frogCount === 3) &&
    isNumberArray(v.tiles) &&
    isNumberArray(v.frogs) &&
    v.frogs.length === 3 &&
    typeof v.par === 'number' &&
    isNumberArray(v.solution)
  );
};

/** The day this post's puzzle belongs to. Posts made before days were stored fall back to today. */
export const postDay = (): number => {
  const day = context.postData?.day;
  return typeof day === 'number' ? day : dayNumberOf(new Date());
};

/**
 * The puzzle for a day. It's saved in Redis the first time, so tuning the generator later
 * never changes a puzzle people have already played.
 */
export const getDailyPuzzle = async (day: number): Promise<Puzzle> => {
  const saved = await redis.get(puzzleKey(day));
  if (saved) {
    const parsed: unknown = JSON.parse(saved);
    if (isPuzzle(parsed)) return parsed;
  }
  const puzzle = dailyPuzzle(day);
  await redis.set(puzzleKey(day), JSON.stringify(puzzle));
  return puzzle;
};

export const getStats = async (day: number): Promise<DailyStats> => {
  const [solvers, perfect] = await redis.hMGet(statsKey(day), ['solvers', 'perfect']);
  return { solvers: Number(solvers ?? 0), perfect: Number(perfect ?? 0) };
};

export const getBest = async (day: number, username: string): Promise<number | null> =>
  (await redis.zScore(scoresKey(day), username)) ?? null;

/** Records a verified solve. Keeps each player's fewest moves and updates the day's counts. */
export const recordSolve = async (day: number, username: string, moves: number, par: number): Promise<number> => {
  const previous = await getBest(day, username);
  if (previous !== null && previous <= moves) return previous;
  await redis.zAdd(scoresKey(day), { member: username, score: moves });
  if (previous === null) await redis.hIncrBy(statsKey(day), 'solvers', 1);
  if (moves <= par && (previous === null || previous > par)) await redis.hIncrBy(statsKey(day), 'perfect', 1);
  return moves;
};
