// Draws the isometric pond board onto a canvas. Ported from the prototype.
import {
  PAD,
  ROCK,
  VOID,
  WATER,
  padTiles,
  type Dir,
  type GameState,
  type Puzzle,
} from '../../shared/leapfrog';

export const FROG_COLORS = [
  { body: '#45c25a', dark: '#2a8a3c', light: '#c3f2bb' },
  { body: '#e2412c', dark: '#8f1d12', light: '#ffb59a' },
  { body: '#2f72e6', dark: '#163f99', light: '#a9d0ff' },
] as const;

// Sprite art for each frog (Hop, Flip, Leap): a sitting and a jumping picture per facing,
// indexed by Dir. Every frame shares one canvas size with the feet at the same spot, so a frog
// can swap pose or facing without shifting. Relative paths work on Reddit and in the playtest.
const DIR_NAMES = ['nw', 'ne', 'se', 'sw'];
const loadFrames = (prefix: string) =>
  DIR_NAMES.map((facing) => {
    const img = new Image();
    img.src = `frogs/${prefix}-${facing}.png`;
    return img;
  });
const FROG_SPRITES = ['hop', 'flip', 'leap'].map((frog) => ({
  sit: loadFrames(frog),
  jump: loadFrames(`${frog}-jump`),
}));

const spriteReady = (
  img: HTMLImageElement | undefined
): img is HTMLImageElement => !!img && img.complete && img.naturalWidth > 0;

/** Sprite pixels per tile width. Every frog frame shares one scale. */
const SPRITE_PX_PER_TILE = 230;
/** Height of the frog's feet inside each frame, in sprite pixels from the top. */
const SPRITE_FEET_PX = 118;

// Two rock pictures; each rock tile picks one.
const ROCK_SPRITES: HTMLImageElement[] = [1, 2].map((n) => {
  const img = new Image();
  img.src = `rocks/rock-${n}.png`;
  return img;
});
// Tile art: each picture is the whole tile (top and sides), as wide as the tile.
const loadTiles = (names: string[]) =>
  names.map((name) => {
    const img = new Image();
    img.src = `tiles/${name}.png`;
    return img;
  });
// Grass tops: plain, banded, banded with a tuft. The edge tile has soil sides and is used
// wherever the board ends in front of a tile; its extra side hides under any front neighbour.
const GRASS_TILES = loadTiles(['grass-1', 'grass-2', 'grass-3']);
const [EDGE_TILE] = loadTiles(['edge-1']);
const WATER_TILES = loadTiles(['water-1', 'water-2']);
/** Top height over width in the tile art. */
const TILE_RATIO = 0.63;
const [PAD_TILE] = loadTiles(['pad-1']);

/** Rock sprite pixels per tile width. */
const ROCK_PX_PER_TILE = 255;

/** Resolves once every sprite has loaded (or failed), so the board can redraw with them. */
export const spritesLoaded: Promise<void> = Promise.all(
  [
    ...FROG_SPRITES.flatMap((f) => [...f.sit, ...f.jump]),
    ...ROCK_SPRITES,
    ...GRASS_TILES,
    EDGE_TILE,
    ...WATER_TILES,
    PAD_TILE,
  ]
    .filter((img) => img !== undefined)
    .map((img) => img.decode().catch(() => undefined))
).then(() => undefined);

/** A steady 0..1 number per tile, so facets and decorations don't change between frames. */
const noise = (i: number, k: number) => {
  const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** Tile-top facet colours: upper-left, upper-right, lower-left, lower-right. */
type Facets = readonly [string, string, string, string];

export type Geometry = {
  width: number;
  height: number;
  /** Tile width and height on screen. */
  tw: number;
  th: number;
  depth: number;
  ox: number;
  oy: number;
  /** How far to raise the board so its tiles, rather than the frogs' headroom above them, sit centred. */
  lift: number;
};

// Room above the top tile for stacked and jumping frogs, and below the bottom tile, in tile widths.
const TOP_ROOM = 0.9;
const BOTTOM_ROOM = 0.3;
const DEPTH = 0.07;
/** How far water and lily pads sit below the grass, in tile widths. */
const SINK = 0.085;
/** Tile top height over width, matching the tile art's viewing angle. */
const TH_RATIO = TILE_RATIO;

/** Tile size and position that fit the board's real tiles (not the missing ones) inside `width` × `maxHeight`. */
export const measure = (
  p: Puzzle,
  width: number,
  maxHeight = Infinity
): Geometry => {
  const n = p.n;
  // Extent of the drawn tiles in tile widths, measured from the top corner of tile (0, 0).
  let minU = Infinity,
    maxU = -Infinity,
    minV = Infinity,
    maxV = -Infinity;
  for (let i = 0; i < n * n; i++) {
    if (p.tiles[i] === VOID) continue;
    const x = i % n;
    const y = Math.floor(i / n);
    minU = Math.min(minU, (x - y - 1) / 2);
    maxU = Math.max(maxU, (x - y + 1) / 2);
    minV = Math.min(minV, ((x + y) * TH_RATIO) / 2);
    maxV = Math.max(maxV, ((x + y) * TH_RATIO) / 2 + TH_RATIO + DEPTH);
  }
  if (minU > maxU) {
    minU = -0.5;
    maxU = 0.5;
    minV = 0;
    maxV = TH_RATIO + DEPTH;
  }
  const across = maxU - minU;
  const tall = maxV - minV + TOP_ROOM + BOTTOM_ROOM;
  // Fit with as much room above the tiles as below: the canvas is raised to centre the tiles,
  // and the rest of the frogs' headroom may reach above the space it was given.
  const fitTall = maxV - minV + 2 * BOTTOM_ROOM;
  const cap = across <= 5 ? 136 : across <= 6 ? 126 : 118;
  const tw = Math.max(
    8,
    Math.min(cap, (width - 24) / across, (maxHeight - 2) / fitTall)
  );
  return {
    width,
    height: Math.ceil(tall * tw),
    tw,
    th: tw * TH_RATIO,
    depth: tw * DEPTH,
    ox: width / 2 - ((minU + maxU) / 2) * tw,
    oy: (TOP_ROOM - minV) * tw,
    lift: ((TOP_ROOM - BOTTOM_ROOM) / 2) * tw,
  };
};

/** A short burst drawn over the board: a splash where a pad sinks, or water splashing on a win. */
export type Effect = {
  kind: 'splash';
  /** The board tile it starts from. */
  tile: number;
  /** Seconds, on the same clock as View.time. */
  start: number;
  /** How far above the tile it starts, in tile widths. */
  lift?: number;
};

export type View = {
  from: GameState;
  to: GameState;
  /** 0..1 through the move animation; 1 when still. */
  progress: number;
  /** Where each frog would land on a previewed or hinted move. */
  ring: GameState | null;
  /** Which way each frog faces: the direction it last travelled. */
  facing: readonly Dir[];
  /** Seconds, for idle movement and effects. */
  time: number;
  /** False when the player asks for reduced motion: no idle movement, intro or effects. */
  motion: boolean;
  /** When the board first appeared, for the tiles dropping in. */
  introStart: number;
  /** When each frog last landed, for its squash. */
  landedAt: readonly number[];
  /** A move where no frog could go: they lean that way and back. */
  bump: { dir: Dir; start: number } | null;
  /** When the stack was made, for the celebration. */
  winAt: number | null;
  /** When the player last did anything, so frogs only fidget while the board is left alone. */
  idleSince: number;
  effects: readonly Effect[];
};

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const easeOutCubic = (x: number) => 1 - (1 - x) ** 3;
const easeOutBounce = (x: number) => {
  const a = 7.5625;
  const b = 2.75;
  if (x < 1 / b) return a * x * x;
  if (x < 2 / b) return a * (x -= 1.5 / b) * x + 0.75;
  if (x < 2.5 / b) return a * (x -= 2.25 / b) * x + 0.9375;
  return a * (x -= 2.625 / b) * x + 0.984375;
};

/** Seconds between each diagonal row of tiles dropping in, and how long each takes. */
const INTRO_STAGGER = 0.045;
const INTRO_TILE = 0.4;

/** Screen position (top corner of the tile) for board coordinates x, y. */
const project = (g: Geometry, x: number, y: number): [number, number] => [
  g.ox + ((x - y) * g.tw) / 2,
  g.oy + ((x + y) * g.th) / 2,
];

/** Grass top colours from the art: [far half, near half], for alternating tiles. */
const GRASS_EVEN = ['#6e9842', '#648c3c'] as const;
const GRASS_ODD = ['#668f3d', '#5c8434'] as const;

export const drawBoard = (
  ctx: CanvasRenderingContext2D,
  g: Geometry,
  p: Puzzle,
  v: View
): void => {
  const { tw, th, depth } = g;
  const n = p.n;
  const pads = padTiles(p);
  const tile = (i: number) => p.tiles[i] ?? 0;

  const poly = (pts: number[], fill: string) => {
    ctx.beginPath();
    ctx.moveTo(pts[0] ?? 0, pts[1] ?? 0);
    for (let i = 2; i < pts.length; i += 2)
      ctx.lineTo(pts[i] ?? 0, pts[i + 1] ?? 0);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };
  const ellipse = (
    x: number,
    y: number,
    rx: number,
    ry: number,
    fill: string
  ) => {
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
  };
  // Water and pads sit a little lower than grass.
  // Water and pads sit in a hole, below the grass; frogs on a pad stand that much lower.
  const sinkDepth = tw * SINK;
  const ground = (i: number) =>
    tile(i) === WATER || tile(i) === PAD ? sinkDepth : 0;

  /**
   * Draws a tile picture with its top corner at (sx, sy), stretched so its top fits the board's
   * angle (`ratio` is the art's own top height over width). A hair oversized so neighbours leave no seam.
   */
  const tileSprite = (
    img: HTMLImageElement | undefined,
    sx: number,
    sy: number,
    ratio: number
  ) => {
    if (!spriteReady(img)) return false;
    const w = tw * 1.016;
    const h = ((w * img.naturalHeight) / img.naturalWidth) * (TH_RATIO / ratio);
    ctx.drawImage(img, sx - w / 2, sy - tw * 0.006, w, h);
    return true;
  };

  /** True when nothing is drawn at (x, y), so a tile behind it shows its side. */
  const open = (x: number, y: number) =>
    x >= n || y >= n || tile(y * n + x) === VOID;

  /** Ripples where a lily pad sank. */
  const ripples = (cx: number, cy: number) => {
    ctx.strokeStyle = 'rgba(210,245,255,.5)';
    ctx.lineWidth = Math.max(1, tw * 0.025);
    ctx.beginPath();
    ctx.ellipse(cx, cy, tw * 0.24, th * 0.24, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx, cy, tw * 0.12, th * 0.12, 0, 0, Math.PI * 2);
    ctx.stroke();
  };

  /**
   * A tile top split into four facets around a slightly shifted centre point, lit from the
   * upper left like the sprites. Colours go upper-left, upper-right, lower-left, lower-right.
   */
  const facetedTop = (i: number, sx: number, sy: number, colors: Facets) => {
    const hw = tw / 2;
    const cx = sx + (noise(i, 1) - 0.5) * tw * 0.14;
    const cy = sy + th / 2 + (noise(i, 2) - 0.5) * th * 0.14;
    const [ul, ur, ll, lr] = colors;
    poly([sx - hw, sy + th / 2, sx, sy, cx, cy], ul);
    poly([sx, sy, sx + hw, sy + th / 2, cx, cy], ur);
    poly([sx - hw, sy + th / 2, cx, cy, sx, sy + th], ll);
    poly([cx, cy, sx + hw, sy + th / 2, sx, sy + th], lr);
  };

  /** The two visible sides of a tile: a band of `lip` colour on top of the `body` colour. */
  const sides = (
    sx: number,
    sy: number,
    d: number,
    lip: number,
    left: [string, string],
    right: [string, string]
  ) => {
    const hw = tw / 2;
    const l = d * lip;
    poly(
      [
        sx - hw,
        sy + th / 2 + l,
        sx,
        sy + th + l,
        sx,
        sy + th + d,
        sx - hw,
        sy + th / 2 + d,
      ],
      left[1]
    );
    poly(
      [
        sx + hw,
        sy + th / 2 + l,
        sx,
        sy + th + l,
        sx,
        sy + th + d,
        sx + hw,
        sy + th / 2 + d,
      ],
      right[1]
    );
    poly(
      [
        sx - hw,
        sy + th / 2,
        sx,
        sy + th,
        sx,
        sy + th + l,
        sx - hw,
        sy + th / 2 + l,
      ],
      left[0]
    );
    poly(
      [
        sx + hw,
        sy + th / 2,
        sx,
        sy + th,
        sx,
        sy + th + l,
        sx + hw,
        sy + th / 2 + l,
      ],
      right[0]
    );
  };

  const WATER_TOP = ['#5cb9e0', '#49a8d6', '#3f9dcd', '#338abd'] as const;

  const lilyPad = (cx: number, cy: number) => {
    // Low-poly pad: a 12-sided disc with a notch, darker underside, lighter far half.
    const rx = tw * 0.3;
    const ry = tw * 0.15;
    const pts: number[] = [cx, cy];
    for (let a = 0.5; a <= Math.PI * 2 - 0.15; a += (Math.PI * 2) / 12)
      pts.push(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry);
    poly(
      pts.map((v, j) => (j % 2 ? v + tw * 0.03 : v)),
      '#2d6a2a'
    );
    poly(pts, '#5fa944');
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx - rx * 1.2, cy - ry * 1.5, rx * 2.4, ry * 1.5);
    ctx.clip();
    poly(pts, '#77c357');
    ctx.restore();
    ctx.strokeStyle = 'rgba(30,80,30,.4)';
    ctx.lineWidth = Math.max(1, tw * 0.015);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx - rx * 0.7, cy - ry * 0.4);
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx - rx * 0.4, cy + ry * 0.7);
    ctx.stroke();
  };

  /** Fallback grass top while the tile art loads. */
  const codedTop = (x: number, y: number, sx: number, sy: number) => {
    // The top: each tile on its own, in the grass art's greens. Lit from above, so the far
    // half is a shade lighter; neighbours alternate a touch darker so every tile reads separately.
    const [lightHalf, darkHalf] = (x + y) % 2 ? GRASS_ODD : GRASS_EVEN;
    const e = tw * 0.006; // a hair oversized so no seams show
    poly(
      [sx, sy - e, sx + tw / 2 + e, sy + th / 2, sx - tw / 2 - e, sy + th / 2],
      lightHalf
    );
    poly(
      [
        sx - tw / 2 - e,
        sy + th / 2,
        sx + tw / 2 + e,
        sy + th / 2,
        sx,
        sy + th + e,
      ],
      darkHalf
    );
    // A thin darker line round each tile
    ctx.strokeStyle = 'rgba(28,60,16,.3)';
    ctx.lineWidth = Math.max(1, tw * 0.012);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + tw / 2, sy + th / 2);
    ctx.lineTo(sx, sy + th);
    ctx.lineTo(sx - tw / 2, sy + th / 2);
    ctx.closePath();
    ctx.stroke();
  };

  /**
   * Open water moves: wavy light lines drift across it (lined up from tile to tile, so the
   * current flows through the whole pond), glints twinkle, and the surface slowly brightens
   * and dims. A lily pad still afloat sends out a ring now and then instead.
   */
  const waterLife = (i: number, sx: number, sy: number, padUp: boolean) => {
    ctx.save();
    if (padUp) {
      const age = (v.time + noise(i, 10) * 3.6) % 3.6;
      if (age < 1.4) {
        const r = 0.3 + age * 0.09;
        ctx.globalAlpha = 0.4 * (1 - age / 1.4);
        ctx.strokeStyle = '#e8fbff';
        ctx.lineWidth = Math.max(1, tw * 0.012);
        ctx.beginPath();
        ctx.ellipse(sx, sy + th / 2, tw * r, th * r, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }
    const t = v.time;
    const hw = tw / 2;
    const cy = sy + th / 2;
    // Keep inside the water's surface, clear of the banks.
    const inset = 0.86;
    ctx.beginPath();
    ctx.moveTo(sx, cy - (th / 2) * inset);
    ctx.lineTo(sx + hw * inset, cy);
    ctx.lineTo(sx, cy + (th / 2) * inset);
    ctx.lineTo(sx - hw * inset, cy);
    ctx.closePath();
    ctx.clip();

    // A slow swell of light over the whole surface.
    ctx.globalAlpha = 0.06 + 0.06 * Math.sin(t * 1.1 + noise(i, 9) * 6.28);
    ctx.fillStyle = '#e8fbff';
    ctx.fill();

    // Wave lines in screen rows shared by every tile, their dashes drifting along.
    const gap = th * 0.3;
    const speed = tw * 0.22;
    ctx.globalAlpha = 0.45;
    ctx.strokeStyle = '#e3f8ff';
    ctx.lineWidth = Math.max(1, tw * 0.02);
    ctx.lineCap = 'round';
    ctx.setLineDash([tw * 0.14, tw * 0.2]);
    for (
      let row = Math.floor((sy - g.oy) / gap);
      row * gap + g.oy < sy + th;
      row++
    ) {
      const y0 = g.oy + row * gap;
      // Each row flows at its own pace, and alternate rows run the other way.
      const dir = row % 2 === 0 ? 1 : -1;
      const pace = 0.75 + noise(row, 3) * 0.5;
      ctx.lineDashOffset = sx - hw - dir * t * speed * pace;
      ctx.beginPath();
      for (let k = 0; k <= 8; k++) {
        const x = sx - hw + (tw * k) / 8;
        const y =
          y0 + Math.sin(x / (tw * 0.18) + t * 1.8 * dir + row) * th * 0.035;
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Two glints per tile, each flashing briefly every few seconds.
    for (let k = 0; k < 2; k++) {
      const flash = Math.sin(
        t * (1.3 + noise(i, 20 + k)) + noise(i, 30 + k) * 6.28
      );
      const a = Math.pow(Math.max(0, flash), 12);
      if (a < 0.02) continue;
      const gx = sx + (noise(i, 40 + k) - 0.5) * tw * 0.5;
      const gy = cy + (noise(i, 50 + k) - 0.5) * th * 0.5;
      const r = tw * 0.05 * (0.6 + 0.4 * a);
      ctx.globalAlpha = 0.85 * a;
      poly(
        [
          gx,
          gy - r * 0.6,
          gx + r * 0.14,
          gy - r * 0.08,
          gx + r,
          gy,
          gx + r * 0.14,
          gy + r * 0.08,
          gx,
          gy + r * 0.6,
          gx - r * 0.14,
          gy + r * 0.08,
          gx - r,
          gy,
          gx - r * 0.14,
          gy - r * 0.08,
        ],
        '#ffffff'
      );
    }
    ctx.restore();
  };

  const drawTile = (x: number, y: number, sunk: number) => {
    const i = y * n + x;
    const t = tile(i);
    if (t === VOID) return;
    const [sx, sy] = project(g, x, y);
    const padUp = t === PAD && ((sunk >> pads.indexOf(i)) & 1) === 0;
    // Where the board ends in front of a tile, its soil side shows.
    const edge = open(x, y + 1) || open(x + 1, y);
    if (t === WATER || t === PAD) {
      // Mostly plain water, sometimes with glints. On an edge, the water sits in a grass bank.
      const water = noise(i, 7) < 0.65 ? WATER_TILES[0] : WATER_TILES[1];
      if (edge) tileSprite(EDGE_TILE, sx, sy, TILE_RATIO);
      // The water sits sunk into the ground: drawn lower, cut to the tile's top, with the
      // hole's two far walls of soil showing above it.
      const hw = tw / 2;
      const wy = sy + sinkDepth;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + hw, sy + th / 2);
      ctx.lineTo(sx, sy + th);
      ctx.lineTo(sx - hw, sy + th / 2);
      ctx.closePath();
      ctx.clip();
      const drawn = tileSprite(padUp ? PAD_TILE : water, sx, wy, TILE_RATIO);
      if (drawn) {
        if (t === PAD && !padUp) ripples(sx, wy + th / 2);
        if (v.motion) waterLife(i, sx, wy, padUp);
      }
      // A soil wall only where the far neighbour is land (or nothing). Between two water
      // tiles the water runs on with no seam: the strip above the lowered surface, and the
      // art's own edge line just below it, are covered with water from the middle of
      // another copy of the art, nudged out past that edge so none of its edges show.
      const wet = (j: number) => tile(j) === WATER || tile(j) === PAD;
      const leftWall = !(x > 0 && wet(i - 1));
      const rightWall = !(y > 0 && wet(i - n));
      const cover = sinkDepth + tw * 0.05;
      const nudge = 0.15;
      if (!leftWall) {
        ctx.save();
        poly(
          [
            sx - hw,
            sy + th / 2,
            sx,
            sy,
            sx,
            sy + cover,
            sx - hw,
            sy + th / 2 + cover,
          ],
          'transparent'
        );
        ctx.clip();
        tileSprite(water, sx - hw * nudge, sy - (th / 2) * nudge, TILE_RATIO);
        ctx.restore();
      }
      if (!rightWall) {
        ctx.save();
        poly(
          [
            sx,
            sy,
            sx + hw,
            sy + th / 2,
            sx + hw,
            sy + th / 2 + cover,
            sx,
            sy + cover,
          ],
          'transparent'
        );
        ctx.clip();
        tileSprite(water, sx + hw * nudge, sy - (th / 2) * nudge, TILE_RATIO);
        ctx.restore();
      }
      ctx.strokeStyle = 'rgba(30,25,10,.35)';
      ctx.lineWidth = Math.max(1, tw * 0.012);
      if (leftWall) {
        poly(
          [sx - hw, sy + th / 2, sx, sy, sx, wy, sx - hw, wy + th / 2],
          '#8e5428'
        );
        // A faint dark line where the water meets the wall, like the art's outlines.
        ctx.beginPath();
        ctx.moveTo(sx - hw, wy + th / 2);
        ctx.lineTo(sx, wy);
        ctx.stroke();
      }
      if (rightWall) {
        poly(
          [sx, sy, sx + hw, sy + th / 2, sx + hw, wy + th / 2, sx, wy],
          '#b06d36'
        );
        ctx.beginPath();
        ctx.moveTo(sx, wy);
        ctx.lineTo(sx + hw, wy + th / 2);
        ctx.stroke();
      }
      ctx.restore();
      if (drawn) return;
      const w = depth * 0.45;
      const cx = sx;
      const cy = sy + w + th / 2;
      sides(
        sx,
        sy + w,
        depth - w,
        0,
        ['#1d6b95', '#1d6b95'],
        ['#185b80', '#185b80']
      );
      facetedTop(i, sx, sy + w, WATER_TOP);
      // Glints on the water
      poly(
        [
          cx - tw * 0.24,
          cy - th * 0.04,
          cx - tw * 0.06,
          cy - th * 0.12,
          cx - tw * 0.1,
          cy - th * 0.04,
        ],
        'rgba(200,240,255,.45)'
      );
      poly(
        [
          cx + tw * 0.04,
          cy + th * 0.16,
          cx + tw * 0.2,
          cy + th * 0.08,
          cx + tw * 0.16,
          cy + th * 0.16,
        ],
        'rgba(200,240,255,.35)'
      );
      if (t === PAD) {
        const bit = pads.indexOf(i);
        if (((sunk >> bit) & 1) === 0) {
          lilyPad(cx, cy);
        } else {
          ripples(cx, cy);
        }
      }
      return;
    }
    // Mostly banded grass, sometimes plain or with a tuft. Rocks sit on banded grass.
    const r = noise(i, 4);
    const grass = edge
      ? EDGE_TILE
      : t === ROCK || r < 0.6
        ? GRASS_TILES[1]
        : r < 0.8
          ? GRASS_TILES[0]
          : GRASS_TILES[2];
    const drawn = tileSprite(grass, sx, sy, TILE_RATIO);
    if (!drawn) {
      if (edge)
        sides(
          sx,
          sy,
          depth,
          0.35,
          ['#61a247', '#8d6b49'],
          ['#4e8b3b', '#6e5136']
        );
      codedTop(x, y, sx, sy);
    }
    const cx = sx;
    const cy = sy + th / 2;
    if (t === ROCK) {
      const sprite =
        ROCK_SPRITES[Math.floor(noise(i, 3) * ROCK_SPRITES.length)];
      ellipse(
        cx + tw * 0.02,
        cy + tw * 0.05,
        tw * 0.33,
        tw * 0.13,
        'rgba(0,0,0,.25)'
      );
      if (spriteReady(sprite)) {
        const w = (sprite.naturalWidth * tw) / ROCK_PX_PER_TILE;
        const h = (sprite.naturalHeight * tw) / ROCK_PX_PER_TILE;
        ctx.drawImage(sprite, cx - w / 2, cy - h + tw * 0.12, w, h);
      } else {
        ellipse(cx, cy - tw * 0.08, tw * 0.3, tw * 0.24, '#6a726f');
        ellipse(
          cx - tw * 0.04,
          cy - tw * 0.13,
          tw * 0.24,
          tw * 0.17,
          '#959d99'
        );
      }
    } else if (!drawn && noise(i, 4) < 0.22) {
      // A grass tuft here and there, in the art's style
      const gx = cx + (noise(i, 5) - 0.5) * tw * 0.4;
      const gy = cy + (noise(i, 6) - 0.5) * th * 0.4;
      const s = tw * 0.045;
      poly(
        [
          gx - s,
          gy,
          gx - s * 0.55,
          gy - s * 1.2,
          gx - s * 0.1,
          gy - s * 0.3,
          gx + s * 0.25,
          gy - s * 1.7,
          gx + s * 0.6,
          gy - s * 0.25,
          gx + s,
          gy - s * 0.9,
          gx + s * 1.1,
          gy,
        ],
        '#2c5214'
      );
    }
  };

  const drawFrog = (
    k: number,
    cx: number,
    y: number,
    airborne: boolean,
    stretchX = 1,
    stretchY = 1
  ) => {
    const frames = FROG_SPRITES[k];
    const facing = v.facing[k] ?? 2;
    const sprite =
      airborne && spriteReady(frames?.jump[facing])
        ? frames?.jump[facing]
        : frames?.sit[facing];
    if (spriteReady(sprite)) {
      // Feet just in front of the frog's spot. Leap is a touch bigger.
      // Squash and stretch keep the feet in place.
      const scale = (tw / SPRITE_PX_PER_TILE) * (k === 2 ? 1.08 : 1);
      const w = sprite.naturalWidth * scale * stretchX;
      const h = sprite.naturalHeight * scale * stretchY;
      ctx.drawImage(
        sprite,
        cx - w / 2,
        y + tw * 0.11 - SPRITE_FEET_PX * scale * stretchY,
        w,
        h
      );
      return;
    }
    const F = FROG_COLORS[k] ?? FROG_COLORS[0];
    const r = tw * 0.17 * (k === 2 ? 1.1 : 1);
    ellipse(cx - r * 0.95, y - r * 0.1, r * 0.5, r * 0.3, F.dark);
    ellipse(cx + r * 0.95, y - r * 0.1, r * 0.5, r * 0.3, F.dark);
    ellipse(cx, y - r * 0.55, r, r * 0.78, F.body);
    ellipse(cx, y - r * 0.3, r * 0.58, r * 0.36, F.light);
    if (k === 2) {
      // Leap wears a crown
      poly(
        [
          cx - r * 0.32,
          y - r * 1.42,
          cx - r * 0.2,
          y - r * 1.78,
          cx,
          y - r * 1.52,
          cx + r * 0.2,
          y - r * 1.78,
          cx + r * 0.32,
          y - r * 1.42,
        ],
        '#ffe08a'
      );
    }
    for (const s of [-1, 1]) {
      ellipse(cx + s * r * 0.5, y - r * 1.2, r * 0.34, r * 0.34, F.body);
      ellipse(cx + s * r * 0.5, y - r * 1.22, r * 0.22, r * 0.22, '#fff');
      ellipse(cx + s * r * 0.53, y - r * 1.2, r * 0.11, r * 0.13, '#14302c');
    }
    if (k === 1) {
      // Flip has blush
      ellipse(cx - r * 0.58, y - r * 0.72, r * 0.13, r * 0.09, '#ffb3d4');
      ellipse(cx + r * 0.58, y - r * 0.72, r * 0.13, r * 0.09, '#ffb3d4');
    }
    ctx.strokeStyle = F.dark;
    ctx.lineWidth = Math.max(1, r * 0.09);
    ctx.beginPath();
    ctx.arc(cx, y - r * 0.78, r * 0.32, 0.22 * Math.PI, 0.78 * Math.PI);
    ctx.stroke();
  };

  /** Splashes, each worked out from its age so nothing needs storing. */
  function drawEffects() {
    for (const fx of v.effects) {
      const age = v.time - fx.start;
      if (age < 0) continue;
      const [sx, sy] = project(g, fx.tile % n, Math.floor(fx.tile / n));
      const cx = sx;
      const cy = sy + th / 2 + ground(fx.tile) - (fx.lift ?? 0) * tw;
      const seed = Math.floor(fx.start * 997) % 1000;
      ctx.save();
      if (fx.kind === 'splash') {
        const life = 0.75;
        if (age < life) {
          const t = age / life;
          ctx.globalAlpha = 0.7 * (1 - t);
          ctx.strokeStyle = '#e8fbff';
          ctx.lineWidth = Math.max(1, tw * 0.018);
          const r = 0.12 + 0.36 * easeOutCubic(t);
          ctx.beginPath();
          ctx.ellipse(cx, cy, tw * r, th * r, 0, 0, Math.PI * 2);
          ctx.stroke();
          for (let j = 0; j < 10; j++) {
            const a = (j / 10) * Math.PI * 2 + noise(j, seed) * 0.5;
            const speed = tw * (0.35 + noise(j, seed + 1) * 0.3);
            const up = tw * (0.9 + noise(j, seed + 2) * 0.5);
            const px = cx + Math.cos(a) * speed * age;
            const py =
              cy +
              Math.sin(a) * speed * age * 0.45 -
              up * age +
              tw * 2.6 * age * age;
            ctx.globalAlpha = 0.9 * (1 - t);
            ellipse(
              px,
              py,
              tw * 0.022,
              tw * 0.03,
              j % 3 ? '#cdeffa' : '#ffffff'
            );
          }
        }
      }
      ctx.restore();
    }
  }

  // How high each frog sits in a stack (0 = on the ground).
  const stackLevels = (frogs: readonly number[]) =>
    frogs.map((pos, k) => {
      let level = 0;
      for (let j = 0; j < k && j < p.frogCount; j++)
        if (frogs[j] === pos) level++;
      return level;
    });

  ctx.clearRect(0, 0, g.width, g.height);
  const t = v.progress;
  const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
  const moving = t < 1;
  const sunk = moving ? v.from.sunk : v.to.sunk;
  const sf = stackLevels(v.from.frogs);
  const st = stackLevels(v.to.frogs);
  const frogs = [0, 1, 2].slice(0, p.frogCount).map((k) => {
    const a = v.from.frogs[k] ?? 0;
    const b = v.to.frogs[k] ?? 0;
    const ax = a % n;
    const ay = Math.floor(a / n);
    const bx = b % n;
    const by = Math.floor(b / n);
    const moved = a !== b;
    const gx = ax + (bx - ax) * e;
    const gy = ay + (by - ay) * e;
    return {
      k,
      gx,
      gy,
      diagonal: Math.round(gx + gy),
      ground: ground(a) + (ground(b) - ground(a)) * e,
      hop: moved ? Math.sin(Math.PI * t) * tw * (k === 2 ? 0.6 : 0.32) : 0,
      // In the jumping pose for most of the move, sitting again for take-off and landing.
      airborne: moved && t > 0.1 && t < 0.9,
      shake:
        !moved && moving ? Math.sin(t * Math.PI * 6) * tw * 0.05 * (1 - t) : 0,
      stack: (sf[k] ?? 0) + ((st[k] ?? 0) - (sf[k] ?? 0)) * e,
    };
  });

  const { time, motion } = v;
  const lastRow = 2 * (n - 1);
  /** 0..1 through a tile row's drop-in. */
  const tileIntro = (row: number) =>
    motion
      ? clamp01((time - v.introStart - row * INTRO_STAGGER) / INTRO_TILE)
      : 1;
  /** 0..1 through a frog's drop-in, after the tiles. */
  const frogIntro = (k: number) =>
    motion
      ? clamp01(
          (time - v.introStart - lastRow * INTRO_STAGGER - 0.25 - k * 0.1) / 0.5
        )
      : 1;
  // Which way the frogs lean when a move is blocked, as a unit vector on screen.
  const bumpVector = (() => {
    if (!v.bump) return [0, 0];
    const dx = [-1, 0, 1, 0][v.bump.dir] ?? 0;
    const dy = [0, -1, 0, 1][v.bump.dir] ?? 0;
    const ux = ((dx - dy) / 2) * tw;
    const uy = ((dx + dy) / 2) * th;
    const len = Math.hypot(ux, uy) || 1;
    return [ux / len, uy / len];
  })();
  const shared = (pos: number, k: number) =>
    v.to.frogs.some((f, j) => j !== k && j < p.frogCount && f === pos);

  /** Extra height, lean and squash for one frog this frame. */
  const life = (o: (typeof frogs)[number]) => {
    let lift = 0;
    let dx = 0;
    let dy = 0;
    let sx = 1;
    let sy = 1;
    if (!motion) return { lift, dx, dy, sx, sy };
    const breath = Math.sin(time * 2.3 + o.k * 1.7);
    sy += 0.018 * breath;
    sx -= 0.008 * breath;
    if (o.airborne) {
      sy *= 1.07;
      sx *= 0.94;
    }
    const landed = time - (v.landedAt[o.k] ?? -Infinity);
    if (landed >= 0 && landed < 0.22) {
      const q = Math.sin((landed / 0.22) * Math.PI) * 0.17;
      sy *= 1 - q;
      sx *= 1 + q * 0.7;
    }
    if (v.winAt !== null) {
      // A few big happy bounces as one stack, then a small one every couple of seconds.
      const a = time - v.winAt;
      if (a >= 0) {
        lift +=
          Math.abs(Math.sin(a * Math.PI * 2.4)) *
          tw *
          0.16 *
          Math.max(0, 1 - a / 1.5);
        const ph = (a - 1.5) % 2.2;
        if (a > 1.5 && ph < 0.3)
          lift += Math.sin((ph / 0.3) * Math.PI) * tw * 0.05;
      }
    } else if (
      !moving &&
      time - v.idleSince > 2.5 &&
      !shared(v.to.frogs[o.k] ?? -1, o.k)
    ) {
      // Left alone, each frog gives a little hop now and then.
      const ph = (time + o.k * 1.9) % 5.3;
      if (ph < 0.34) lift += Math.sin((ph / 0.34) * Math.PI) * tw * 0.06;
    }
    if (v.bump) {
      const a = time - v.bump.start;
      if (a >= 0 && a < 0.26) {
        const f = Math.sin((a / 0.26) * Math.PI) * tw * 0.1;
        dx = (bumpVector[0] ?? 0) * f;
        dy = (bumpVector[1] ?? 0) * f;
      }
    }
    return { lift, dx, dy, sx, sy };
  };

  // Paint back to front, one diagonal row at a time, so frogs overlap tiles correctly.
  for (let s = 0; s <= lastRow; s++) {
    const drop = tileIntro(s);
    if (drop > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, drop * 2.5);
      ctx.translate(0, -(1 - easeOutCubic(drop)) * tw * 0.7);
      for (let x = 0; x < n; x++) {
        const y = s - x;
        if (y >= 0 && y < n) drawTile(x, y, sunk);
      }
      ctx.restore();
    }
    frogs
      .filter((o) => o.diagonal === s)
      .sort((a, b) => a.stack - b.stack)
      .forEach((o) => {
        const arrive = frogIntro(o.k);
        if (arrive <= 0) return;
        const fall = (1 - easeOutBounce(arrive)) * tw * 1.6;
        const l = life(o);
        const [sx, sy] = project(g, o.gx, o.gy);
        const cx = sx + o.shake + l.dx;
        const cy = sy + th / 2 + o.ground + l.dy;
        const up = o.hop + l.lift + fall;
        ctx.save();
        ctx.globalAlpha = Math.min(1, arrive * 4);
        if (o.stack < 0.5) {
          const shrink = Math.max(0.3, 1 - (up / tw) * 0.5);
          ellipse(
            cx,
            cy + tw * 0.04,
            tw * 0.27 * shrink,
            tw * 0.1 * shrink,
            'rgba(0,0,0,.28)'
          );
        }
        drawFrog(
          o.k,
          cx,
          cy - up - o.stack * tw * 0.34,
          o.airborne,
          l.sx,
          l.sy
        );
        ctx.restore();
      });
  }

  if (motion) drawEffects();

  if (v.ring && !moving) {
    const ring = v.ring;
    ring.frogs.slice(0, p.frogCount).forEach((c, k) => {
      const [sx, sy] = project(g, c % n, Math.floor(c / n));
      const size = 0.36 - k * 0.08;
      ctx.lineWidth = 3;
      ctx.strokeStyle = FROG_COLORS[k]?.body ?? '#fff';
      // Dashed ring = this frog is blocked and stays put
      ctx.setLineDash(c === v.to.frogs[k] ? [4, 4] : []);
      ctx.beginPath();
      ctx.ellipse(
        sx,
        sy + th / 2 + ground(c),
        tw * size,
        th * size,
        0,
        0,
        Math.PI * 2
      );
      ctx.stroke();
    });
    ctx.setLineDash([]);
  }
};
