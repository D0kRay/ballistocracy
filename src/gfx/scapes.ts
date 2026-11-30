import { Rng } from '../core/rng';
import type { BiomeId } from '../world/biomes';
import { shade } from './SpriteForge';

// Silhouette painters for the three background layers of every biome.
// The ground covers roughly y > 140 in a level; the menu shows the full layer.

export const PARALLAX_W = 384;
export const PARALLAX_H = 216;
const W = PARALLAX_W;
const H = PARALLAX_H;
const BLOCK = 3;

/** a spot in a layer that gets animated (see render/Ambience) */
export interface Anchor {
  layer: number;
  x: number;
  y: number;
  kind: 'smoke' | 'erupt' | 'blink' | 'neon' | 'search' | 'dust' | 'glow';
  color: number;
  w?: number;
  h?: number;
}

export interface Brush {
  c: CanvasRenderingContext2D;
  rng: Rng;
  /** this layer's silhouette colour (#rrggbb) */
  col: string;
  night: boolean;
  anchor: (a: Omit<Anchor, 'layer'>) => void;
}

type Painter = (p: Brush) => void;

/** draw something three times so the layer tiles horizontally */
export function wrap(fn: (dx: number) => void): void {
  fn(-W);
  fn(0);
  fn(W);
}

function rect(p: Brush, x: number, y: number, w: number, h: number, col: string): void {
  p.c.fillStyle = col;
  wrap((dx) => p.c.fillRect(Math.round(x) + dx, Math.round(y), Math.round(w), Math.round(h)));
}

export function ridge(c: CanvasRenderingContext2D, base: number, amp: number, freq: number, rng: Rng, jag = 0): void {
  const phase = rng.range(0, 6);
  const pts: number[] = [];
  for (let x = 0; x <= W; x += 4) {
    const t = (x / W) * Math.PI * 2;
    let y = base - Math.abs(Math.sin(t * freq + phase)) * amp - Math.sin(t * freq * 2.3 + phase) * amp * 0.3;
    if (jag) y += (rng.next() - 0.5) * jag;
    pts.push(y);
  }
  pts[pts.length - 1] = pts[0];
  wrap((dx) => {
    c.beginPath();
    c.moveTo(dx, H);
    pts.forEach((y, i) => c.lineTo(dx + i * 4, y));
    c.lineTo(dx + W, H);
    c.closePath();
    c.fill();
  });
}

/** blocky rolling ground with a lit crest line; returns the surface height per block */
function crest(p: Brush, base: number, amp: number, freq: number, body: string, rim: string, rimH = 3): (x: number) => number {
  const phase = p.rng.range(0, 6);
  const at = (x: number) => {
    const t = (((x % W) + W) % W) / W * Math.PI * 2;
    return Math.round((base - Math.sin(t * freq + phase) * amp - Math.sin(t * (freq * 2 + 1) + phase * 2) * amp * 0.4) / BLOCK) * BLOCK;
  };
  for (let x = 0; x < W; x += BLOCK) {
    const y = at(x);
    p.c.fillStyle = body;
    p.c.fillRect(x, y, BLOCK, H - y);
    p.c.fillStyle = rim;
    p.c.fillRect(x, y, BLOCK, rimH);
  }
  return at;
}

/** ellipse built from chunky pixel blocks */
export function blob(c: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number): void {
  const n = Math.ceil(ry / BLOCK);
  for (let y = -n; y <= n; y++) {
    const k = 1 - ((y * BLOCK) / ry) ** 2;
    if (k <= 0) continue;
    const half = Math.round((rx * Math.sqrt(k)) / BLOCK) * BLOCK;
    c.fillRect(Math.round(cx / BLOCK) * BLOCK - half, Math.round(cy / BLOCK) * BLOCK + y * BLOCK, half * 2, BLOCK);
  }
}

function ball(p: Brush, cx: number, cy: number, rx: number, ry: number, col: string): void {
  p.c.fillStyle = col;
  wrap((dx) => blob(p.c, cx + dx, cy, rx, ry));
}

/** evenly spread x positions with jitter */
const spread = (p: Brush, n: number): number[] => Array.from({ length: n }, (_, i) => Math.floor((i + p.rng.next() * 0.6) * (W / n)));

// ---------------------------------------------------------------- jungle
/** silhouette palm: bent trunk and drooping blocky fronds */
function silPalm(c: CanvasRenderingContext2D, x: number, base: number, h: number, lean: number): void {
  for (let y = 0; y < h; y += BLOCK) c.fillRect(Math.round(x + lean * (y / h) ** 2), base - y - BLOCK, 5, BLOCK);
  const tx = x + lean + 2;
  const ty = base - h;
  for (const [dir, rise] of [[-1, 0.2], [1, 0.2], [-1, 0.9], [1, 0.9], [-0.35, 1.3], [0.45, 1.25]]) {
    const len = h * 0.42;
    for (let s = 0; s < len; s += 2) {
      const t = s / len;
      const px = tx + dir * s;
      const py = ty - rise * s + 1.35 * t * t * len;
      const w = Math.max(BLOCK, Math.round(((1 - t) * 9) / BLOCK) * BLOCK);
      c.fillRect(Math.round(px / 2) * 2 - 2, Math.round(py / BLOCK) * BLOCK, 5, w);
    }
  }
  blob(c, tx, ty + 2, 7, 6);
}

const jungleFar: Painter = ({ c, rng }) => {
  ridge(c, 128, 26, 3, rng);
  // giant trunks carrying stacked canopies
  for (let i = 0; i < 5; i++) {
    const x = Math.floor((i + rng.next() * 0.6) * (W / 5));
    const top = rng.int(40, 82);
    const lumps = Array.from({ length: 7 }, () => [rng.range(-30, 30), rng.range(-10, 26), rng.range(13, 24)]);
    wrap((dx) => {
      c.fillRect(x + dx - 6, top, 12, H - top);
      for (const [ox, oy, r] of lumps) blob(c, x + dx + ox, top + oy, r, r * 0.65);
    });
  }
  for (let i = 0; i < 26; i++) {
    const x = rng.int(0, W);
    const y = rng.int(112, 136);
    const r = rng.int(10, 20);
    wrap((dx) => blob(c, x + dx, y, r, r * 0.8));
  }
};

const jungleMid: Painter = ({ c, rng }) => {
  ridge(c, 156, 14, 4, rng);
  for (let i = 0; i < 6; i++) {
    const x = Math.floor((i + rng.next() * 0.7) * (W / 6));
    const h = rng.int(44, 80);
    const lean = rng.int(-14, 14);
    wrap((dx) => silPalm(c, x + dx, 154, h, lean));
  }
  for (let i = 0; i < 28; i++) {
    const x = rng.int(0, W);
    const y = rng.int(138, 158);
    const r = rng.int(9, 16);
    wrap((dx) => blob(c, x + dx, y, r, r * 0.75));
  }
};

const jungleNear: Painter = ({ c, rng }) => {
  ridge(c, 206, 6, 6, rng);
  for (let i = 0; i < 6; i++) {
    const x = Math.floor((i + rng.next() * 0.6) * (W / 6));
    wrap((dx) => {
      const bx = x + dx;
      for (let y = 0; y < 70; y += 2) c.fillRect(bx + Math.round(Math.sin(y / 20) * 4), 205 - y, 3, 2);
      const tx = bx + Math.round(Math.sin(70 / 20) * 4) + 1;
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        for (let s = 0; s < 18; s++) c.fillRect(tx + Math.cos(a) * s, 136 + Math.sin(a) * s * 0.5 + (s * s) / 40, 2, 2);
      }
    });
  }
};

// ---------------------------------------------------------------- desert
/** flat-topped butte with a lit face, a shaded face and rock strata */
function mesa(p: Brush, x: number, top: number, w: number): void {
  const { rng, col } = p;
  const lit = shade(col, 1.22);
  const dark = shade(col, 0.8);
  const notch = rng.int(0, 2) * 6;
  for (let y = top; y < 150; y += BLOCK) {
    const k = (y - top) / (150 - top);
    // steep cliff, then a wide talus slope
    const half = Math.round((w / 2 + (k < 0.62 ? k * 6 : 4 + (k - 0.62) * 70)) / BLOCK) * BLOCK;
    const cut = y < top + 9 ? notch : 0;
    rect(p, x - half + cut, y, half * 2 - cut, BLOCK, col);
    rect(p, x - half + cut, y, Math.max(3, half * 0.55), BLOCK, lit);
    rect(p, x + half * 0.45, y, half * 0.55, BLOCK, dark);
    if ((y - top) % 15 === 9) rect(p, x - half + cut, y, half * 2 - cut, BLOCK, shade(col, 0.68));
    if ((y - top) % 15 === 12) rect(p, x - half + cut, y, half * 2 - cut, BLOCK, shade(col, 1.12));
  }
  rect(p, x - w / 2 + notch, top - 2, w - notch + 3, 3, shade(col, 1.45));
}

const desertFar: Painter = (p) => {
  const xs = spread(p, 4);
  xs.forEach((x, i) => mesa(p, x, p.rng.int(48, 96), i % 2 ? p.rng.int(16, 26) : p.rng.int(42, 70)));
  // a distant pyramid
  const px = xs[1] + 48;
  for (let y = 0; y < 52; y += BLOCK) {
    rect(p, px - y, 88 + y, y, BLOCK, shade(p.col, 1.3));
    rect(p, px, 88 + y, y * 0.8, BLOCK, shade(p.col, 0.74));
  }
  crest(p, 134, 7, 2, p.col, shade(p.col, 1.35));
};

const desertMid: Painter = (p) => {
  const { rng, col } = p;
  // balancing rock pillars
  for (const x of spread(p, 3)) {
    let y = 152;
    const n = rng.int(4, 7);
    for (let i = 0; i < n; i++) {
      const rx = i === n - 1 ? rng.int(14, 20) : rng.int(6, 12);
      const ry = rng.int(6, 9);
      y -= ry * 1.5;
      ball(p, x, y, rx, ry, shade(col, 0.82));
      ball(p, x - 3, y - 2, rx - 3, ry - 3, col);
      ball(p, x - rx * 0.45, y - ry * 0.4, rx * 0.4, 3, shade(col, 1.28));
    }
  }
  // a natural arch
  const ax = rng.int(40, 330);
  for (let a = 0; a <= Math.PI; a += 0.07) {
    const x = ax - Math.cos(a) * 34;
    const y = 150 - Math.sin(a) * 46;
    rect(p, x - 6, y - 5, 12, 12, col);
    rect(p, x - 6, y - 5, 12, 3, shade(col, 1.3));
  }
  const at = crest(p, 152, 9, 3, col, shade(col, 1.3));
  for (const x of spread(p, 7)) cactus(p, x, at(x) + 3, rng.int(14, 28), shade(col, 0.72), shade(col, 0.95));
  for (const x of spread(p, 3)) p.anchor({ x, y: at(x), kind: 'dust', color: 0xf0c880 });
};

function cactus(p: Brush, x: number, base: number, h: number, body: string, lit: string): void {
  const t = Math.max(3, Math.round(h / 8));
  const part = (px: number, py: number, w: number, hh: number) => {
    rect(p, px, py, w, hh, body);
    rect(p, px, py, Math.max(1, w / 3), hh, lit);
  };
  part(x, base - h, t + 1, h);
  part(x - t * 2, base - h * 0.55, t * 2, t);
  part(x - t * 2, base - h * 0.85, t, h * 0.32);
  part(x + t + 1, base - h * 0.4, t * 2, t);
  part(x + t * 2 + 1, base - h * 0.72, t, h * 0.34);
}

const desertNear: Painter = (p) => {
  const at = crest(p, 188, 10, 2, p.col, shade(p.col, 1.4), 3);
  for (const x of spread(p, 5)) cactus(p, x, at(x) + 4, p.rng.int(36, 66), shade(p.col, 0.92), shade(p.col, 1.25));
  // wind ripples
  for (let i = 0; i < 40; i++) {
    const x = p.rng.int(0, W);
    rect(p, x, at(x) + p.rng.int(6, 24), p.rng.int(6, 18), 1, shade(p.col, 1.2));
  }
};

// ---------------------------------------------------------------- arctic
/** jagged mountain: lit west face, shaded east face, ragged snow cap */
function peak(p: Brush, x: number, top: number, half: number, base: number): void {
  const { rng, col } = p;
  let jag = 0;
  for (let dx = -half; dx <= half; dx += BLOCK) {
    jag = Math.max(-6, Math.min(6, jag + rng.int(-1, 1) * BLOCK));
    const y = Math.round((top + (Math.abs(dx) / half) * (base - top) + (Math.abs(dx) > 6 ? jag : 0)) / BLOCK) * BLOCK;
    const east = dx > 0;
    rect(p, x + dx, y, BLOCK, H - y, east ? shade(col, 0.82) : shade(col, 1.08));
    const snow = (base - top) * 0.34 - Math.abs(dx) * 0.35 + ((dx * 7) % 12 === 0 ? 12 : rng.int(0, 2) * 3);
    if (snow > 0) rect(p, x + dx, y, BLOCK, snow, east ? '#b4d0f4' : '#ffffff');
  }
}

const snowFar: Painter = (p) => {
  for (const x of spread(p, 4)) peak(p, x, p.rng.int(34, 70), p.rng.int(56, 86), 140);
  crest(p, 136, 5, 3, p.col, '#d8ecff');
};

/** blocky fir with snow resting on every tier */
function fir(p: Brush, x: number, base: number, h: number, body: string, snow: string): void {
  rect(p, x - 1, base - 6, 4, 8, shade(body, 0.6));
  const tiers = Math.max(3, Math.round(h / 12));
  for (let t = 0; t < tiers; t++) {
    const y1 = base - 4 - ((h - 6) * t) / tiers;
    const half = 3 + (1 - t / tiers) * h * 0.24;
    for (let y = 0; y < 12; y += BLOCK) {
      const w = Math.round((half * (1 - y / 14)) / BLOCK) * BLOCK;
      rect(p, x - w, y1 - y - BLOCK, w * 2 + 2, BLOCK, body);
      if (y === 0) {
        rect(p, x - w, y1 - BLOCK, 4, 2, snow);
        rect(p, x + w - 4, y1 - BLOCK, 5, 2, snow);
      }
      if (y >= 6) rect(p, x - w, y1 - y - BLOCK, w + 1, 2, snow);
    }
  }
}

const snowMid: Painter = (p) => {
  const { rng, col } = p;
  const at = crest(p, 148, 8, 3, col, '#e8f6ff', 4);
  for (const x of spread(p, 17)) fir(p, x, at(x) + rng.int(2, 8), rng.int(24, 52), shade(col, 0.78), '#cfe4ff');
  // ice spires catching the light
  for (const x of spread(p, 3)) {
    const h = rng.int(34, 60);
    for (let y = 0; y < h; y += BLOCK) {
      const w = Math.max(2, Math.round((1 - y / h) * 12));
      rect(p, x - w / 2, at(x) - y, w, BLOCK, '#8cd4f4');
      rect(p, x - w / 2, at(x) - y, w / 3, BLOCK, '#e4fbff');
    }
    p.anchor({ x, y: at(x) - h, kind: 'glow', color: 0xa0f0ff, w: 8, h: 8 });
  }
};

const snowNear: Painter = (p) => {
  const at = crest(p, 190, 7, 4, p.col, '#bcd8f8', 5);
  for (const x of spread(p, 7)) fir(p, x, at(x) + 6, p.rng.int(44, 78), p.col, '#8cb4e4');
};

// ---------------------------------------------------------------- ruined city
const WINDOWS = ['#ffd860', '#ffd860', '#ff9440', '#64f0ff', '#ff6cc0'];

function windows(p: Brush, x: number, y0: number, w: number, y1: number, chance: number, step = 6): void {
  for (let y = y0 + 4; y < y1; y += step) {
    for (let wx = x + 3; wx < x + w - 3; wx += 5) {
      if (p.rng.chance(chance)) rect(p, wx, y, 2, 3, p.rng.pick(WINDOWS));
      else rect(p, wx, y, 2, 3, shade(p.col, 0.78));
    }
  }
}

const cityFar: Painter = (p) => {
  const { rng, col } = p;
  let x = 0;
  while (x < W - 10) {
    const w = rng.int(18, 38);
    const top = rng.int(36, 108);
    rect(p, x, top, w, H - top, col);
    rect(p, x, top, 3, H - top, shade(col, 1.25));
    rect(p, x + w - 4, top, 4, H - top, shade(col, 0.75));
    windows(p, x, top, w, 150, p.night ? 0.4 : 0.26);
    const style = rng.int(0, 3);
    if (style === 0) {
      rect(p, x + w / 2, top - 18, 2, 18, col);
      p.anchor({ x: x + w / 2 + 1, y: top - 19, kind: 'blink', color: 0xff3030 });
    } else if (style === 1) {
      for (let i = 0; i < 4; i++) rect(p, x + 3 + i * 3, top - 3 - i * 3, w - 6 - i * 6, 3, col);
    } else if (style === 2) {
      rect(p, x + 4, top - 12, 12, 9, shade(col, 0.85));
      rect(p, x + 5, top - 3, 2, 3, col);
      rect(p, x + 13, top - 3, 2, 3, col);
    }
    x += w + rng.int(1, 5);
  }
  for (const sx of [70, 250]) p.anchor({ x: sx, y: 128, kind: 'search', color: 0xd8c0ff });
};

const cityMid: Painter = (p) => {
  const { rng, col } = p;
  for (const x of spread(p, 7)) {
    const w = rng.int(28, 46);
    const top = rng.int(86, 126);
    // shell of a blown-out block with a broken skyline
    let edge = 0;
    for (let bx = 0; bx < w; bx += BLOCK) {
      edge = Math.max(-12, Math.min(15, edge + rng.int(-2, 2) * BLOCK));
      rect(p, x + bx, top + edge, BLOCK, H - top - edge, col);
      rect(p, x + bx, top + edge, BLOCK, 2, shade(col, 1.5));
    }
    for (let wy = top + 20; wy < 170; wy += 14)
      for (let wx = x + 5; wx < x + w - 8; wx += 11) {
        rect(p, wx, wy, 6, 8, rng.chance(0.18) ? rng.pick(WINDOWS) : shade(col, 0.5));
        rect(p, wx, wy + 8, 6, 1, shade(col, 1.4));
      }
    if (rng.chance(0.5)) {
      // rebar sticking out of the break
      for (let i = 0; i < 3; i++) rect(p, x + 6 + i * 8, top - 16 - i * 2, 1, 18, shade(col, 0.6));
    }
    if (rng.chance(0.35)) p.anchor({ x: x + w / 2, y: top + 4, kind: 'smoke', color: 0x4c3858 });
  }
  // neon signs on poles
  for (const x of spread(p, 3)) {
    const y = rng.int(72, 100);
    const neon = rng.pick([0xff3c90, 0x30e8ff, 0xffd030, 0x70ff60]);
    const hex = `#${neon.toString(16).padStart(6, '0')}`;
    rect(p, x + 11, y + 14, 3, 80, shade(col, 0.6));
    rect(p, x - 2, y - 2, 29, 18, '#160c20');
    rect(p, x, y, 25, 1, hex);
    rect(p, x, y + 13, 25, 1, hex);
    for (let i = 0; i < 4; i++) {
      rect(p, x + 3 + i * 6, y + 4, 1, 7, hex);
      rect(p, x + 3 + i * 6, y + 4 + rng.int(0, 2) * 3, 4, 1, hex);
    }
    p.anchor({ x: x - 2, y: y - 2, kind: 'neon', color: neon, w: 29, h: 18 });
  }
  // tower crane
  const cx = rng.int(30, 300);
  for (let y = 52; y < 160; y += 6) {
    rect(p, cx, y, 1, 6, col);
    rect(p, cx + 7, y, 1, 6, col);
    rect(p, cx, y, 8, 1, col);
  }
  rect(p, cx - 20, 50, 84, 3, col);
  rect(p, cx - 20, 53, 12, 8, col);
  rect(p, cx + 56, 53, 1, 26, col);
  rect(p, cx + 52, 79, 9, 7, shade(col, 0.7));
  p.anchor({ x: cx + 3, y: 46, kind: 'blink', color: 0xffb020 });
  crest(p, 156, 4, 6, col, shade(col, 1.35), 2);
};

const cityNear: Painter = (p) => {
  const { rng, col } = p;
  const at = crest(p, 192, 6, 7, col, shade(col, 1.9), 2);
  // heaps of broken slabs
  for (const x of spread(p, 9)) {
    for (let i = 0; i < 5; i++) rect(p, x + rng.int(-16, 16), at(x) - rng.int(0, 16), rng.int(6, 18), rng.int(3, 8), i % 2 ? col : shade(col, 1.45));
    rect(p, x + rng.int(-10, 10), at(x) - 28, 1, 26, shade(col, 1.6));
  }
  // street lamps and sagging wires
  const poles = spread(p, 4);
  poles.forEach((x, i) => {
    rect(p, x, 126, 3, 70, col);
    rect(p, x, 126, 16, 3, col);
    rect(p, x + 11, 129, 7, 4, '#ffd878');
    p.anchor({ x: x + 14, y: 133, kind: 'glow', color: 0xffc060, w: 26, h: 20 });
    const next = i === poles.length - 1 ? poles[0] + W : poles[i + 1];
    for (let wx = x; wx < next; wx += 2) rect(p, wx, 132 + Math.sin(((wx - x) / (next - x)) * Math.PI) * 14, 2, 1, col);
  });
};

// ---------------------------------------------------------------- factory
function chimney(p: Brush, x: number, top: number, w: number): void {
  const { col } = p;
  rect(p, x, top, w, 150 - top, col);
  rect(p, x, top, w / 3, 150 - top, shade(col, 1.28));
  for (let i = 0; i < 3; i++) {
    rect(p, x, top + 4 + i * 10, w, 5, i % 2 ? '#d8d4c8' : '#c84830');
  }
  rect(p, x - 2, top - 3, w + 4, 4, shade(col, 0.7));
  p.anchor({ x: x + w / 2, y: top - 5, kind: 'smoke', color: p.rng.chance(0.5) ? 0xd8d0b8 : 0x6c7870 });
}

const industrialFar: Painter = (p) => {
  const { rng, col } = p;
  for (const x of spread(p, 6)) chimney(p, x + 8, rng.int(40, 80), rng.int(7, 11));
  // cooling towers
  for (const x of [110, 300]) {
    const top = rng.int(66, 84);
    for (let y = top; y < 150; y += BLOCK) {
      const k = (y - top) / (150 - top);
      const half = Math.round((17 + (k - 0.35) ** 2 * 44) / BLOCK) * BLOCK;
      rect(p, x - half, y, half * 2, BLOCK, col);
      rect(p, x - half, y, half * 0.5, BLOCK, shade(col, 1.25));
      rect(p, x + half * 0.5, y, half * 0.5, BLOCK, shade(col, 0.76));
    }
    p.anchor({ x, y: top - 4, kind: 'smoke', color: 0xe8e4d4, w: 3 });
  }
  // saw-tooth halls
  let x = 0;
  while (x < W - 20) {
    const w = rng.int(36, 64);
    const top = rng.int(108, 128);
    rect(p, x, top, w, H - top, shade(col, 0.9));
    for (let t = x; t < x + w - 10; t += 14) for (let s = 0; s < 9; s += BLOCK) rect(p, t + s, top - s - BLOCK, 12 - s, BLOCK, shade(col, 0.9));
    windows(p, x, top, w, 148, 0.35, 8);
    x += w + rng.int(0, 8);
  }
};

const industrialMid: Painter = (p) => {
  const { rng, col } = p;
  // gas spheres on legs
  for (const x of spread(p, 3)) {
    const r = rng.int(16, 24);
    const y = rng.int(104, 118);
    for (const o of [-r + 3, 0, r - 5]) rect(p, x + o, y, 3, 60, shade(col, 0.75));
    ball(p, x, y, r, r, col);
    ball(p, x - r * 0.25, y - r * 0.28, r * 0.6, r * 0.55, shade(col, 1.3));
    ball(p, x - r * 0.42, y - r * 0.48, r * 0.2, r * 0.18, shade(col, 1.75));
    rect(p, x - r, y, r * 2, 3, '#e0a820');
    rect(p, x - 1, y - r - 8, 2, 8, col);
    p.anchor({ x, y: y - r - 9, kind: 'blink', color: 0x50ff70 });
  }
  // storage tanks with hazard bands
  for (const x of spread(p, 4)) {
    const top = rng.int(110, 132);
    rect(p, x, top, 26, 60, col);
    rect(p, x, top, 7, 60, shade(col, 1.3));
    rect(p, x + 20, top, 6, 60, shade(col, 0.75));
    rect(p, x + 3, top - 4, 20, 4, col);
    for (let i = 0; i < 26; i += 6) rect(p, x + i, top + 10, 3, 5, '#e8b820');
  }
  // pipe bridges
  for (const [y, tone] of [[96, '#b85028'], [128, '#3c8c84']] as const) {
    rect(p, 0, y, W, 6, shade(tone, 0.7));
    rect(p, 0, y, W, 2, shade(tone, 1.15));
    for (let x = 12; x < W; x += 48) {
      rect(p, x, y - 2, 5, 10, shade(tone, 0.9));
      rect(p, x + 1, y + 6, 3, 60, shade(col, 0.75));
    }
  }
  crest(p, 158, 3, 5, shade(col, 0.85), shade(col, 1.3), 2);
};

const industrialNear: Painter = (p) => {
  const { rng, col } = p;
  crest(p, 196, 3, 4, col, shade(col, 1.8), 2);
  for (const x of spread(p, 5)) {
    const top = rng.int(138, 168);
    rect(p, x, top, 11, H - top, col);
    rect(p, x, top, 3, H - top, shade(col, 1.7));
    rect(p, x, top, 42, 10, col);
    rect(p, x, top, 42, 3, shade(col, 1.7));
    rect(p, x + 34, top - 3, 5, 16, shade(col, 1.35));
    // valve wheel
    rect(p, x + 18, top - 9, 11, 3, '#c03824');
    rect(p, x + 22, top - 7, 3, 8, col);
    if (rng.chance(0.6)) p.anchor({ x: x + 42, y: top + 3, kind: 'smoke', color: 0xc8d0c8 });
  }
  // lattice girder
  for (let x = 0; x < W; x += 12) {
    for (let i = 0; i < 12; i += 2) rect(p, x + i, 184 + Math.abs(i - 6), 2, 2, col);
  }
  rect(p, 0, 182, W, 3, col);
};

// ---------------------------------------------------------------- volcano
function lavaStream(p: Brush, x: number, y: number, len: number, drift: number): void {
  let dx = 0;
  for (let s = 0; s < len; s += BLOCK) {
    dx += drift + p.rng.int(-1, 1) * 2;
    const w = 3 + (s / len) * 6;
    rect(p, x + dx - w / 2, y + s, w, BLOCK, '#ff5410');
    rect(p, x + dx - w / 4, y + s, Math.max(1, w / 2), BLOCK, p.rng.chance(0.3) ? '#fff080' : '#ffb020');
  }
}

function cone(p: Brush, x: number, top: number, mouth: number): void {
  const { col, rng } = p;
  for (let y = top; y < H; y += BLOCK) {
    const half = Math.round((mouth + (y - top) * 1.15 + rng.int(-1, 1) * 2) / BLOCK) * BLOCK;
    rect(p, x - half, y, half * 2, BLOCK, col);
    rect(p, x - half, y, half * 0.4, BLOCK, shade(col, 1.2));
    rect(p, x + half * 0.5, y, half * 0.5, BLOCK, shade(col, 0.72));
  }
  rect(p, x - mouth, top - 2, mouth * 2, 5, '#ffb020');
  rect(p, x - mouth + 4, top - 2, mouth * 2 - 8, 3, '#fff4a0');
}

const volcanoFar: Painter = (p) => {
  cone(p, 118, 54, 18);
  lavaStream(p, 108, 57, 84, -1);
  lavaStream(p, 124, 57, 90, 0);
  lavaStream(p, 132, 57, 60, 2);
  p.anchor({ x: 118, y: 52, kind: 'erupt', color: 0xffa020, w: 32 });
  p.anchor({ x: 118, y: 40, kind: 'smoke', color: 0x4c2430, w: 3 });
  cone(p, 306, 88, 10);
  lavaStream(p, 303, 91, 52, 1);
  p.anchor({ x: 306, y: 86, kind: 'erupt', color: 0xff7018, w: 16 });
  crest(p, 138, 7, 4, p.col, '#a8301c', 2);
};

const volcanoMid: Painter = (p) => {
  const { rng, col } = p;
  // glass-black spikes with a red rim light
  for (const x of spread(p, 11)) {
    const h = rng.int(30, 76);
    const lean = rng.int(-10, 10);
    for (let y = 0; y < h; y += BLOCK) {
      const w = Math.max(2, Math.round(((1 - y / h) ** 1.4) * 18));
      const cx = x + (lean * y) / h;
      rect(p, cx - w / 2, 156 - y, w, BLOCK, col);
      rect(p, cx - w / 2, 156 - y, 2, BLOCK, '#c03c20');
      rect(p, cx + w / 2 - 2, 156 - y, 2, BLOCK, shade(col, 0.7));
    }
    if (rng.chance(0.5)) for (let y = 4; y < h * 0.5; y += 4) rect(p, x + rng.int(-2, 2), 156 - y, 2, 4, '#ff7c18');
  }
  // lava lake
  rect(p, 0, 152, W, H - 152, '#c8300c');
  for (let i = 0; i < 90; i++) rect(p, rng.int(0, W), rng.int(154, H - 2), rng.int(5, 22), 2, rng.pick(['#ff6c10', '#ffa01c', '#ffd848', '#8c1c08']));
  rect(p, 0, 152, W, 2, '#ffc030');
  for (const x of spread(p, 5)) p.anchor({ x, y: 153, kind: 'glow', color: 0xff6018, w: 60, h: 14 });
};

const volcanoNear: Painter = (p) => {
  const { rng, col } = p;
  const at = crest(p, 194, 9, 5, col, '#8c2814', 2);
  for (const x of spread(p, 8)) {
    const r = rng.int(10, 22);
    ball(p, x, at(x), r, r * 0.8, col);
    ball(p, x - 4, at(x) - r * 0.4, r * 0.4, 3, '#7c2414');
    let cy = at(x) - r * 0.5;
    for (let i = 0; i < 6; i++) {
      rect(p, x + rng.int(-5, 5), cy, 2, 4, i % 2 ? '#ff8c1c' : '#ffc838');
      cy += 4;
    }
  }
  for (const x of spread(p, 3)) {
    const y = at(x);
    rect(p, x, y - 44, 4, 44, col);
    for (const [dir, h] of [[-1, 34], [1, 26], [-1, 18]]) for (let s = 0; s < 14; s += 2) rect(p, x + 1 + dir * s, y - h - s * 0.8, 3, 3, col);
  }
};

export const SCAPES: Record<BiomeId, [Painter, Painter, Painter]> = {
  jungle: [jungleFar, jungleMid, jungleNear],
  desert: [desertFar, desertMid, desertNear],
  snow: [snowFar, snowMid, snowNear],
  city: [cityFar, cityMid, cityNear],
  industrial: [industrialFar, industrialMid, industrialNear],
  volcano: [volcanoFar, volcanoMid, volcanoNear],
};
