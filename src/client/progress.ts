// Today's results and the daily streak, shared by the title page and the game.
// The server is the record when it can be reached; a copy on this device keeps
// things working offline and in the playtest.
import type { ProgressResponse, Result } from '../shared/api';
import { DIFFICULTIES, type Difficulty } from '../shared/leapfrog';

export type Progress = {
  results: Record<Difficulty, Result>;
  streak: number;
};

type LocalProgress = {
  day: number;
  results: Partial<Record<Difficulty, Result>>;
  /** The last day a puzzle was stacked on this device, and the run of days up to it. */
  streakDay: number;
  streak: number;
};

const KEY = 'leapfrog-progress';
const RANK: Record<Result, number> = { none: 0, solved: 1, perfect: 2 };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null;

const readLocal = (): LocalProgress => {
  const empty: LocalProgress = { day: 0, results: {}, streakDay: 0, streak: 0 };
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!isRecord(parsed)) return empty;
    const results: Partial<Record<Difficulty, Result>> = {};
    const saved = isRecord(parsed.results) ? parsed.results : {};
    for (const d of DIFFICULTIES) {
      const r = saved[d];
      if (r === 'solved' || r === 'perfect') results[d] = r;
    }
    return {
      day: typeof parsed.day === 'number' ? parsed.day : 0,
      results,
      streakDay: typeof parsed.streakDay === 'number' ? parsed.streakDay : 0,
      streak: typeof parsed.streak === 'number' ? parsed.streak : 0,
    };
  } catch {
    return empty;
  }
};

const better = (a: Result, b: Result): Result => (RANK[a] >= RANK[b] ? a : b);

/** This device's view of a day. */
export const localProgress = (day: number): Progress => {
  const saved = readLocal();
  const out: Record<Difficulty, Result> = {
    easy: 'none',
    medium: 'none',
    hard: 'none',
  };
  if (saved.day === day)
    for (const d of DIFFICULTIES) out[d] = saved.results[d] ?? 'none';
  return {
    results: out,
    streak: saved.streakDay >= day - 1 ? saved.streak : 0,
  };
};

/** Notes a solve on this device and returns the local streak. */
export const recordLocal = (
  day: number,
  difficulty: Difficulty,
  result: Result
): number => {
  const saved = readLocal();
  const results = saved.day === day ? saved.results : {};
  results[difficulty] = better(result, results[difficulty] ?? 'none');
  let { streakDay, streak } = saved;
  if (streakDay !== day) {
    streak = streakDay === day - 1 ? streak + 1 : 1;
    streakDay = day;
  }
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({ day, results, streakDay, streak })
    );
  } catch {
    // Storage can be off (private mode); progress just isn't kept.
  }
  return streak;
};

/** Merges the server's view with this device's, keeping the better of each. */
export const fetchProgress = async (day: number): Promise<Progress> => {
  const local = localProgress(day);
  try {
    const res = await fetch('/api/progress');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const server: ProgressResponse = await res.json();
    if (server.dayNumber !== day) return local;
    return {
      results: {
        easy: better(server.results.easy, local.results.easy),
        medium: better(server.results.medium, local.results.medium),
        hard: better(server.results.hard, local.results.hard),
      },
      streak: Math.max(server.streak, local.streak),
    };
  } catch {
    return local;
  }
};

/** Milliseconds until the next daily puzzle (midnight UTC). */
export const msToNextPuzzle = (now = Date.now()): number => {
  const d = new Date(now);
  return (
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) - now
  );
};

/** "6h 12m", or "12m 30s" in the last hour. */
export const formatCountdown = (ms: number): string => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m ${s % 60}s`;
};

const TUTORIAL_KEY = 'leapfrog-tutorial-done';

/** Whether this device has finished the tutorial (or skipped it by playing a puzzle). */
export const tutorialDone = (): boolean => {
  try {
    return (
      localStorage.getItem(TUTORIAL_KEY) === '1' || readLocal().streakDay > 0
    );
  } catch {
    return false;
  }
};

export const markTutorialDone = () => {
  try {
    localStorage.setItem(TUTORIAL_KEY, '1');
  } catch {
    // Storage can be off (private mode); the tutorial is just offered again.
  }
};
