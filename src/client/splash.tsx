import './index.css';

import { context, requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  DIFFICULTIES,
  DIFFICULTY_LABELS,
  dayInfo,
  dayNumberOf,
  type Difficulty,
} from '../shared/leapfrog';
import type { Result } from '../shared/api';
import { Countdown } from './Countdown';
import { CheckIcon, FlameIcon, StarIcon } from './icons';
import {
  fetchProgress,
  localProgress,
  tutorialDone,
  type Progress,
} from './progress';

// context is missing outside Reddit (for example in a local preview), so read it carefully.
const postDay = context?.postData?.day;
const day = dayInfo(
  typeof postDay === 'number' ? postDay : dayNumberOf(new Date())
);

// The three frogs side by side, the outer two turned towards the middle one. Each hops once when hovered.
const FROGS = ['frogs/hop-se.png', 'frogs/leap-se.png', 'frogs/flip-sw.png'];

/** Each difficulty's button colour, matching its chip on the game screen. */
const BUTTON_STYLE: Record<Difficulty, string> = {
  easy: 'tile-btn-grass',
  medium: 'tile-btn-gold',
  hard: 'tile-btn-coral',
};

document.body.classList.add('pond');

/** The mark on a difficulty button once it's done today: a star for par, a tick otherwise. */
const ResultBadge = ({ result }: { result: Result }) =>
  result === 'none' ? null : result === 'perfect' ? (
    <span className="absolute -top-4 -right-3.5" title="Stacked in par today">
      <StarIcon filled className="size-9" />
    </span>
  ) : (
    <span className="absolute -top-4 -right-3.5" title="Stacked today">
      <CheckIcon className="size-9" />
    </span>
  );

export const Splash = () => {
  // New players get a louder nudge towards the tutorial.
  const [newPlayer] = useState(() => !tutorialDone());
  const [progress, setProgress] = useState<Progress>(() =>
    localProgress(day.dayNumber)
  );
  useEffect(() => {
    let live = true;
    void fetchProgress(day.dayNumber).then((p) => live && setProgress(p));
    return () => {
      live = false;
    };
  }, []);
  return (
    // Sized off the screen height so it all fits in the feed's inline view without scrolling.
    <div className="fade-in flex h-full flex-col items-center justify-center gap-[min(1rem,2.4vh)] overflow-hidden px-4 py-[min(1.5rem,3vh)] font-sans">
      <div
        className="flex shrink-0 items-end mb-[max(-1.8rem,-4.4vh)] select-none"
        aria-hidden="true"
      >
        {FROGS.map((src) => (
          <img
            key={src}
            src={src}
            alt=""
            draggable={false}
            className="hop-on-hover -mx-[min(2.1rem,5vh)] w-[min(11rem,27vh)] drop-shadow-[0_10px_8px_rgba(0,0,0,.3)]"
          />
        ))}
      </div>
      <div className="flex shrink-0 flex-col items-center gap-[min(0.75rem,1.8vh)]">
        <h1 className="m-0 text-[min(3rem,8vh)] leading-none">
          <img
            src="labels/title.png"
            alt="Leap Frog"
            draggable={false}
            className="wordmark-art mx-auto h-[1.4em]"
          />
        </h1>
        <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 pt-[min(0.5rem,1vh)]">
          <span className="chip">
            Daily #{day.dayNumber} · {day.name}
          </span>
          {progress.streak > 0 && (
            <span className="chip text-[#ffd79a]">
              <FlameIcon className="-my-1 size-5" /> {progress.streak}-day
              streak
            </span>
          )}
        </div>
        <p className="m-0 text-center font-display font-bold text-mute">
          Ready to leap, {context?.username ?? 'friend'}?
        </p>
      </div>
      <div className="mt-[min(0.5rem,1vh)] grid w-full max-w-md shrink-0 grid-cols-3 gap-3 pb-2">
        {DIFFICULTIES.map((d) => (
          <button
            key={d}
            className={`tile-btn relative min-h-[min(3.5rem,9vh)] text-[clamp(1.15rem,4.4vw,1.5rem)] ${BUTTON_STYLE[d]}`}
            // Each difficulty is its own entry in devvit.json, named after it.
            data-entry={d}
            onClick={(e) => requestExpandedMode(e.nativeEvent, d)}
          >
            {/* Hand-lettered label art. All three share one crop height (room for the tail
                of the "y"), so they match in size; nudged down a touch so the letters, not the
                tail, sit centred. */}
            <img
              src={`labels/${d}.png`}
              alt={DIFFICULTY_LABELS[d]}
              draggable={false}
              className="h-[1.4em] w-auto translate-y-[5%] drop-shadow-[0_2px_0_rgba(0,0,0,0.18)]"
            />
            <ResultBadge result={progress.results[d]} />
          </button>
        ))}
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-center gap-2">
        <button
          className={`tile-btn min-h-[min(2.4rem,7vh)] px-3.5 text-[clamp(1rem,3.6vw,1.15rem)] ${newPlayer ? 'tile-btn-gold' : 'tile-btn-blue'}`}
          data-entry="tutorial"
          onClick={(e) => requestExpandedMode(e.nativeEvent, 'tutorial')}
        >
          {/* Hand-lettered, white like the difficulty labels; gold for new players. */}
          <img
            src="labels/howto.png"
            alt="How to play"
            draggable={false}
            className="h-[1.3em] w-auto translate-y-[4%] drop-shadow-[0_2px_0_rgba(0,0,0,0.18)]"
          />
        </button>
        <Countdown className="chip" />
      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
