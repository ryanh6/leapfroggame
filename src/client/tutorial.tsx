import './index.css';

import { StrictMode, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { exitExpandedMode } from '@devvit/web/client';
import {
  DIR_GLYPHS,
  FROG_NAMES,
  isStacked,
  move,
  solveFrom,
  startState,
  type Dir,
  type GameState,
} from '../shared/leapfrog';
import { frogFacing, sameState, winDelay, type Played } from './game/play';
import { Board } from './game/Board';
import {
  BackIcon,
  ButtonLabel,
  HintIcon,
  RestartIcon,
  UndoIcon,
} from './icons';
import { markTutorialDone } from './progress';
import { sounds } from './sound';
import { LESSONS } from './tutorial/lessons';

type Practice = Played;

const KEYS: Record<string, Dir> = {
  arrowleft: 0,
  a: 0,
  arrowup: 1,
  w: 1,
  arrowright: 2,
  d: 2,
  arrowdown: 3,
  s: 3,
};

const listNames = (names: string[]) =>
  names.length < 2
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/** A word on what the last move did, so the rules sink in while playing. */
const explain = (
  lessonFrogs: number,
  from: GameState,
  to: GameState,
  stuck: boolean
): string | null => {
  if (stuck) return 'No way to stack from here. Tap Undo.';
  if (to.sunk !== from.sunk)
    return 'Splash! That pad sank. Nothing can land there now.';
  const names = FROG_NAMES.slice(0, lessonFrogs);
  const still = names.filter((_, k) => from.frogs[k] === to.frogs[k]);
  const moved = names.filter((_, k) => from.frogs[k] !== to.frogs[k]);
  if (still.length)
    return `${listNames(still)} ${still.length === 1 ? 'was' : 'were'} blocked, so only ${listNames(moved)} moved.`;
  return null;
};

const fresh = (lesson: number): Practice => {
  const puzzle = LESSONS[lesson]?.puzzle;
  return { history: puzzle ? [startState(puzzle)] : [], moves: [] };
};

export const Tutorial = () => {
  const [lesson, setLesson] = useState(0);
  const [practice, setPractice] = useState<Practice>(() => fresh(0));
  const [animation, setAnimation] = useState<{
    id: number;
    from: GameState;
  } | null>(null);
  const [bump, setBump] = useState<{ id: number; dir: Dir } | null>(null);
  const [note, setNote] = useState<{ id: number; text: string } | null>(null);
  const [hint, setHint] = useState<Dir | null>(null);
  const [winOpen, setWinOpen] = useState(false);
  const moveId = useRef(0);
  const winTimer = useRef(0);

  const current = LESSONS[lesson] ?? LESSONS[0];
  const last = lesson === LESSONS.length - 1;
  const state = practice.history[practice.history.length - 1];
  const won = current && state ? isStacked(current.puzzle, state) : false;

  const say = (text: string | null) =>
    setNote((n) => (text ? { id: (n?.id ?? 0) + 1, text } : null));

  const openLesson = (i: number) => {
    window.clearTimeout(winTimer.current);
    setLesson(i);
    setPractice(fresh(i));
    setAnimation(null);
    setWinOpen(false);
    setHint(null);
    setNote(null);
  };

  const doMove = useCallback(
    (dir: Dir) => {
      if (!current || !state || won) return;
      const { puzzle } = current;
      const next = move(puzzle, state, dir);
      if (sameState(state, next)) {
        setBump((b) => ({ id: (b?.id ?? 0) + 1, dir }));
        setNote((n) => ({
          id: (n?.id ?? 0) + 1,
          text: 'Bonk! No frog can go that way.',
        }));
        return;
      }
      setPractice((p) => ({
        history: [...p.history, next],
        moves: [...p.moves, dir],
      }));
      moveId.current++;
      setAnimation({ id: moveId.current, from: state });
      setHint(null);
      if (isStacked(puzzle, next)) {
        setNote(null);
        if (lesson === LESSONS.length - 1) markTutorialDone();
        winTimer.current = window.setTimeout(
          () => setWinOpen(true),
          winDelay()
        );
        return;
      }
      const stuck = solveFrom(puzzle, next) === null;
      setNote((n) => {
        const text = explain(puzzle.frogCount, state, next, stuck);
        return text ? { id: (n?.id ?? 0) + 1, text } : null;
      });
    },
    [current, state, won, lesson]
  );

  const undo = useCallback(() => {
    if (practice.history.length < 2) return;
    window.clearTimeout(winTimer.current);
    setPractice((p) => ({
      history: p.history.slice(0, -1),
      moves: p.moves.slice(0, -1),
    }));
    setAnimation(null);
    setWinOpen(false);
    setHint(null);
    setNote(null);
  }, [practice.history.length]);

  const restart = useCallback(() => {
    window.clearTimeout(winTimer.current);
    setPractice(fresh(lesson));
    setAnimation(null);
    setWinOpen(false);
    setHint(null);
    setNote(null);
  }, [lesson]);

  const showMe = useCallback(() => {
    if (!current || !state || won) return;
    const first = solveFrom(current.puzzle, state)?.[0];
    if (first === undefined) say('No way to stack from here. Tap Undo.');
    else setHint(first);
  }, [current, state, won]);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const k = ev.key.toLowerCase();
      const d = KEYS[k];
      if (d !== undefined) {
        ev.preventDefault();
        doMove(d);
      } else if (k === 'z' || k === 'u') undo();
      else if (k === 'r') restart();
      else if (k === 'h') showMe();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [doMove, undo, restart, showMe]);

  useEffect(() => () => window.clearTimeout(winTimer.current), []);

  if (!current || !state) return null;
  const { puzzle } = current;

  // The first lesson points the way by itself; later ones only when asked.
  const guided =
    hint ??
    (current.guide && !won ? (solveFrom(puzzle, state)?.[0] ?? null) : null);
  const ring = guided !== null && !won ? move(puzzle, state, guided) : null;

  return (
    <main className="fade-in mx-auto flex h-full max-w-[1180px] flex-col overflow-hidden px-4 pt-3 pb-4 font-sans">
      <header className="mb-4 flex shrink-0 items-center gap-2.5 sm:gap-3">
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
        <h1 className="m-0 min-w-0 flex-1 text-[1.9rem] leading-none sm:text-5xl">
          <img
            src="labels/howto.png"
            alt="How to play"
            draggable={false}
            className="wordmark-art h-auto w-[16.5rem] max-w-full"
          />
        </h1>
        <ol
          className="m-0 flex shrink-0 list-none gap-1.5 p-0"
          aria-label="Lessons"
        >
          {LESSONS.map((l, i) => (
            <li
              key={l.title}
              aria-current={i === lesson ? 'step' : undefined}
              title={l.title}
              className={`h-2.5 rounded-full transition-all ${
                i === lesson
                  ? 'w-6 bg-medium'
                  : i < lesson
                    ? 'w-2.5 bg-grass'
                    : 'w-2.5 bg-[rgba(180,230,215,.25)]'
              }`}
            />
          ))}
        </ol>
      </header>

      <section
        key={lesson}
        className="pop-in flex shrink-0 items-center gap-3 rounded-2xl bg-[rgba(4,28,30,.45)] px-3 py-2.5 shadow-[inset_0_0_0_1px_rgba(180,230,215,.14)] sm:px-4"
      >
        <div className="-my-3 hidden shrink-0 -space-x-10 sm:flex">
          {current.frogs.map((f) => (
            <img
              key={f}
              src={`frogs/${f}-se.png`}
              alt=""
              className={`drop-shadow-[0_4px_4px_rgba(0,0,0,.3)] ${current.frogs.length === 1 ? 'w-36' : 'w-28'}`}
            />
          ))}
        </div>
        <div className="min-w-0">
          <h2 className="m-0 font-display text-lg leading-tight font-bold text-cream sm:text-xl">
            <span className="text-mute">{lesson + 1}.</span> {current.title}
          </h2>
          <p className="m-0 mt-0.5 text-sm leading-snug text-cream/85 sm:text-base">
            {current.text}
          </p>
        </div>
      </section>

      <Board
        puzzle={puzzle}
        state={state}
        animation={animation}
        bump={bump}
        won={won}
        ring={ring}
        facing={frogFacing(practice)}
        onSwipe={doMove}
      >
        {note && (
          <p
            key={note.id}
            role="status"
            className="chip chip-boxed pop-in pointer-events-none bg-[rgba(4,28,30,.8)] absolute top-2 left-1/2 m-0 w-max max-w-[92%] -translate-x-1/2 text-center whitespace-normal"
          >
            {note.text}
          </p>
        )}
      </Board>

      <div className="grid shrink-0 grid-cols-3 gap-2 pt-2 pb-2 sm:gap-3">
        <button
          className={`tile-btn text-[clamp(1.15rem,4.4vw,1.5rem)] ${hint === null ? 'tile-btn-grass' : 'tile-btn-gold'}`}
          onClick={() => {
            sounds.click();
            showMe();
          }}
          disabled={won}
        >
          {hint === null ? (
            <>
              <HintIcon />
              <ButtonLabel name="hint" alt="Hint" />
            </>
          ) : (
            <>
              Try
              <span className="text-2xl leading-none">{DIR_GLYPHS[hint]}</span>
            </>
          )}
        </button>
        <button
          className="tile-btn tile-btn-blue text-[clamp(1.15rem,4.4vw,1.5rem)]"
          onClick={() => {
            sounds.click();
            undo();
          }}
          disabled={practice.history.length < 2}
        >
          <UndoIcon />
          <ButtonLabel name="undo" alt="Undo" />
        </button>
        <button
          className="tile-btn tile-btn-coral text-[clamp(1.15rem,4.4vw,1.5rem)]"
          onClick={() => {
            sounds.click();
            restart();
          }}
          disabled={practice.history.length < 2}
        >
          <RestartIcon />
          <ButtonLabel name="restart" alt="Restart" />
        </button>
      </div>

      {won && winOpen && (
        <div className="fixed inset-0 z-50 flex overflow-y-auto bg-[rgba(4,26,28,.6)] px-4 pt-14 pb-6 backdrop-blur-[2px]">
          <div className="card pop-in m-auto grid w-full max-w-[340px] gap-2.5 px-5 pt-4 pb-5 text-center">
            <div className="-mt-14 flex justify-center">
              <img
                src={`frogs/${last ? 'leap' : 'hop'}-jump-se.png`}
                alt=""
                className="w-24 drop-shadow-[0_6px_6px_rgba(0,0,0,.25)] sm:w-28"
              />
            </div>
            {last ? (
              <h2 className="wordmark-light m-0 text-[2rem] sm:text-4xl">
                You're ready!
              </h2>
            ) : (
              // Hand-lettered, shaded like the game's Perfect!/Solved! headings.
              <h2 className="m-0 text-[2rem] leading-none sm:text-4xl">
                <img
                  src="labels/stacked.png"
                  alt="Stacked!"
                  draggable={false}
                  className="heading-art mx-auto h-[1.35em] w-auto"
                />
              </h2>
            )}
            {last ? (
              <div className="grid gap-1.5 text-sm leading-snug font-semibold text-bark/80">
                <p className="m-0">
                  There's a new pond every day: Easy with Hop and Flip, then
                  Medium and Hard with all three frogs.
                </p>
                <p className="m-0">
                  <b>Par</b> is the fewest moves a pond can be stacked in. Match
                  it for three stars. Hint and Undo are there if you get stuck.
                </p>
              </div>
            ) : (
              <p className="m-0 text-sm leading-snug font-semibold text-bark/75">
                Lesson {lesson + 1} of {LESSONS.length} done.
                {practice.moves.length > puzzle.par
                  ? ` It can be done in ${puzzle.par}, but that's fine for practice.`
                  : ''}
              </p>
            )}
            <div className="mt-2 grid gap-3">
              {last ? (
                <button
                  className="tile-btn tile-btn-grass"
                  data-action="title"
                  onClick={(e) => exitExpandedMode(e.nativeEvent)}
                >
                  Play today's ponds
                </button>
              ) : (
                <button
                  className="tile-btn tile-btn-grass"
                  onClick={() => {
                    sounds.click();
                    openLesson(lesson + 1);
                  }}
                >
                  Next: {LESSONS[lesson + 1]?.title}
                </button>
              )}
              <button className="tile-btn" onClick={restart}>
                Try it again
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};

document.body.classList.add('pond');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Tutorial />
  </StrictMode>
);
