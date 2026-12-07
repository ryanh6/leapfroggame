import './index.css';

import { context, requestExpandedMode } from '@devvit/web/client';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { dayInfo, dayNumberOf } from '../shared/leapfrog';

const postDay = context.postData?.day;
const day = dayInfo(typeof postDay === 'number' ? postDay : dayNumberOf(new Date()));

export const Splash = () => {
  return (
    <div className="flex relative flex-col justify-center items-center min-h-screen gap-4 bg-gradient-to-b from-sky-200 to-green-300 dark:from-gray-900 dark:to-green-950">
      <div className="text-8xl animate-bounce select-none" aria-hidden="true">
        🐸
      </div>
      <div className="flex flex-col items-center gap-2">
        <h1 className="text-4xl font-extrabold tracking-tight text-center text-green-800 dark:text-green-300">
          Leap Frog
        </h1>
        <p className="text-base font-semibold text-center text-green-900/80 dark:text-green-100/80">
          Daily #{day.dayNumber} · {day.name} · {day.feel}
        </p>
        <p className="text-base text-center text-green-900/80 dark:text-green-100/80">
          Ready to leap, {context.username ?? 'friend'}?
        </p>
      </div>
      <div className="flex items-center justify-center mt-5">
        <button
          className="flex items-center justify-center bg-green-600 text-white font-semibold w-auto h-11 rounded-full cursor-pointer transition-colors px-6 hover:bg-green-700 shadow-md"
          onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
        >
          Play today's puzzle
        </button>
      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
