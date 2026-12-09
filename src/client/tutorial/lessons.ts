// The tutorial's hand-made practice ponds, one per rule, easiest first.
import {
  GRASS,
  PAD,
  ROCK,
  VOID,
  WATER,
  solveFrom,
  startState,
  type Puzzle,
} from '../../shared/leapfrog';

export type FrogName = 'hop' | 'flip' | 'leap';

export type Lesson = {
  title: string;
  /** The frogs this lesson introduces, shown beside the title. */
  frogs: FrogName[];
  /** What to know before playing. */
  text: string;
  /** Show where the next right move lands without asking (first lesson only). */
  guide?: boolean;
  puzzle: Puzzle;
};

const TILE: Record<string, number> = {
  '.': GRASS,
  R: ROCK,
  W: WATER,
  P: PAD,
  ' ': VOID,
};

type Spot = [x: number, y: number];

/**
 * Builds a pond from rows of tile letters ('.' grass, R rock, W water, P lily pad, space nothing)
 * and works out its par with the solver.
 */
const pond = (rows: string[], hop: Spot, flip: Spot, leap?: Spot): Puzzle => {
  const n = rows.length;
  const tiles = rows.flatMap((row) =>
    Array.from({ length: n }, (_, x) => TILE[row[x] ?? ' '] ?? VOID)
  );
  const at = ([x, y]: Spot) => y * n + x;
  const puzzle: Puzzle = {
    n,
    frogCount: leap ? 3 : 2,
    tiles,
    // With two frogs, Leap's spot is ignored.
    frogs: [at(hop), at(flip), at(leap ?? hop)],
    par: 0,
    solution: [],
  };
  const solution = solveFrom(puzzle, startState(puzzle));
  if (!solution)
    throw new Error(`Tutorial pond "${rows.join('/')}" has no solution`);
  return { ...puzzle, par: solution.length, solution };
};

export const LESSONS: Lesson[] = [
  {
    title: 'Meet Hop and Flip',
    frogs: ['hop', 'flip'],
    text: 'Swipe the pond (or use the arrow keys) to move. Hop (green) goes the way you swipe. Flip (red) always goes the opposite way. Land them on the same tile to stack them!',
    guide: true,
    puzzle: pond(['...', '...', '...'], [0, 1], [2, 1]),
  },
  {
    title: 'Bump into things',
    frogs: ['hop', 'flip'],
    text: "Rocks and the pond's edge stop a frog, but the other one still moves. Use a bump to line them up.",
    puzzle: pond(['....', 'R...', '....', '    '], [1, 1], [2, 1]),
  },
  {
    title: 'Water and lily pads',
    frogs: ['hop', 'flip'],
    text: "Frogs can't land in water. A lily pad will hold one, but it sinks once the frog hops off, so each pad only works once.",
    puzzle: pond(['....', 'WWPW', '....', '    '], [2, 0], [0, 2]),
  },
  {
    title: 'Meet Leap',
    frogs: ['leap'],
    text: 'Leap (blue) jumps two tiles the way you swipe, right over water, but never over a rock. Stack all three frogs to win.',
    puzzle: pond(['....', '....', 'W...', '....'], [1, 2], [3, 0], [0, 3]),
  },
];
