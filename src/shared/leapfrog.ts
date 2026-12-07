// Leap Frog puzzle rules, solver and level generator.
// Shared by the client (play, hints, practice levels) and the server (daily puzzles, checking results).

// Tile types
export const GRASS = 0;
export const ROCK = 1;
export const WATER = 2;
export const PAD = 3;

// 0 = up-left, 1 = up-right, 2 = down-right, 3 = down-left (on the isometric board)
export type Dir = 0 | 1 | 2 | 3;
export const DIRECTIONS: readonly Dir[] = [0, 1, 2, 3];
export const DIR_GLYPHS = ['↖', '↗', '↘', '↙'] as const;
const DX = [-1, 0, 1, 0];
const DY = [0, -1, 0, 1];

export const FROG_NAMES = ['Hop', 'Flip', 'Leap'] as const;

export type Puzzle = {
  /** Board is n×n tiles. */
  n: number;
  /** 3 = Hop, Flip and Leap. 2 = Hop and Flip only. */
  frogCount: 2 | 3;
  /** n*n tile types, row by row. */
  tiles: number[];
  /** Starting tiles of Hop, Flip and Leap. With 2 frogs, Leap's value is ignored. */
  frogs: [number, number, number];
  /** Fewest moves that solve it. */
  par: number;
  /** One shortest solution. */
  solution: Dir[];
};

export type GameState = {
  frogs: [number, number, number];
  /** Bit i is set once the i-th lily pad (in tile order) has sunk. */
  sunk: number;
};

type Board = {
  n: number;
  nn: number;
  k: 2 | 3;
  tiles: Uint8Array;
  pads: number[];
  padBit: Int8Array;
};

const at = (arr: ArrayLike<number>, i: number): number => arr[i] ?? 0;

const boards = new WeakMap<Puzzle, Board>();

const makeBoard = (n: number, k: 2 | 3, tiles: ArrayLike<number>): Board => {
  const nn = n * n;
  const t = new Uint8Array(nn);
  const pads: number[] = [];
  const padBit = new Int8Array(nn).fill(-1);
  for (let i = 0; i < nn; i++) {
    t[i] = at(tiles, i);
    if (t[i] === PAD) {
      padBit[i] = pads.length;
      pads.push(i);
    }
  }
  return { n, nn, k, tiles: t, pads, padBit };
};

const boardOf = (p: Puzzle): Board => {
  let b = boards.get(p);
  if (!b) {
    b = makeBoard(p.n, p.frogCount, p.tiles);
    boards.set(p, b);
  }
  return b;
};

/** Lily pads in tile order, matching the bits of GameState.sunk. */
export const padTiles = (p: Puzzle): number[] => boardOf(p).pads;

const neighbour = (b: Board, i: number, dx: number, dy: number): number => {
  const x = (i % b.n) + dx;
  const y = Math.floor(i / b.n) + dy;
  return x >= 0 && x < b.n && y >= 0 && y < b.n ? y * b.n + x : -1;
};

const canLand = (b: Board, sunk: number, i: number): boolean => {
  const t = at(b.tiles, i);
  return t === GRASS || (t === PAD && ((sunk >> at(b.padBit, i)) & 1) === 0);
};

// step() writes its result here so the solver doesn't allocate per move.
const out = new Int32Array(4);

const step = (b: Board, a: number, f: number, c: number, sunk: number, d: number): void => {
  const dx = at(DX, d);
  const dy = at(DY, d);
  let t = neighbour(b, a, dx, dy);
  const ra = t >= 0 && canLand(b, sunk, t) ? t : a;
  t = neighbour(b, f, -dx, -dy);
  const rf = t >= 0 && canLand(b, sunk, t) ? t : f;
  let rc = c;
  if (b.k === 3) {
    t = neighbour(b, c, 2 * dx, 2 * dy);
    if (t >= 0 && at(b.tiles, neighbour(b, c, dx, dy)) !== ROCK && canLand(b, sunk, t)) rc = t;
  }
  let m = sunk;
  for (let k = 0; k < b.pads.length; k++) {
    if ((m >> k) & 1) continue;
    const p = at(b.pads, k);
    const wasOn = a === p || f === p || (b.k === 3 && c === p);
    const isOn = ra === p || rf === p || (b.k === 3 && rc === p);
    if (wasOn && !isOn) m |= 1 << k;
  }
  out[0] = ra;
  out[1] = rf;
  out[2] = rc;
  out[3] = m;
};

const stacked = (b: Board, a: number, f: number, c: number): boolean =>
  a === f && (b.k === 2 || f === c);

export const isStacked = (p: Puzzle, s: GameState): boolean =>
  stacked(boardOf(p), s.frogs[0], s.frogs[1], s.frogs[2]);

export const startState = (p: Puzzle): GameState => ({ frogs: [...p.frogs], sunk: 0 });

export const move = (p: Puzzle, s: GameState, d: Dir): GameState => {
  step(boardOf(p), s.frogs[0], s.frogs[1], s.frogs[2], s.sunk, d);
  return { frogs: [at(out, 0), at(out, 1), at(out, 2)], sunk: at(out, 3) };
};

/** Replays a list of moves from the start and reports whether it ends stacked. */
export const checkSolution = (p: Puzzle, moves: readonly number[]): boolean => {
  let s = startState(p);
  for (const d of moves) {
    if (d !== 0 && d !== 1 && d !== 2 && d !== 3) return false;
    s = move(p, s, d);
  }
  return isStacked(p, s);
};

// Breadth-first search over every frog position and pad state. Buffers are reused between calls.
let seen = new Int32Array(0);
let prevKey = new Int32Array(0);
let prevDir = new Int8Array(0);
let queue = new Int32Array(0);
let stamp = 0;

const toDir = (n: number): Dir => (n === 1 ? 1 : n === 2 ? 2 : n === 3 ? 3 : 0);

const solveBoard = (b: Board, a0: number, f0: number, c0: number, sunk0: number): Dir[] | null => {
  const P = b.pads.length;
  const nn = b.nn;
  const size = (nn * nn * nn) << P;
  const mk = (1 << P) - 1;
  if (seen.length < size) {
    seen = new Int32Array(size);
    prevKey = new Int32Array(size);
    prevDir = new Int8Array(size);
    queue = new Int32Array(size);
    stamp = 0;
  }
  stamp++;
  const k0 = (((a0 * nn + f0) * nn + c0) << P) | sunk0;
  let head = 0;
  let tail = 0;
  seen[k0] = stamp;
  prevKey[k0] = -1;
  queue[tail++] = k0;
  while (head < tail) {
    const k = at(queue, head++);
    const m = k & mk;
    let r = k >> P;
    const c = r % nn;
    r = (r - c) / nn;
    const f = r % nn;
    const a = (r - f) / nn;
    if (stacked(b, a, f, c)) {
      const path: Dir[] = [];
      let x = k;
      while (at(prevKey, x) !== -1) {
        path.push(toDir(at(prevDir, x)));
        x = at(prevKey, x);
      }
      return path.reverse();
    }
    for (let d = 0; d < 4; d++) {
      step(b, a, f, c, m, d);
      const nk = (((at(out, 0) * nn + at(out, 1)) * nn + at(out, 2)) << P) | at(out, 3);
      if (seen[nk] !== stamp) {
        seen[nk] = stamp;
        prevKey[nk] = k;
        prevDir[nk] = d;
        queue[tail++] = nk;
      }
    }
  }
  return null;
};

/** Shortest list of moves that stacks the frogs from this state, or null if it's a dead end. */
export const solveFrom = (p: Puzzle, s: GameState): Dir[] | null =>
  solveBoard(boardOf(p), s.frogs[0], s.frogs[1], s.frogs[2], s.sunk);

// Small seeded random number generator (mulberry32), so every player gets the same puzzle for a seed.
export const seededRandom = (seed: number): (() => number) => {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const spread = (b: Board, a: number, f: number, c: number): number => {
  const ax = a % b.n;
  const ay = Math.floor(a / b.n);
  const fx = f % b.n;
  const fy = Math.floor(f / b.n);
  const cx = c % b.n;
  const cy = Math.floor(c / b.n);
  return (
    Math.abs(ax - fx) + Math.abs(ay - fy) + Math.abs(ax - cx) + Math.abs(ay - cy) + Math.abs(fx - cx) + Math.abs(fy - cy)
  );
};

type Option = { score: number; a: number; f: number; c: number; m: number };

/**
 * Plays like a casual player: no lookahead, usually picks the move that bunches the frogs up most,
 * never repeats a position. Returns the share of runs that solve it (higher = easier).
 */
const casualSolveRate = (b: Board, start: [number, number, number], par: number, random: () => number, runs = 24): number => {
  let solved = 0;
  const limit = Math.max(12, par * 3);
  for (let r = 0; r < runs; r++) {
    let [a, f, c] = start;
    let m = 0;
    const visited = new Set<number>();
    for (let t = 0; t <= limit; t++) {
      if (stacked(b, a, f, c)) {
        solved++;
        break;
      }
      visited.add(((a * b.nn + f) * b.nn + c) * 16 + m);
      const options: Option[] = [];
      for (let d = 0; d < 4; d++) {
        step(b, a, f, c, m, d);
        const o = { score: 0, a: at(out, 0), f: at(out, 1), c: at(out, 2), m: at(out, 3) };
        if (visited.has(((o.a * b.nn + o.f) * b.nn + o.c) * 16 + o.m)) continue;
        o.score = (b.k === 2 ? spread(b, o.a, o.f, o.a) : spread(b, o.a, o.f, o.c)) + random() * 0.5;
        options.push(o);
      }
      if (!options.length) break;
      options.sort((x, y) => x.score - y.score);
      const pick = random() < 0.75 ? options[0] : options[Math.floor(random() * options.length)];
      if (!pick) break;
      ({ a, f, c, m } = pick);
    }
  }
  return solved / runs;
};

const solutionUsesPad = (b: Board, start: [number, number, number], solution: Dir[]): boolean => {
  let [a, f, c] = start;
  let m = 0;
  for (const d of solution) {
    step(b, a, f, c, m, d);
    a = at(out, 0);
    f = at(out, 1);
    c = at(out, 2);
    m = at(out, 3);
    if (b.pads.some((p) => p === a || p === f || (b.k === 3 && p === c))) return true;
  }
  return false;
};

/** [minimum, extra]: the generator picks minimum + a random 0..extra-1. */
type Count = [number, number];

export type LevelConfig = {
  n: number;
  frogCount?: 2 | 3;
  rocks: Count;
  water: Count;
  pads: Count;
  /** Allowed par range [min, max]. */
  par: [number, number];
  /** Allowed casual-bot solve rate [min, max]. Higher = easier. */
  ease: [number, number];
  /** The shortest solution must cross a lily pad. */
  needPad?: boolean;
};

/**
 * Generates a solvable puzzle from a seed. Same seed and config always give the same puzzle.
 * Returns the closest match to the config if no perfect match turns up.
 */
export const makePuzzle = (seed: number, cfg: LevelConfig): Puzzle | null => {
  const random = seededRandom(seed);
  const k = cfg.frogCount ?? 3;
  const nn = cfg.n * cfg.n;
  const count = (v: Count): number => v[0] + Math.floor(random() * v[1]);
  let best: Puzzle | null = null;
  let bestDistance = Infinity;
  for (let attempt = 0; attempt < 900; attempt++) {
    const tiles = new Array<number>(nn).fill(GRASS);
    const cells = Array.from({ length: nn }, (_, i) => i);
    for (let i = nn - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      const tmp = at(cells, i);
      cells[i] = at(cells, j);
      cells[j] = tmp;
    }
    let next = 0;
    const take = (): number => at(cells, next++);
    const rocks = count(cfg.rocks);
    const water = count(cfg.water);
    const pads = count(cfg.pads);
    for (let i = 0; i < rocks; i++) tiles[take()] = ROCK;
    for (let i = 0; i < water; i++) tiles[take()] = WATER;
    for (let i = 0; i < pads; i++) tiles[take()] = PAD;
    const hop = take();
    const flip = take();
    // With two frogs, Leap sits on Hop's start and never moves; it's ignored.
    const frogs: [number, number, number] = [hop, flip, k === 2 ? hop : take()];
    const b = makeBoard(cfg.n, k, tiles);
    const solution = solveBoard(b, frogs[0], frogs[1], frogs[2], 0);
    if (!solution || solution.length < cfg.par[0]) continue;
    const puzzle: Puzzle = { n: cfg.n, frogCount: k, tiles, frogs, par: solution.length, solution };
    let distance = Math.max(0, solution.length - cfg.par[1]);
    if (cfg.needPad && !solutionUsesPad(b, frogs, solution)) distance += 3;
    if (distance === 0) {
      const ease = casualSolveRate(b, frogs, solution.length, random);
      if (ease < cfg.ease[0]) distance = (cfg.ease[0] - ease) * 4;
      else if (ease > cfg.ease[1]) distance = (ease - cfg.ease[1]) * 4;
    }
    if (distance === 0) return puzzle;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = puzzle;
    }
  }
  return best;
};

/** Like makePuzzle, but always returns a puzzle by trying further seeds. */
export const makePuzzleSure = (seed: number, cfg: LevelConfig): Puzzle => {
  for (let s = seed; ; s++) {
    const p = makePuzzle(s, cfg);
    if (p) return p;
  }
};

// Difficulty settings. Ease = share of casual-bot runs that solve it.
export const DAILY_BANDS: Record<string, LevelConfig> = {
  mon: { n: 5, rocks: [1, 3], water: [1, 2], pads: [0, 1], par: [3, 5], ease: [0.6, 1] },
  tue: { n: 5, rocks: [2, 3], water: [1, 2], pads: [0, 1], par: [4, 6], ease: [0.45, 1] },
  wed: { n: 6, rocks: [2, 3], water: [1, 3], pads: [1, 1], par: [4, 7], ease: [0.35, 1] },
  thu: { n: 6, rocks: [3, 3], water: [1, 3], pads: [1, 2], par: [5, 8], ease: [0.25, 1] },
  fri: { n: 6, rocks: [3, 3], water: [2, 3], pads: [1, 2], par: [6, 9], ease: [0.12, 0.7] },
  sat: { n: 7, rocks: [4, 3], water: [2, 3], pads: [1, 2], par: [7, 11], ease: [0.05, 0.5] },
  sun: { n: 7, rocks: [4, 4], water: [2, 4], pads: [1, 3], par: [8, 13], ease: [0, 0.3] },
};

/** Indexed by UTC weekday, Sunday = 0. */
export const DAYS = [
  { name: 'Sunday', band: 'sun', feel: 'hard' },
  { name: 'Monday', band: 'mon', feel: 'gentle' },
  { name: 'Tuesday', band: 'tue', feel: 'easy' },
  { name: 'Wednesday', band: 'wed', feel: 'medium' },
  { name: 'Thursday', band: 'thu', feel: 'medium' },
  { name: 'Friday', band: 'fri', feel: 'tricky' },
  { name: 'Saturday', band: 'sat', feel: 'hard' },
] as const;

export const PRACTICE_BANDS = { easy: 'mon', medium: 'wed', hard: 'sat' } as const;
export type PracticeLevel = keyof typeof PRACTICE_BANDS;

export const LESSONS: { seed: number; title: string; text: string; cfg: LevelConfig }[] = [
  {
    seed: 3,
    title: 'Meet the frogs',
    text: 'Press any arrow and watch. Hop goes the way you press, Flip goes the opposite way, and Leap jumps two tiles. Get all three onto one tile.',
    cfg: { n: 5, rocks: [0, 1], water: [0, 1], pads: [0, 1], par: [2, 2], ease: [0.7, 1] },
  },
  {
    seed: 5,
    title: 'Bump!',
    text: 'A frog that hits a rock or the edge of the pond stays put while the others keep moving. Bumping is how you pull frogs together.',
    cfg: { n: 5, rocks: [1, 2], water: [0, 1], pads: [0, 1], par: [2, 3], ease: [0.6, 1] },
  },
  {
    seed: 7,
    title: 'Water',
    text: 'Hop and Flip can’t swim, so water stops them like a rock. Leap can jump right over it, but can’t land in it.',
    cfg: { n: 5, rocks: [0, 1], water: [2, 2], pads: [0, 1], par: [2, 4], ease: [0.5, 1] },
  },
  {
    seed: 9,
    title: 'Lily pads',
    text: 'Any frog can land on a lily pad. When the last frog hops off, the pad sinks. Cross it at the right moment.',
    cfg: { n: 5, rocks: [0, 2], water: [1, 2], pads: [1, 1], par: [3, 4], ease: [0.4, 1], needPad: true },
  },
];

export const DUO_LEVELS: { label: string; cfg: LevelConfig }[] = [
  { label: 'easy', cfg: { frogCount: 2, n: 5, rocks: [1, 2], water: [0, 2], pads: [0, 1], par: [2, 3], ease: [0.7, 1] } },
  { label: 'easy', cfg: { frogCount: 2, n: 5, rocks: [1, 3], water: [1, 2], pads: [0, 1], par: [3, 4], ease: [0.6, 1] } },
  { label: 'easy', cfg: { frogCount: 2, n: 5, rocks: [2, 2], water: [1, 2], pads: [0, 1], par: [4, 5], ease: [0.5, 1] } },
  { label: 'medium', cfg: { frogCount: 2, n: 6, rocks: [2, 3], water: [1, 3], pads: [0, 1], par: [4, 6], ease: [0.3, 0.6] } },
  { label: 'medium', cfg: { frogCount: 2, n: 6, rocks: [3, 3], water: [1, 3], pads: [1, 1], par: [5, 7], ease: [0.25, 0.55], needPad: true } },
  { label: 'medium', cfg: { frogCount: 2, n: 6, rocks: [3, 3], water: [2, 3], pads: [1, 2], par: [6, 8], ease: [0.15, 0.45] } },
  { label: 'hard', cfg: { frogCount: 2, n: 7, rocks: [4, 3], water: [2, 3], pads: [1, 2], par: [7, 9], ease: [0.08, 0.35] } },
  { label: 'hard', cfg: { frogCount: 2, n: 7, rocks: [4, 4], water: [2, 4], pads: [1, 2], par: [8, 11], ease: [0, 0.25], needPad: true } },
  { label: 'very hard', cfg: { frogCount: 2, n: 7, rocks: [5, 4], water: [2, 4], pads: [1, 3], par: [9, 13], ease: [0, 0.15] } },
  { label: 'very hard', cfg: { frogCount: 2, n: 7, rocks: [5, 4], water: [3, 4], pads: [2, 2], par: [10, 14], ease: [0, 0.1] } },
];

/** Puzzle #1 was 1 December 2026 (UTC). */
const EPOCH = Date.UTC(2026, 11, 1);

export const dayNumberOf = (date: Date): number =>
  Math.round((Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - EPOCH) / 864e5) + 1;

export const dayInfo = (dayNumber: number): { dayNumber: number; name: string; feel: string; band: string } => {
  const weekday = new Date(EPOCH + (dayNumber - 1) * 864e5).getUTCDay();
  const day = DAYS[weekday] ?? DAYS[1];
  return { dayNumber, name: day.name, feel: day.feel, band: day.band };
};

export const dailyPuzzle = (dayNumber: number): Puzzle => {
  const info = dayInfo(dayNumber);
  const cfg = DAILY_BANDS[info.band] ?? DAILY_BANDS.mon;
  if (!cfg) throw new Error('Missing daily band');
  return makePuzzleSure(dayNumber * 7919 + 101, cfg);
};
