import './index.css';

import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { showToast } from '@devvit/web/client';
import type { CompleteRequest, CompleteResponse, DailyStats, InitResponse } from '../shared/api';
import {
  DIR_GLYPHS,
  DUO_LEVELS,
  FROG_NAMES,
  LESSONS,
  PRACTICE_BANDS,
  DAILY_BANDS,
  dailyPuzzle,
  dayInfo,
  dayNumberOf,
  isStacked,
  makePuzzleSure,
  move,
  solveFrom,
  startState,
  type Dir,
  type GameState,
  type PracticeLevel,
  type Puzzle,
} from '../shared/leapfrog';
import { Board } from './game/Board';

type Mode =
  | { kind: 'daily' }
  | { kind: 'tutorial'; index: number }
  | { kind: 'practice'; level: PracticeLevel; seed: number }
  | { kind: 'duo'; index: number };

type Daily = {
  dayNumber: number;
  dayName: string;
  feel: string;
  puzzle: Puzzle;
  best: number | null;
  stats: DailyStats | null;
  /** False when the server couldn't be reached and the puzzle was made on this device. */
  online: boolean;
};

type Game = {
  mode: Mode;
  puzzle: Puzzle;
  history: GameState[];
  moves: Dir[];
  hints: number;
};

const TUTORIAL_KEY = 'leapfrog-tutorial-done';
const DEFAULT_MESSAGE = 'Hover an arrow to see where each frog will land.';
const DEAD_END = 'Dead end: there is no way to stack from here. Press Undo to step back.';

const storage = {
  get: (key: string) => {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set: (key: string, value: string) => {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Storage can be blocked inside the Reddit iframe; the tutorial just shows again.
    }
  },
};

const isPracticeLevel = (v: string): v is PracticeLevel => v in PRACTICE_BANDS;

const puzzleForMode = (mode: Mode, daily: Daily | null): Puzzle | null => {
  switch (mode.kind) {
    case 'daily':
      return daily?.puzzle ?? null;
    case 'tutorial': {
      const lesson = LESSONS[mode.index];
      return lesson ? makePuzzleSure(lesson.seed * 7919 + 101, lesson.cfg) : null;
    }
    case 'duo': {
      const level = DUO_LEVELS[mode.index];
      return level ? makePuzzleSure(104746, level.cfg) : null;
    }
    case 'practice': {
      const cfg = DAILY_BANDS[PRACTICE_BANDS[mode.level]];
      return cfg ? makePuzzleSure(mode.seed, cfg) : null;
    }
  }
};

const newGame = (mode: Mode, puzzle: Puzzle): Game => ({
  mode,
  puzzle,
  history: [startState(puzzle)],
  moves: [],
  hints: 0,
});

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

const button =
  'min-h-11 px-3.5 rounded-2xl border border-line bg-pond-2 font-semibold text-ink cursor-pointer transition-colors hover:bg-[#1a5f60] active:translate-y-px disabled:opacity-45 disabled:cursor-default disabled:translate-y-0 focus-visible:outline-3 focus-visible:outline-gold focus-visible:outline-offset-2';
const goldButton = `${button} !bg-gold !border-gold !text-[#2e2000] hover:!bg-[#ffcb5c]`;

export const App = () => {
  const [daily, setDaily] = useState<Daily | null>(null);
  // New players start with the tutorial while today's puzzle loads.
  const [game, setGame] = useState<Game | null>(() => {
    if (storage.get(TUTORIAL_KEY)) return null;
    const mode: Mode = { kind: 'tutorial', index: 0 };
    const puzzle = puzzleForMode(mode, null);
    return puzzle ? newGame(mode, puzzle) : null;
  });
  const [animation, setAnimation] = useState<{ id: number; from: GameState } | null>(null);
  const [message, setMessage] = useState(DEFAULT_MESSAGE);
  const [preview, setPreview] = useState<Dir | null>(null);
  const [hintDir, setHintDir] = useState<Dir | null>(null);
  const [winOpen, setWinOpen] = useState(false);
  const [practiceLevel, setPracticeLevel] = useState<PracticeLevel>('medium');
  const moveId = useRef(0);
  const winTimer = useRef(0);

  const start = useCallback(
    (mode: Mode, dailyData: Daily | null = daily) => {
      const puzzle = puzzleForMode(mode, dailyData);
      if (!puzzle) return;
      window.clearTimeout(winTimer.current);
      setGame(newGame(mode, puzzle));
      setAnimation(null);
      setPreview(null);
      setHintDir(null);
      setWinOpen(false);
      if (mode.kind === 'daily' && dailyData?.best != null) {
        setMessage(`You stacked today's puzzle in ${dailyData.best}. Go for the par star, or try a practice puzzle.`);
      } else {
        setMessage(DEFAULT_MESSAGE);
      }
    },
    [daily]
  );

  // Load today's puzzle from the server.
  useEffect(() => {
    const load = async () => {
      let data: Daily;
      try {
        const res = await fetch('/api/init');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const init: InitResponse = await res.json();
        data = {
          dayNumber: init.dayNumber,
          dayName: init.dayName,
          feel: init.feel,
          puzzle: init.puzzle,
          best: init.best,
          stats: init.stats,
          online: true,
        };
      } catch (err) {
        console.error('Could not load the daily puzzle, making it on this device instead', err);
        const day = dayNumberOf(new Date());
        const info = dayInfo(day);
        data = { dayNumber: day, dayName: info.name, feel: info.feel, puzzle: dailyPuzzle(day), best: null, stats: null, online: false };
      }
      setDaily(data);
      if (storage.get(TUTORIAL_KEY)) start({ kind: 'daily' }, data);
    };
    void load();
    // Runs once on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const puzzle = game?.puzzle ?? null;
  const current = game ? game.history[game.history.length - 1] ?? null : null;
  const won = puzzle && current ? isStacked(puzzle, current) : false;

  const ringDir = preview ?? hintDir;
  const ring = useMemo(
    () => (puzzle && current && ringDir !== null && !won ? move(puzzle, current, ringDir) : null),
    [puzzle, current, ringDir, won]
  );
  const previewDeadEnd = useMemo(
    () => (puzzle && ring && preview !== null ? solveFrom(puzzle, ring) === null : false),
    [puzzle, ring, preview]
  );

  const submitDaily = useCallback(async (moves: Dir[]) => {
    try {
      const body: CompleteRequest = { moves };
      const res = await fetch('/api/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: CompleteResponse = await res.json();
      setDaily((d) => (d ? { ...d, best: data.best, stats: data.stats } : d));
    } catch (err) {
      console.error('Could not record the result', err);
    }
  }, []);

  const doMove = useCallback(
    (d: Dir) => {
      if (!game || !current || won) return;
      const next = move(game.puzzle, current, d);
      const moves = [...game.moves, d];
      setGame({ ...game, history: [...game.history, next], moves });
      moveId.current++;
      setAnimation({ id: moveId.current, from: current });
      setHintDir(null);
      if (isStacked(game.puzzle, next)) {
        setMessage(game.puzzle.frogCount === 2 ? 'Both frogs stacked.' : 'All three frogs stacked.');
        winTimer.current = window.setTimeout(() => setWinOpen(true), 280);
        if (game.mode.kind === 'tutorial' && game.mode.index === LESSONS.length - 1) storage.set(TUTORIAL_KEY, 'done');
        if (game.mode.kind === 'daily' && daily?.online) void submitDaily(moves);
        return;
      }
      const f = next.frogs;
      const blocked = [0, 1, 2]
        .filter((k) => k < game.puzzle.frogCount && current.frogs[k] === f[k])
        .map((k) => FROG_NAMES[k] ?? '');
      const pair = game.puzzle.frogCount === 3 && (f[0] === f[1] || f[0] === f[2] || f[1] === f[2]);
      if (!solveFrom(game.puzzle, next)) setMessage(DEAD_END);
      else if (pair) setMessage('Two frogs stacked. One to go!');
      else setMessage(blocked.length ? `${blocked.join(' and ')} bumped and stayed put.` : 'Nice hop.');
    },
    [game, current, won, daily?.online, submitDaily]
  );

  const undo = useCallback(() => {
    if (!game || game.history.length < 2) return;
    window.clearTimeout(winTimer.current);
    setGame({ ...game, history: game.history.slice(0, -1), moves: game.moves.slice(0, -1) });
    setAnimation(null);
    setHintDir(null);
    setWinOpen(false);
    setMessage('Undone.');
  }, [game]);

  const reset = useCallback(() => {
    if (!game) return;
    window.clearTimeout(winTimer.current);
    setGame(newGame(game.mode, game.puzzle));
    setAnimation(null);
    setHintDir(null);
    setWinOpen(false);
    setMessage('Back to the start.');
  }, [game]);

  const hint = () => {
    if (!game || !current || won) return;
    const path = solveFrom(game.puzzle, current);
    const first = path?.[0];
    if (!path || first === undefined) {
      setMessage(DEAD_END);
      return;
    }
    setGame({ ...game, hints: game.hints + 1 });
    setHintDir(first);
    setMessage(`Try ${DIR_GLYPHS[first]}. You can stack in ${plural(path.length, 'more move')} from here.`);
  };

  const next = () => {
    if (!game) return;
    const m = game.mode;
    if (m.kind === 'tutorial') {
      if (m.index < LESSONS.length - 1) start({ kind: 'tutorial', index: m.index + 1 });
      else start({ kind: 'daily' });
    } else if (m.kind === 'duo') start({ kind: 'duo', index: (m.index + 1) % DUO_LEVELS.length });
    else start({ kind: 'practice', level: m.kind === 'practice' ? m.level : 'easy', seed: Math.floor(Math.random() * 1e9) });
  };

  const copyResult = async () => {
    if (!game) return;
    const m = game.mode;
    const n = game.moves.length;
    const head =
      m.kind === 'daily'
        ? `Leap Frog #${daily?.dayNumber ?? ''}`
        : m.kind === 'duo'
          ? `Leap Frog two-frog test ${m.index + 1}`
          : `Leap Frog practice (${m.kind === 'practice' ? m.level : ''})`;
    const frogs = game.puzzle.frogCount === 2 ? '🐸🐸' : '🐸🐸🐸';
    const text = `${head} ${frogs}\nStacked in ${n} · par ${game.puzzle.par}${n <= game.puzzle.par ? ' ⭐' : ''}${game.hints ? ` · ${plural(game.hints, 'hint')}` : ''}`;
    try {
      await navigator.clipboard.writeText(text);
      showToast('Result copied. Paste it in the comments!');
    } catch {
      showToast(text);
    }
  };

  // Keyboard controls
  useEffect(() => {
    const keys: Record<string, Dir> = { arrowleft: 0, a: 0, arrowup: 1, w: 1, arrowright: 2, d: 2, arrowdown: 3, s: 3 };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.target instanceof HTMLElement && ev.target.closest('select,input')) return;
      const k = ev.key.toLowerCase();
      const d = keys[k];
      if (d !== undefined) {
        ev.preventDefault();
        doMove(d);
      } else if (k === 'z' || k === 'u') undo();
      else if (k === 'r') reset();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [doMove, undo, reset]);

  if (!game || !puzzle || !current) {
    return (
      <div className="min-h-screen grid place-items-center font-display text-2xl text-mute">
        <span className="animate-pulse">🐸 Loading the pond…</span>
      </div>
    );
  }

  const mode = game.mode;
  const lesson = mode.kind === 'tutorial' ? LESSONS[mode.index] : null;
  const duo = mode.kind === 'duo' ? DUO_LEVELS[mode.index] : null;
  const subtitle =
    mode.kind === 'daily'
      ? daily
        ? `Daily #${daily.dayNumber} · ${daily.dayName} · ${daily.feel}`
        : 'Daily puzzle'
      : mode.kind === 'tutorial'
        ? `Tutorial ${mode.index + 1} of ${LESSONS.length}`
        : mode.kind === 'duo'
          ? `Two-frog playtest · ${mode.index + 1} of ${DUO_LEVELS.length} · ${duo?.label ?? ''}`
          : `Practice · ${mode.level}`;

  const n = game.moves.length;
  const perfect = n <= puzzle.par;
  const lastLesson = mode.kind === 'tutorial' && mode.index === LESSONS.length - 1;
  let winNote = perfect ? 'You matched the fewest possible moves.' : `Nicely done. It can be solved in ${puzzle.par}, so undo if you want the par star.`;
  if (game.hints) winNote += ` ${plural(game.hints, 'hint')} used.`;
  if (mode.kind === 'duo') winNote += ` Level ${mode.index + 1}: how did that feel?`;
  if (mode.kind === 'tutorial') winNote = lastLesson ? 'Tutorial done! You know everything you need for the daily puzzle.' : 'You got it.';
  const nextLabel =
    mode.kind === 'tutorial'
      ? lastLesson
        ? "Play today's puzzle"
        : 'Next lesson'
      : mode.kind === 'duo'
        ? mode.index < DUO_LEVELS.length - 1
          ? 'Next level'
          : 'Back to level 1'
        : mode.kind === 'daily'
          ? 'Try a practice puzzle'
          : 'Another practice puzzle';

  const shownMessage = preview !== null && previewDeadEnd ? 'Careful: that move leads to a dead end.' : message;

  const dpad: { d: Dir; label: string }[] = [
    { d: 0, label: 'Up-left' },
    { d: 1, label: 'Up-right' },
    { d: 3, label: 'Down-left' },
    { d: 2, label: 'Down-right' },
  ];

  return (
    <main className="mx-auto max-w-[1180px] px-4 pt-4 pb-10 font-sans">
      <header className="flex flex-wrap items-baseline gap-x-4 gap-y-1 mb-2">
        <h1 className="m-0 font-display font-bold text-4xl sm:text-5xl tracking-tight">Leap Frog</h1>
        <p className="m-0 font-semibold text-mute">{subtitle}</p>
      </header>

      {(lesson || duo) && (
        <p className="mb-3 max-w-[760px] rounded-2xl bg-gold px-4 py-3 text-[#2e2000]">
          <b className="font-display mr-1">{lesson ? lesson.title : 'Two-frog playtest'}</b>
          {lesson ? lesson.text : 'Just Hop and Flip: get both frogs onto one tile. Levels go from easy (1) to very hard (10).'}
          {lesson && (
            <button
              className="ml-2 underline font-semibold cursor-pointer"
              onClick={() => {
                storage.set(TUTORIAL_KEY, 'done');
                start({ kind: 'daily' });
              }}
            >
              Skip tutorial
            </button>
          )}
        </p>
      )}

      <section className="grid gap-5 md:grid-cols-[minmax(0,1fr)_320px] items-start">
        <Board puzzle={puzzle} state={current} animation={animation} ring={ring} onSwipe={doMove}>
          {won && winOpen && (
            <div className="absolute inset-0 grid place-items-center rounded-3xl bg-[rgba(6,34,36,.6)] p-4">
              <div className="grid w-full max-w-[330px] gap-2.5 rounded-3xl border-2 border-gold bg-panel p-5 text-center">
                <h2 className="m-0 font-display font-bold text-4xl">{perfect ? 'Perfect stack!' : 'Solved!'}</h2>
                <p className="m-0 font-display font-semibold text-xl">
                  {plural(n, 'move')} · par {puzzle.par}
                  {perfect ? ' · ★' : ''}
                </p>
                <p className="m-0 text-mute">{winNote}</p>
                {mode.kind === 'daily' && daily?.stats && (
                  <p className="m-0 text-mute text-sm">
                    {plural(daily.stats.solvers, 'player')} stacked today · {daily.stats.perfect} hit par
                  </p>
                )}
                <button className={goldButton} onClick={next}>
                  {nextLabel}
                </button>
                <div className="flex gap-2">
                  {mode.kind !== 'tutorial' && (
                    <button className={`${button} flex-1`} onClick={() => void copyResult()}>
                      Copy result
                    </button>
                  )}
                  <button className={`${button} flex-1`} onClick={() => setWinOpen(false)}>
                    Close
                  </button>
                </div>
              </div>
            </div>
          )}
        </Board>

        <aside className="grid gap-4 rounded-3xl border border-line bg-panel p-4">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl bg-pond-2 px-3.5 py-2.5">
              <b className="block font-display text-3xl leading-none tabular-nums">{n}</b>
              <span className="text-sm text-mute">moves</span>
            </div>
            <div className="rounded-2xl bg-pond-2 px-3.5 py-2.5">
              <b className="block font-display text-3xl leading-none tabular-nums">{puzzle.par}</b>
              <span className="text-sm text-mute">par</span>
            </div>
          </div>

          <ul className="m-0 grid list-none gap-2 p-0 text-[15px] leading-tight">
            {[
              { name: 'Hop', color: 'bg-hop', text: 'moves 1 tile the way you press' },
              { name: 'Flip', color: 'bg-flip', text: 'moves 1 tile the opposite way' },
              { name: 'Leap', color: 'bg-leap', text: 'jumps 2 tiles the way you press' },
            ]
              .slice(0, puzzle.frogCount)
              .map((f) => (
                <li key={f.name} className="grid grid-cols-[22px_3.2em_1fr] items-center gap-2.5">
                  <i className={`size-[22px] rounded-full shadow-[inset_0_-4px_0_rgba(0,0,0,.22)] ${f.color}`} />
                  <b className="font-display font-semibold">{f.name}</b>
                  <span className="text-mute">{f.text}</span>
                </li>
              ))}
          </ul>

          <div className="mx-auto grid w-full max-w-[250px] grid-cols-2 gap-2.5">
            {dpad.map(({ d, label }) => (
              <button
                key={d}
                aria-label={label}
                className={`${hintDir === d ? goldButton : button} h-16 text-3xl leading-none`}
                onClick={() => doMove(d)}
                onPointerEnter={(e) => {
                  if (e.pointerType === 'mouse') setPreview(d);
                }}
                onPointerLeave={() => setPreview(null)}
                onFocus={(e) => {
                  if (e.currentTarget.matches(':focus-visible')) setPreview(d);
                }}
                onBlur={() => setPreview(null)}
              >
                {DIR_GLYPHS[d]}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2 [&>*]:flex-auto">
            <button className={button} onClick={undo} disabled={game.history.length < 2}>
              Undo
            </button>
            <button className={button} onClick={reset}>
              Reset
            </button>
            <button className={button} onClick={hint}>
              Hint
            </button>
            {mode.kind === 'duo' && (
              <button className={button} onClick={() => start({ kind: 'duo', index: (mode.index + 1) % DUO_LEVELS.length })}>
                Skip level
              </button>
            )}
          </div>

          <p className="m-0 min-h-[3em] text-[15px] text-mute" aria-live="polite">
            {shownMessage}
          </p>

          <div className="flex flex-wrap gap-2 [&>*]:flex-auto">
            <button className={button} onClick={() => start({ kind: 'daily' })} disabled={!daily}>
              Today's puzzle
            </button>
            <button className={button} onClick={() => start({ kind: 'tutorial', index: 0 })}>
              Tutorial
            </button>
            <button className={goldButton} onClick={() => start({ kind: 'duo', index: 0 })}>
              Two-frog playtest
            </button>
            <select
              aria-label="Practice difficulty"
              className={button}
              value={practiceLevel}
              onChange={(e) => {
                if (isPracticeLevel(e.target.value)) setPracticeLevel(e.target.value);
              }}
            >
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
            <button
              className={button}
              onClick={() => start({ kind: 'practice', level: practiceLevel, seed: Math.floor(Math.random() * 1e9) })}
            >
              New practice
            </button>
          </div>
        </aside>
      </section>

      <details className="mt-7 text-[15px]">
        <summary className="cursor-pointer font-display text-xl font-semibold">How to play</summary>
        <div className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2 text-mute">
          <p className="m-0">
            <b className="text-ink">Goal:</b> stack every frog on one tile. One press moves all the frogs at once.
          </p>
          <p className="m-0">
            <b className="text-ink">Rock:</b> blocks every frog. Leap can't jump over it.
          </p>
          <p className="m-0">
            <b className="text-ink">Water:</b> Hop and Flip can't enter. Leap can jump across but can't land in it.
          </p>
          <p className="m-0">
            <b className="text-ink">Lily pad:</b> any frog can land. When the last frog hops off, it sinks and becomes water.
          </p>
          <p className="m-0">
            <b className="text-ink">Bumps:</b> the pond's edge stops frogs too. A blocked frog stays put while the others move.
          </p>
          <p className="m-0">
            <b className="text-ink">Controls:</b> arrow buttons, arrow keys or WASD, or swipe the board. Z undoes, R resets.
          </p>
          <p className="m-0 sm:col-span-2">
            Par is the fewest moves possible. Everyone gets the same daily puzzle. Monday is gentle, and the puzzles get
            trickier through the week.
          </p>
        </div>
      </details>
    </main>
  );
};

document.body.classList.add('pond');
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
