import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Dir, GameState, Puzzle } from '../../shared/leapfrog';
import { drawBoard, measure } from './draw';

type BoardProps = {
  puzzle: Puzzle;
  state: GameState;
  /** Set when `state` came from a move, so the frogs animate from here. Changes with every move. */
  animation: { id: number; from: GameState } | null;
  ring: GameState | null;
  onSwipe: (d: Dir) => void;
  children?: ReactNode;
};

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const Board = ({ puzzle, state, animation, ring, onSwipe, children }: BoardProps) => {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const swipeStart = useRef<[number, number] | null>(null);
  const geometry = measure(puzzle.n, width);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const observer = new ResizeObserver(() => setWidth(box.clientWidth));
    observer.observe(box);
    setWidth(box.clientWidth);
    return () => observer.disconnect();
  }, []);

  // Size the canvas for the screen's pixel density.
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !width) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.style.height = `${geometry.height}px`;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(geometry.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }, [width, geometry.height]);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx || !width) return;
    const g = measure(puzzle.n, width);
    if (!animation) {
      drawBoard(ctx, g, puzzle, { from: state, to: state, progress: 1, ring });
      return;
    }
    const duration = reduceMotion() ? 1 : 240;
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      drawBoard(ctx, g, puzzle, { from: animation.from, to: state, progress, ring: progress < 1 ? null : ring });
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // The animation restarts only when a new move (animation.id) arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [puzzle, state, animation?.id, ring, width, geometry.height]);

  return (
    <div ref={boxRef} className="relative w-full rounded-3xl bg-[radial-gradient(70%_60%_at_50%_55%,#1b6a66_0%,transparent_75%)]">
      <canvas
        ref={canvasRef}
        className="block w-full touch-none cursor-pointer"
        aria-label="Pond board. Use the arrow buttons, arrow keys or swipe to move the frogs."
        onPointerDown={(e) => {
          swipeStart.current = [e.clientX, e.clientY];
        }}
        onPointerUp={(e) => {
          const s = swipeStart.current;
          swipeStart.current = null;
          if (!s) return;
          const dx = e.clientX - s[0];
          const dy = e.clientY - s[1];
          if (Math.hypot(dx, dy) < 24) return;
          onSwipe(dx >= 0 ? (dy < 0 ? 1 : 2) : dy < 0 ? 0 : 3);
        }}
      />
      {children}
    </div>
  );
};
