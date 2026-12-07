// Draws the isometric pond board onto a canvas. Ported from the prototype.
import { PAD, ROCK, WATER, padTiles, type GameState, type Puzzle } from '../../shared/leapfrog';

export const FROG_COLORS = [
  { body: '#45c25a', dark: '#2a8a3c', light: '#c3f2bb' },
  { body: '#e7609f', dark: '#a83a6f', light: '#ffd3e7' },
  { body: '#f4b93a', dark: '#b9801a', light: '#fff0c4' },
] as const;

export type Geometry = {
  width: number;
  height: number;
  /** Tile width and height on screen. */
  tw: number;
  th: number;
  depth: number;
  ox: number;
  oy: number;
};

export const measure = (n: number, width: number): Geometry => {
  const tw = Math.max(8, Math.min(n <= 5 ? 104 : n === 6 ? 96 : 90, (width - 24) / n));
  const th = tw / 2;
  const depth = tw * 0.17;
  const oy = tw * 0.9;
  return { width, height: Math.ceil(oy + n * th + depth + tw * 0.3), tw, th, depth, ox: width / 2, oy };
};

export type View = {
  from: GameState;
  to: GameState;
  /** 0..1 through the move animation; 1 when still. */
  progress: number;
  /** Where each frog would land on a previewed or hinted move. */
  ring: GameState | null;
};

/** Screen position (top corner of the tile) for board coordinates x, y. */
const project = (g: Geometry, x: number, y: number): [number, number] => [
  g.ox + ((x - y) * g.tw) / 2,
  g.oy + ((x + y) * g.th) / 2,
];

export const drawBoard = (ctx: CanvasRenderingContext2D, g: Geometry, p: Puzzle, v: View): void => {
  const { tw, th, depth } = g;
  const n = p.n;
  const pads = padTiles(p);
  const tile = (i: number) => p.tiles[i] ?? 0;

  const poly = (pts: number[], fill: string) => {
    ctx.beginPath();
    ctx.moveTo(pts[0] ?? 0, pts[1] ?? 0);
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i] ?? 0, pts[i + 1] ?? 0);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };
  const ellipse = (x: number, y: number, rx: number, ry: number, fill: string) => {
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
  };
  const prism = (sx: number, sy: number, d: number, top: string, left: string, right: string) => {
    const hw = tw / 2;
    poly([sx - hw, sy + th / 2, sx, sy + th, sx, sy + th + d, sx - hw, sy + th / 2 + d], left);
    poly([sx + hw, sy + th / 2, sx, sy + th, sx, sy + th + d, sx + hw, sy + th / 2 + d], right);
    poly([sx, sy, sx + hw, sy + th / 2, sx, sy + th, sx - hw, sy + th / 2], top);
  };
  // Water and pads sit a little lower than grass.
  const ground = (i: number) => (tile(i) >= WATER ? depth * 0.45 : 0);

  const drawTile = (x: number, y: number, sunk: number) => {
    const i = y * n + x;
    const t = tile(i);
    const [sx, sy] = project(g, x, y);
    if (t >= WATER) {
      const w = depth * 0.45;
      const cx = sx;
      const cy = sy + w + th / 2;
      prism(sx, sy + w, depth - w, (x + y) % 2 ? '#2e8fc4' : '#3398cc', '#1d6b95', '#185b80');
      ctx.strokeStyle = 'rgba(255,255,255,.3)';
      ctx.lineWidth = Math.max(1, tw * 0.025);
      ctx.beginPath();
      ctx.moveTo(cx - tw * 0.2, cy - th * 0.08);
      ctx.lineTo(cx - tw * 0.04, cy - th * 0.08);
      ctx.moveTo(cx + tw * 0.03, cy + th * 0.14);
      ctx.lineTo(cx + tw * 0.19, cy + th * 0.14);
      ctx.stroke();
      if (t === PAD) {
        const bit = pads.indexOf(i);
        if (((sunk >> bit) & 1) === 0) {
          ellipse(cx, cy + tw * 0.025, tw * 0.3, tw * 0.15, '#2f7a2c');
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.ellipse(cx, cy, tw * 0.3, tw * 0.15, 0, 0.4, Math.PI * 2 - 0.1);
          ctx.closePath();
          ctx.fillStyle = '#6cc251';
          ctx.fill();
          ctx.strokeStyle = 'rgba(30,90,30,.45)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx - tw * 0.2, cy - tw * 0.06);
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx - tw * 0.12, cy + tw * 0.1);
          ctx.stroke();
        } else {
          // Ripples where a pad sank
          ctx.strokeStyle = 'rgba(210,245,255,.5)';
          ctx.lineWidth = Math.max(1, tw * 0.025);
          ctx.beginPath();
          ctx.ellipse(cx, cy, tw * 0.24, tw * 0.12, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.ellipse(cx, cy, tw * 0.12, tw * 0.06, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      return;
    }
    prism(sx, sy, depth, (x + y) % 2 ? '#80cb6b' : '#74c060', '#4f9a42', '#3f8236');
    const cx = sx;
    const cy = sy + th / 2;
    if (t === ROCK) {
      ellipse(cx + tw * 0.03, cy + tw * 0.05, tw * 0.31, tw * 0.13, 'rgba(0,0,0,.25)');
      ellipse(cx, cy - tw * 0.08, tw * 0.3, tw * 0.24, '#6a726f');
      ellipse(cx - tw * 0.04, cy - tw * 0.13, tw * 0.24, tw * 0.17, '#959d99');
      ellipse(cx - tw * 0.1, cy - tw * 0.21, tw * 0.08, tw * 0.045, '#c6ccc8');
    } else if ((i * 37) % 11 === 0) {
      // A few flowers for decoration
      ellipse(cx - tw * 0.14, cy + th * 0.1, tw * 0.03, tw * 0.02, '#ffffff66');
      ellipse(cx - tw * 0.08, cy + th * 0.18, tw * 0.025, tw * 0.018, '#ffeeee77');
    }
  };

  const drawFrog = (k: number, cx: number, y: number) => {
    const F = FROG_COLORS[k] ?? FROG_COLORS[0];
    const r = tw * 0.17 * (k === 2 ? 1.1 : 1);
    ellipse(cx - r * 0.95, y - r * 0.1, r * 0.5, r * 0.3, F.dark);
    ellipse(cx + r * 0.95, y - r * 0.1, r * 0.5, r * 0.3, F.dark);
    ellipse(cx, y - r * 0.55, r, r * 0.78, F.body);
    ellipse(cx, y - r * 0.3, r * 0.58, r * 0.36, F.light);
    if (k === 2) {
      // Leap wears a crown
      poly(
        [cx - r * 0.32, y - r * 1.42, cx - r * 0.2, y - r * 1.78, cx, y - r * 1.52, cx + r * 0.2, y - r * 1.78, cx + r * 0.32, y - r * 1.42],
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

  // How high each frog sits in a stack (0 = on the ground).
  const stackLevels = (frogs: readonly number[]) =>
    frogs.map((pos, k) => {
      let level = 0;
      for (let j = 0; j < k && j < p.frogCount; j++) if (frogs[j] === pos) level++;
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
      shake: !moved && moving ? Math.sin(t * Math.PI * 6) * tw * 0.05 * (1 - t) : 0,
      stack: (sf[k] ?? 0) + ((st[k] ?? 0) - (sf[k] ?? 0)) * e,
    };
  });

  // Paint back to front, one diagonal row at a time, so frogs overlap tiles correctly.
  for (let s = 0; s <= 2 * (n - 1); s++) {
    for (let x = 0; x < n; x++) {
      const y = s - x;
      if (y >= 0 && y < n) drawTile(x, y, sunk);
    }
    frogs
      .filter((o) => o.diagonal === s)
      .sort((a, b) => a.stack - b.stack)
      .forEach((o) => {
        const [sx, sy] = project(g, o.gx, o.gy);
        const cx = sx + o.shake;
        const cy = sy + th / 2 + o.ground;
        if (o.stack < 0.5) {
          const shrink = 1 - (o.hop / tw) * 0.5;
          ellipse(cx, cy, tw * 0.18 * shrink, tw * 0.07 * shrink, 'rgba(0,0,0,.28)');
        }
        drawFrog(o.k, cx, cy - o.hop - o.stack * tw * 0.22);
      });
  }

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
      ctx.ellipse(sx, sy + th / 2 + ground(c), tw * size, th * size, 0, 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.setLineDash([]);
  }
};
