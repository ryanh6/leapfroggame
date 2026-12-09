import { useEffect, useState } from 'react';
import { formatCountdown, msToNextPuzzle } from './progress';

/** "Next puzzle in 6h 12m", kept up to date. */
export const Countdown = ({ className = '' }: { className?: string }) => {
  const [left, setLeft] = useState(msToNextPuzzle);
  useEffect(() => {
    const timer = window.setInterval(() => setLeft(msToNextPuzzle()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <span className={className}>
      Next puzzle in <b className="tabular-nums">{formatCountdown(left)}</b>
    </span>
  );
};
