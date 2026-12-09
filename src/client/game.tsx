import './index.css';

import { useCallback, useEffect, useRef, useState } from 'react';
import { exitExpandedMode, showToast } from '@devvit/web/client';
import type {
  CompleteRequest,
  CompleteResponse,
  DailyStats,
  InitResponse,
} from '../shared/api';
import {
  DIFFICULTIES,
  DIR_GLYPHS,
  DIFFICULTY_LABELS,
  dailyPuzzle,
  dayInfo,
  dayNumberOf,
  isStacked,
  move,
  solveFrom,
  startState,
  type Difficulty,
  type Dir,
  type GameState,
  type Puzzle,
} from '../shared/leapfrog';
import { Board } from './game/Board';
import { frogFacing, sameState, winDelay } from './game/play';
import { Countdown } from './Countdown';
import {
  BackIcon,
  FlameIcon,
  ButtonLabel,
  HintIcon,
  RestartIcon,
  SoundIcon,
  StarIcon,
  UndoIcon,
} from './icons';
import { localProgress, recordLocal } from './progress';
import { isMuted, setMuted, sounds } from './sound';

/** The win card's "play the next level" button, in that level's colour. */
const NEXT_STYLE: Record<Difficulty, string> = {
  easy: 'tile-btn-grass',
  medium: 'tile-btn-gold',
  hard: 'tile-btn-coral',
};

/** A chunky white "go on" arrow, outlined faintly like the lettering. */
const NextArrow = () => (
  <svg
    viewBox="0 0 24 24"
    aria-hidden="true"
    // Pinned to the right edge, so the word itself stays in the middle of the button.
    className="absolute top-1/2 right-5 -translate-y-[40%] drop-shadow-[0_2px_0_rgba(0,0,0,0.18)]"
  >
    <path
      d="M9 5.5 15.5 12 9 18.5"
      fill="none"
      stroke="white"
      strokeWidth="4.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

type Daily = {
  dayNumber: number;
  dayName: string;
  /** Filled in by the server, or made on this device one at a time when offline. */
  puzzles: Partial<Record<Difficulty, Puzzle>>;
  best: Record<Difficulty, number | null>;
  stats: Record<Difficulty, DailyStats> | null;
  /** False when the server couldn't be reached and the puzzles are made on this device. */
  online: boolean;
  /** Days in a row with a stacked puzzle. */
  streak: number;
};

type Game = {
  puzzle: Puzzle;
  history: GameState[];
  moves: Dir[];
  hints: number;
};

/** The current hint: a move to try, or 'dead' when no solution is left from here. */
type Hint = Dir | 'dead' | null;

const NO_BEST: Record<Difficulty, number | null> = {
  easy: null,
  medium: null,
  hard: null,
};

const newGame = (puzzle: Puzzle): Game => ({
  puzzle,
  history: [startState(puzzle)],
  moves: [],
  hints: 0,
});

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** One star for solving, two within 2 of par, three for par. */
const starsFor = (moves: number, par: number) =>
  moves <= par ? 3 : moves <= par + 2 ? 2 : 1;

const nextDifficulty = (d: Difficulty): Difficulty | null =>
  DIFFICULTIES[DIFFICULTIES.indexOf(d) + 1] ?? null;

/** The chip colour for each difficulty, matching the title page buttons. */
const DIFFICULTY_CHIP: Record<Difficulty, string> = {
  easy: 'bg-easy text-[#24400f]',
  medium: 'bg-medium text-[#4a2c00]',
  hard: 'bg-hard text-white',
};

type AppProps = {
  /** The difficulty picked on the main screen. */
  start: Difficulty;
};

export const App = ({ start }: AppProps) => {
  const [daily, setDaily] = useState<Daily | null>(null);
  const [difficulty, setDifficulty] = useState<Difficulty>(start);
  // Each difficulty keeps its own game, so moving on to the next one and back doesn't lose progress.
  const [games, setGames] = useState<Partial<Record<Difficulty, Game>>>({});
  const [animation, setAnimation] = useState<{
    id: number;
    from: GameState;
  } | null>(null);
  const [winOpen, setWinOpen] = useState(false);
  const [hint, setHint] = useState<Hint>(null);
  const [bump, setBump] = useState<{ id: number; dir: Dir } | null>(null);
  const [muted, setMutedState] = useState(isMuted);
  const moveId = useRef(0);
  const winTimer = useRef(0);

  const game = games[difficulty] ?? null;
  const setGame = useCallback(
    (d: Difficulty, g: Game) => setGames((all) => ({ ...all, [d]: g })),
    []
  );

  /** Shows a difficulty, making its puzzle on this device first if needed. */
  const open = useCallback(
    (d: Difficulty, data: Daily | null = daily) => {
      if (!data) return;
      window.clearTimeout(winTimer.current);
      setDifficulty(d);
      setAnimation(null);
      setWinOpen(false);
      setHint(null);
      if (games[d]) return;
      let puzzle = data.puzzles[d];
      if (!puzzle) {
        puzzle = dailyPuzzle(data.dayNumber, d);
        const made = puzzle;
        setDaily((cur) =>
          cur ? { ...cur, puzzles: { ...cur.puzzles, [d]: made } } : cur
        );
      }
      setGame(d, newGame(puzzle));
    },
    [daily, games, setGame]
  );

  // Load today's puzzles from the server.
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
          puzzles: init.puzzles,
          best: init.best,
          stats: init.stats,
          online: true,
          streak: Math.max(init.streak, localProgress(init.dayNumber).streak),
        };
      } catch (err) {
        console.error(
          'Could not load the daily puzzles, making them on this device instead',
          err
        );
        const day = dayNumberOf(new Date());
        data = {
          dayNumber: day,
          dayName: dayInfo(day).name,
          puzzles: {},
          best: NO_BEST,
          stats: null,
          online: false,
          streak: localProgress(day).streak,
        };
      }
      setDaily(data);
      open(start, data);
    };
    void load();
    // Runs once on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const puzzle = game?.puzzle ?? null;
  const current = game ? (game.history[game.history.length - 1] ?? null) : null;
  const won = puzzle && current ? isStacked(puzzle, current) : false;

  const submit = useCallback(async (d: Difficulty, moves: Dir[]) => {
    try {
      const body: CompleteRequest = { difficulty: d, moves };
      const res = await fetch('/api/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: CompleteResponse = await res.json();
      setDaily((cur) =>
        cur
          ? {
              ...cur,
              best: { ...cur.best, [d]: data.best },
              stats: cur.stats ? { ...cur.stats, [d]: data.stats } : cur.stats,
              streak: Math.max(cur.streak, data.streak),
            }
          : cur
      );
    } catch (err) {
      console.error('Could not record the result', err);
    }
  }, []);

  const doMove = useCallback(
    (dir: Dir) => {
      if (!game || !current || won) return;
      const next = move(game.puzzle, current, dir);
      // A press where every frog is blocked changes nothing, so it doesn't count as a move.
      if (sameState(current, next)) {
        setBump((b) => ({ id: (b?.id ?? 0) + 1, dir }));
        return;
      }
      const moves = [...game.moves, dir];
      setGame(difficulty, { ...game, history: [...game.history, next], moves });
      moveId.current++;
      setAnimation({ id: moveId.current, from: current });
      setHint(null);
      if (isStacked(game.puzzle, next)) {
        winTimer.current = window.setTimeout(
          () => setWinOpen(true),
          winDelay()
        );
        if (daily) {
          const result = moves.length <= game.puzzle.par ? 'perfect' : 'solved';
          const streak = recordLocal(daily.dayNumber, difficulty, result);
          setDaily((cur) =>
            cur ? { ...cur, streak: Math.max(cur.streak, streak) } : cur
          );
        }
        if (daily?.online) void submit(difficulty, moves);
        else {
          // Offline: remember the best on this device for this visit.
          setDaily((cur) => {
            if (!cur) return cur;
            const prev = cur.best[difficulty];
            return {
              ...cur,
              best: {
                ...cur.best,
                [difficulty]:
                  prev === null ? moves.length : Math.min(prev, moves.length),
              },
            };
          });
        }
      }
    },
    [game, current, won, difficulty, daily, submit, setGame]
  );

  const undo = useCallback(() => {
    if (!game || game.history.length < 2) return;
    window.clearTimeout(winTimer.current);
    setGame(difficulty, {
      ...game,
      history: game.history.slice(0, -1),
      moves: game.moves.slice(0, -1),
    });
    setAnimation(null);
    setWinOpen(false);
    setHint(null);
  }, [game, difficulty, setGame]);

  const reset = useCallback(() => {
    if (!game) return;
    window.clearTimeout(winTimer.current);
    // Hints used still count after a restart.
    setGame(difficulty, { ...newGame(game.puzzle), hints: game.hints });
    setAnimation(null);
    setWinOpen(false);
    setHint(null);
  }, [game, difficulty, setGame]);

  const showHint = useCallback(() => {
    if (!game || !current || won) return;
    const first = solveFrom(game.puzzle, current)?.[0];
    if (first === undefined) {
      setHint('dead');
      return;
    }
    setGame(difficulty, { ...game, hints: game.hints + 1 });
    setHint(first);
  }, [game, current, won, difficulty, setGame]);

  const copyResult = async () => {
    if (!game || !daily) return;
    const n = game.moves.length;
    const stars = starsFor(n, game.puzzle.par);
    const lines = [
      `Leap Frog #${daily.dayNumber} · ${DIFFICULTY_LABELS[difficulty]} ${'🐸'.repeat(game.puzzle.frogCount)}`,
      `${'⭐'.repeat(stars)}${'▫️'.repeat(3 - stars)} ${n} moves · par ${game.puzzle.par}${game.hints ? ` · ${plural(game.hints, 'hint')}` : ''}`,
      game.moves.map((d) => DIR_GLYPHS[d]).join(''),
    ];
    if (daily.streak > 1) lines.push(`🔥 ${daily.streak}-day streak`);
    const text = lines.join('\n');
    try {
      await navigator.clipboard.writeText(text);
      showToast('Result copied. Paste it in the comments!');
    } catch {
      showToast(text);
    }
  };

  // Keyboard controls
  useEffect(() => {
    const keys: Record<string, Dir> = {
      arrowleft: 0,
      a: 0,
      arrowup: 1,
      w: 1,
      arrowright: 2,
      d: 2,
      arrowdown: 3,
      s: 3,
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.target instanceof HTMLElement && ev.target.closest('select,input'))
        return;
      const k = ev.key.toLowerCase();
      const d = keys[k];
      if (d !== undefined) {
        ev.preventDefault();
        doMove(d);
      } else if (k === 'z' || k === 'u') undo();
      else if (k === 'r') reset();
      else if (k === 'h') showHint();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [doMove, undo, reset, showHint]);

  if (!daily || !game || !puzzle || !current) {
    return (
      <div className="h-full grid place-items-center font-display font-extrabold text-2xl text-mute">
        <span className="flex items-center gap-3 animate-pulse">
          <img src="frogs/hop-se.png" alt="" className="w-16" />
          Loading the pond…
        </span>
      </div>
    );
  }

  const n = game.moves.length;
  const perfect = n <= puzzle.par;
  let winNote = perfect
    ? 'You matched the fewest possible moves.'
    : `Nicely done. It can be solved in ${puzzle.par}, so undo if you want the par star.`;
  if (game.hints) winNote += ` ${plural(game.hints, 'hint')} used.`;
  const facing = frogFacing(game);
  const ring =
    typeof hint === 'number' && !won ? move(puzzle, current, hint) : null;
  const hintLabel =
    hint === 'dead' ? (
      'Dead end: undo'
    ) : hint !== null ? (
      <>
        Try
        <span className="text-2xl leading-none">{DIR_GLYPHS[hint]}</span>
      </>
    ) : (
      <>
        <HintIcon />
        <ButtonLabel name="hint" alt="Hint" />
      </>
    );
  const stats = daily.stats?.[difficulty] ?? null;
  const following = nextDifficulty(difficulty);

  return (
    <main className="fade-in mx-auto flex h-full max-w-[1180px] flex-col overflow-hidden px-4 pt-3 pb-4 font-sans">
      <header className="mb-1 flex shrink-0 items-start gap-2.5 sm:gap-3">
        {/* data-action lets the playtest copy, which has no expanded view, handle this too. */}
        <button
          className="tile-btn tile-btn-round shrink-0"
          data-action="title"
          aria-label="Back to levels"
          title="Back to levels"
          onClick={(e) => exitExpandedMode(e.nativeEvent)}
        >
          <BackIcon />
        </button>
        <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-1.5">
          <h1 className="m-0 text-[1.9rem] leading-none sm:text-5xl">
            <img
              src="labels/title.png"
              alt="Leap Frog"
              draggable={false}
              className="wordmark-art h-auto w-[13.9rem] max-w-full"
            />
          </h1>
          <div className="flex items-center gap-3 pt-1">
            <span className="chip">
              #{daily.dayNumber}
              <span className="hidden min-[400px]:inline">
                · {daily.dayName}
              </span>
            </span>
            <span className={`chip chip-boxed ${DIFFICULTY_CHIP[difficulty]}`}>
              {DIFFICULTY_LABELS[difficulty]}
            </span>
            <button
              className="-mx-1.5 grid size-7 shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-mute drop-shadow-[0_1px_2px_rgba(2,20,22,.75)] transition-colors hover:text-cream [&_svg]:size-4"
              aria-label={muted ? 'Turn sound on' : 'Turn sound off'}
              aria-pressed={!muted}
              title={muted ? 'Sound off' : 'Sound on'}
              onClick={() => {
                setMuted(!muted);
                setMutedState(!muted);
                if (muted) sounds.click();
              }}
            >
              <SoundIcon on={!muted} />
            </button>
          </div>
        </div>
        <div
          className="flex shrink-0 overflow-hidden rounded-2xl bg-[rgba(4,28,30,.45)] font-display tabular-nums shadow-[inset_0_0_0_1px_rgba(180,230,215,.14)]"
          aria-live="polite"
        >
          <div className="grid min-w-12 place-items-center px-2 py-1.5 sm:min-w-16 sm:px-3">
            <span className="text-[0.65rem] font-bold uppercase tracking-widest text-mute sm:text-[0.7rem]">
              Moves
            </span>
            <b
              className={`text-2xl leading-none sm:text-3xl ${n > puzzle.par ? 'text-hard' : 'text-cream'}`}
            >
              {n}
            </b>
          </div>
          <div className="w-px bg-[rgba(180,230,215,.14)]" />
          <div className="grid min-w-12 place-items-center px-2 py-1.5 sm:min-w-16 sm:px-3">
            <span className="text-[0.65rem] font-bold uppercase tracking-widest text-mute sm:text-[0.7rem]">
              Par
            </span>
            <b className="text-2xl leading-none text-medium sm:text-3xl">
              {puzzle.par}
            </b>
          </div>
        </div>
      </header>

      <Board
        puzzle={puzzle}
        state={current}
        animation={animation}
        bump={bump}
        won={won}
        ring={ring}
        facing={facing}
        onSwipe={doMove}
      />

      <div className="grid shrink-0 grid-cols-3 gap-2 pt-2 pb-2 sm:gap-3">
        <button
          className={`tile-btn text-[clamp(1.15rem,4.4vw,1.5rem)] ${hint === null ? 'tile-btn-grass' : 'tile-btn-gold'}`}
          onClick={() => {
            sounds.click();
            showHint();
          }}
          disabled={won}
        >
          {hintLabel}
        </button>
        <button
          className="tile-btn tile-btn-blue text-[clamp(1.15rem,4.4vw,1.5rem)]"
          onClick={() => {
            sounds.click();
            undo();
          }}
          disabled={game.history.length < 2}
        >
          <UndoIcon />
          <ButtonLabel name="undo" alt="Undo" />
        </button>
        <button
          className="tile-btn tile-btn-coral text-[clamp(1.15rem,4.4vw,1.5rem)]"
          onClick={() => {
            sounds.click();
            reset();
          }}
          disabled={game.history.length < 2}
        >
          <RestartIcon />
          <ButtonLabel name="restart" alt="Restart" />
        </button>
      </div>
      {won && winOpen && (
        // Covers the whole screen, so the card has room on a phone; scrolls if it still doesn't fit.
        <div className="fixed inset-0 z-50 flex overflow-y-auto bg-[rgba(4,26,28,.6)] px-4 pt-14 pb-6 backdrop-blur-[2px]">
          <div className="card pop-in m-auto grid w-full max-w-[340px] gap-2.5 px-5 pt-4 pb-5 text-center">
            <div className="-mt-14 flex justify-center">
              <img
                src={`frogs/${perfect ? 'leap' : 'hop'}-jump-se.png`}
                alt=""
                className="w-24 drop-shadow-[0_6px_6px_rgba(0,0,0,.25)] sm:w-28"
              />
            </div>
            {/* Hand-lettered, in the grass green, raised and shaded like the Leap Frog title. */}
            <h2 className="m-0 text-[2rem] leading-none sm:text-4xl">
              <img
                src={`labels/${perfect ? 'perfect' : 'solved'}.png`}
                alt={perfect ? 'Perfect!' : 'Solved!'}
                draggable={false}
                className="heading-art mx-auto h-[1.35em] w-auto"
              />
            </h2>
            <div className="flex justify-center gap-1">
              {[1, 2, 3].map((i) => (
                <span
                  key={i}
                  className="star-pop"
                  style={{ animationDelay: `${200 + i * 140}ms` }}
                >
                  <StarIcon
                    filled={i <= starsFor(n, puzzle.par)}
                    className="size-10"
                  />
                </span>
              ))}
            </div>
            <p className="m-0 font-display text-lg font-bold">
              {plural(n, 'move')} · par {puzzle.par}
            </p>
            <p className="m-0 text-sm leading-snug font-semibold text-bark/75">
              {winNote}
            </p>
            {stats && (
              <p className="m-0 text-[0.7rem] font-bold uppercase tracking-wide text-bark/55">
                {plural(stats.solvers, 'player')} stacked it today ·{' '}
                {stats.perfect} hit par
              </p>
            )}
            {/* Plain words on the card, not pills. */}
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 font-display text-sm font-bold text-bark/70">
              {daily.streak > 0 && (
                <span className="inline-flex items-center gap-1 text-bark">
                  <FlameIcon className="-my-1 size-5" /> {daily.streak}-day
                  streak
                </span>
              )}
              <Countdown className="inline-flex items-center gap-1" />
            </div>
            <div className="mt-2 grid gap-3">
              {following ? (
                // The next level's own button: its colour and its lettering, as on the title page.
                <button
                  className={`tile-btn ${NEXT_STYLE[following]} relative min-h-[3.4rem] text-[1.5rem]`}
                  onClick={() => open(following)}
                  aria-label={`Play ${DIFFICULTY_LABELS[following]}`}
                >
                  <img
                    src={`labels/${following}.png`}
                    alt=""
                    draggable={false}
                    className="h-[1.4em] w-auto translate-y-[5%] drop-shadow-[0_2px_0_rgba(0,0,0,0.18)]"
                  />
                  <NextArrow />
                </button>
              ) : (
                <button
                  className="tile-btn tile-btn-grass min-h-[3.4rem] text-[1.5rem]"
                  data-action="title"
                  onClick={(e) => exitExpandedMode(e.nativeEvent)}
                >
                  <ButtonLabel name="levels" alt="Back to levels" />
                </button>
              )}
              <div className="flex gap-3">
                <button
                  className="tile-btn tile-btn-blue flex-1 text-[1.35rem]"
                  onClick={() => void copyResult()}
                >
                  <ButtonLabel name="share" alt="Share" low />
                </button>
                <button
                  className="tile-btn tile-btn-pond flex-1 text-[1.35rem]"
                  onClick={() => setWinOpen(false)}
                >
                  <ButtonLabel name="close" alt="Close" low />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
