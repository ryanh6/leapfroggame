import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  PAD,
  WATER,
  padTiles,
  type Dir,
  type GameState,
  type Puzzle,
} from '../../shared/leapfrog';
import { sounds } from '../sound';
import { drawBoard, measure, spritesLoaded, type Effect } from './draw';

type BoardProps = {
  puzzle: Puzzle;
  state: GameState;
  /** Set when `state` came from a move, so the frogs animate from here. Changes with every move. */
  animation: { id: number; from: GameState } | null;
  /** Set when a move went nowhere, so the frogs lean that way. Changes with every try. */
  bump: { id: number; dir: Dir } | null;
  /** True once the frogs are stacked. */
  won: boolean;
  ring: GameState | null;
  /** Which way each frog faces. */
  facing: readonly Dir[];
  onSwipe: (d: Dir) => void;
  children?: ReactNode;
};

/** Seconds a move takes. */
const MOVE_TIME = 0.32;

const clock = () => performance.now() / 1000;
const reduceMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

type Live = {
  move: { id: number; from: GameState; start: number; landed: boolean } | null;
  bump: { dir: Dir; start: number } | null;
  introStart: number | null;
  landedAt: number[];
  winAt: number | null;
  idleSince: number;
  effects: Effect[];
};

export const Board = ({
  puzzle,
  state,
  animation,
  bump,
  won,
  ring,
  facing,
  onSwipe,
  children,
}: BoardProps) => {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const { width, height } = size;
  const swipeStart = useRef<[number, number] | null>(null);
  const geometry = measure(puzzle, width, height);
  // Wait for the art before the tiles drop in.
  const [spritesReady, setSpritesReady] = useState(false);
  useEffect(() => {
    let live = true;
    void spritesLoaded.then(() => live && setSpritesReady(true));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const read = () =>
      setSize({ width: box.clientWidth, height: box.clientHeight });
    const observer = new ResizeObserver(read);
    observer.observe(box);
    read();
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

  // What's happening on the board over time. The drawing loop reads it every frame.
  const live = useRef<Live>({
    move: null,
    bump: null,
    introStart: null,
    landedAt: [],
    winAt: null,
    idleSince: 0,
    effects: [],
  });
  const props = useRef({ puzzle, state, animation, won, ring, facing });
  useEffect(() => {
    props.current = { puzzle, state, animation, won, ring, facing };
  });

  // A new puzzle drops in fresh.
  useEffect(() => {
    const l = live.current;
    l.introStart = null;
    l.move = null;
    l.bump = null;
    l.winAt = null;
    l.landedAt = [];
    l.effects = [];
  }, [puzzle]);

  // A move starts: the frogs that go spring up.
  useEffect(() => {
    if (!animation) return;
    const now = clock();
    live.current.move = {
      id: animation.id,
      from: animation.from,
      start: now,
      landed: false,
    };
    live.current.idleSince = now;
    animation.from.frogs.forEach((pos, k) => {
      if (k < puzzle.frogCount && pos !== state.frogs[k]) sounds.hop(k);
    });
    // Runs once per move.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [animation?.id]);

  // A blocked move: lean and bonk.
  useEffect(() => {
    if (!bump) return;
    const now = clock();
    live.current.bump = { dir: bump.dir, start: now };
    live.current.idleSince = now;
    sounds.bonk();
    // Runs once per try.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bump?.id]);

  // Undo or restart after a win puts the celebration away.
  useEffect(() => {
    if (!won) live.current.winAt = null;
    live.current.idleSince = clock();
  }, [won, state]);

  // The drawing loop.
  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx || !width || !spritesReady) return;
    const motion = !reduceMotion();
    const g = measure(puzzle, width, height);
    let frame = 0;
    const tick = () => {
      const now = clock();
      const l = live.current;
      const p = props.current;
      if (l.introStart === null) l.introStart = now;
      const m = l.move && p.animation?.id === l.move.id ? l.move : null;
      const progress =
        m && motion ? Math.min(1, (now - m.start) / MOVE_TIME) : 1;
      if (m && !m.landed && progress >= 1) {
        m.landed = true;
        land(m.from, p.state, p.won, now);
      }
      l.effects = l.effects.filter((fx) => now - fx.start < 2.5);
      drawBoard(ctx, g, p.puzzle, {
        from: m ? m.from : p.state,
        to: p.state,
        progress,
        ring: progress < 1 ? null : p.ring,
        facing: p.facing,
        time: now,
        motion,
        introStart: l.introStart,
        landedAt: l.landedAt,
        bump: l.bump,
        winAt: l.winAt,
        idleSince: l.idleSince,
        effects: l.effects,
      });
      frame = requestAnimationFrame(tick);
    };

    /** The frogs touch down: a plop on a lily pad, splashes for sinking pads, and the pond celebrating a win. */
    const land = (
      from: GameState,
      to: GameState,
      won: boolean,
      now: number
    ) => {
      const l = live.current;
      const pads = padTiles(puzzle);
      let pad = false;
      for (let k = 0; k < puzzle.frogCount; k++) {
        const b = to.frogs[k] ?? 0;
        if (from.frogs[k] === b) continue;
        l.landedAt[k] = now;
        if (puzzle.tiles[b] === PAD) pad = true;
      }
      let sank = false;
      pads.forEach((tile, bit) => {
        if (!((from.sunk >> bit) & 1) && (to.sunk >> bit) & 1) {
          sank = true;
          l.effects.push({ kind: 'splash', tile, start: now });
        }
      });
      if (sank) sounds.splash();
      else if (pad) sounds.plop();
      if (won && l.winAt === null) {
        l.winAt = now;
        // The pond joins in: every bit of water splashes in a wave spreading out from the stack.
        const stack = to.frogs[0] ?? 0;
        const n = puzzle.n;
        puzzle.tiles.forEach((t, tile) => {
          if (t !== WATER && t !== PAD) return;
          const far = Math.hypot(
            (tile % n) - (stack % n),
            Math.floor(tile / n) - Math.floor(stack / n)
          );
          l.effects.push({
            kind: 'splash',
            tile,
            start: now + 0.15 + far * 0.13,
          });
        });
        sounds.win(puzzle.frogCount);
      }
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [puzzle, width, height, geometry.height, spritesReady]);

  // Centre the tiles in the box. The frogs' headroom above the top tile may reach up past the
  // box (over the header's empty corner); the bottom always stays inside.
  const top = (height - geometry.height) / 2 - geometry.lift;

  return (
    // The box takes whatever space is left on screen and catches the swipes; the canvas inside
    // only draws, so where it reaches above the box it never blocks the header's buttons.
    <div
      ref={boxRef}
      className="relative min-h-0 w-full flex-1 cursor-pointer touch-none rounded-3xl bg-[radial-gradient(60%_50%_at_50%_55%,rgba(150,240,220,.12)_0%,transparent_75%)]"
      role="img"
      aria-label="Pond board. Use the arrow keys or swipe to move the frogs."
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
    >
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute left-0 block w-full"
        style={{ top }}
      />
      {children}
    </div>
  );
};
