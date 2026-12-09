import { context, redis } from '@devvit/web/server';
import { dailyPuzzle, dayNumberOf, type Difficulty, type Puzzle } from '../../shared/leapfrog';
import type { DailyStats } from '../../shared/api';

// Bump this when puzzle generation changes, so puzzles (and scores) saved by older versions aren't reused.
const VERSION = 'v6';
const puzzleKey = (day: number, difficulty: Difficulty) => `puzzle:${VERSION}:${day}:${difficulty}`;
const scoresKey = (day: number, difficulty: Difficulty) => `scores:${VERSION}:${day}:${difficulty}`;
const statsKey = (day: number, difficulty: Difficulty) => `stats:${VERSION}:${day}:${difficulty}`;
/** Each player's streak: the last day they stacked a puzzle and how many days in a row. */
const streakKey = (username: string) => `streak:${username}`;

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
 * The puzzle for a day and difficulty. It's saved in Redis the first time, so tuning the generator later
 * never changes a puzzle people have already played.
 */
export const getDailyPuzzle = async (day: number, difficulty: Difficulty): Promise<Puzzle> => {
  const saved = await redis.get(puzzleKey(day, difficulty));
  if (saved) {
    const parsed: unknown = JSON.parse(saved);
    if (isPuzzle(parsed)) return parsed;
  }
  const puzzle = dailyPuzzle(day, difficulty);
  await redis.set(puzzleKey(day, difficulty), JSON.stringify(puzzle));
  return puzzle;
};

export const getStats = async (day: number, difficulty: Difficulty): Promise<DailyStats> => {
  const [solvers, perfect] = await redis.hMGet(statsKey(day, difficulty), ['solvers', 'perfect']);
  return { solvers: Number(solvers ?? 0), perfect: Number(perfect ?? 0) };
};

export const getBest = async (day: number, difficulty: Difficulty, username: string): Promise<number | null> =>
  (await redis.zScore(scoresKey(day, difficulty), username)) ?? null;

/** Records a verified solve. Keeps each player's fewest moves and updates the day's counts. */
export const recordSolve = async (
  day: number,
  difficulty: Difficulty,
  username: string,
  moves: number,
  par: number
): Promise<number> => {
  const previous = await getBest(day, difficulty, username);
  if (previous !== null && previous <= moves) return previous;
  await redis.zAdd(scoresKey(day, difficulty), { member: username, score: moves });
  if (previous === null) await redis.hIncrBy(statsKey(day, difficulty), 'solvers', 1);
  if (moves <= par && (previous === null || previous > par)) await redis.hIncrBy(statsKey(day, difficulty), 'perfect', 1);
  return moves;
};

/** Days in a row the player has stacked a puzzle. A streak survives until a whole day is missed. */
export const getStreak = async (username: string): Promise<number> => {
  const saved = await redis.hGetAll(streakKey(username));
  const last = Number(saved.last);
  const today = dayNumberOf(new Date());
  return last >= today - 1 ? Number(saved.count ?? 0) : 0;
};

/** Counts a solve towards the streak. Only today's puzzle counts, so old posts can't fill in missed days. */
export const recordStreak = async (username: string, day: number): Promise<number> => {
  const today = dayNumberOf(new Date());
  if (day !== today) return getStreak(username);
  const saved = await redis.hGetAll(streakKey(username));
  const last = Number(saved.last);
  const count = Number(saved.count ?? 0);
  if (last === today) return count;
  const next = last === today - 1 ? count + 1 : 1;
  await redis.hSet(streakKey(username), { last: String(today), count: String(next) });
  return next;
};
