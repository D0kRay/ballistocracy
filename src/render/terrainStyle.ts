import { Rng, hash2 } from '../core/rng';
import { shade } from '../gfx/SpriteForge';
import type { Biome } from '../world/biomes';

// What makes each biome's ground its own: details worked into the material
// patterns, the cap on open ground, and whatever hangs from ledges.

export type Rgb = [number, number, number];
export const PAT = 128; // pattern size (px), tileable

export function hexRgb(h: string): Rgb {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** a tileable material pattern; `glow` marks pixels that stay bright when buried */
export interface Pattern {
  px: Uint8ClampedArray;
  glow: Uint8Array;
}

function painter(p: Pattern) {
  const index = (x: number, y: number) => (((y % PAT) + PAT) % PAT) * PAT + (((x % PAT) + PAT) % PAT);
  /** one chunky 2x2 block */
  return (x: number, y: number, col: string, glow = false) => {
    const c = hexRgb(col);
    const bx = Math.floor(x / 2) * 2;
    const by = Math.floor(y / 2) * 2;
    for (let dy = 0; dy < 2; dy++)
      for (let dx = 0; dx < 2; dx++) {
        const i = index(bx + dx, by + dy);
        p.px[i * 3] = c[0];
        p.px[i * 3 + 1] = c[1];
        p.px[i * 3 + 2] = c[2];
        p.glow[i] = glow ? 1 : 0;
      }
  };
}

type Put = ReturnType<typeof painter>;

/** clumps of moss and hanging growth */
function moss(put: Put, seed: number, col: string, count: number): void {
  const rng = new Rng(seed);
  const tones = [shade(col, 0.5), shade(col, 0.72), col];
  for (let k = 0; k < count; k++) {
    const cx = rng.int(0, PAT / 2 - 1) * 2;
    const cy = rng.int(0, PAT / 2 - 1) * 2;
    const half = rng.int(1, 4);
    for (let x = -half; x <= half; x++) {
      put(cx + x * 2, cy, tones[x < 0 ? 2 : 1]);
      const drop = rng.int(0, 3);
      for (let y = 1; y <= drop; y++) put(cx + x * 2, cy + y * 2, tones[y === drop ? 0 : 1]);
    }
  }
}

/** wavy sediment bands */
function strata(put: Put, bands: [number, string, number][]): void {
  for (const [y0, col, h] of bands) {
    for (let x = 0; x < PAT; x += 2) {
      const wave = Math.sin((x / PAT) * Math.PI * 4 + y0) * 4 + Math.sin((x / PAT) * Math.PI * 10 + y0 * 2) * 2;
      for (let y = 0; y < h; y += 2) put(x, y0 + wave + y, col);
      put(x, y0 + wave + h, shade(col, 0.62));
    }
  }
}

function fossils(put: Put, seed: number, col: string, count: number): void {
  const rng = new Rng(seed);
  for (let k = 0; k < count; k++) {
    const x = rng.int(0, PAT);
    const y = rng.int(0, PAT);
    if (k % 2) {
      // ribs
      for (let i = 0; i < 16; i += 2) put(x + i, y, col);
      for (let r = 2; r < 16; r += 4) for (let i = -6; i <= 6; i += 2) put(x + r + Math.abs(i) / 3, y + i, shade(col, 0.85));
    } else {
      // coiled shell
      for (let a = 0; a < 14; a += 0.35) put(x + Math.cos(a) * a * 0.75, y + Math.sin(a) * a * 0.75, col);
    }
  }
}

/** angular shards with a bright facet (ice, crystals) */
function shards(put: Put, seed: number, col: string, count: number, glow: boolean): void {
  const rng = new Rng(seed);
  for (let k = 0; k < count; k++) {
    const x = rng.int(0, PAT);
    const y = rng.int(0, PAT);
    const len = rng.int(6, 16);
    const lean = rng.pick([-1, 1]);
    for (let i = 0; i < len; i += 2) {
      const w = Math.round((Math.sin((i / len) * Math.PI) * 5) / 2) * 2;
      for (let dx = -w; dx <= w; dx += 2) put(x + dx + (i * lean) / 2, y + i, dx < 0 ? shade(col, 1.35) : dx === 0 ? col : shade(col, 0.68), glow && dx === 0);
    }
  }
}

/** jagged glowing fissures */
function cracks(put: Put, seed: number, count: number, dim: boolean): void {
  const rng = new Rng(seed);
  for (let k = 0; k < count; k++) {
    let x = rng.int(0, PAT);
    let y = rng.int(0, PAT);
    let dir = rng.range(0, Math.PI * 2);
    const len = rng.int(10, 24);
    for (let i = 0; i < len; i++) {
      const hot = Math.sin((i / len) * Math.PI);
      put(x, y + 2, dim ? '#4c1008' : '#8c2008', !dim);
      put(x, y, dim ? '#7c2008' : hot > 0.8 ? '#ffe060' : hot > 0.45 ? '#ff8c18' : '#d83c08', !dim);
      dir += rng.range(-0.8, 0.8);
      x += Math.cos(dir) * 2;
      y += Math.sin(dir) * 2;
    }
  }
}

/** broken bricks, slab joints and rusty rebar */
function rubble(put: Put, seed: number, brick: string, count: number): void {
  const rng = new Rng(seed);
  for (let y = 0; y < PAT; y += 32) for (let x = 0; x < PAT; x += 2) if ((x + y * 3) % 46 > 6) put(x, y + 14, '#201c2c');
  for (let k = 0; k < count; k++) {
    const x = rng.int(0, PAT);
    const y = rng.int(0, PAT);
    const tone = rng.pick([brick, brick, shade(brick, 0.75), '#8c889c', '#3c8c9c']);
    const w = rng.int(3, 6) * 2;
    for (let dx = 0; dx < w; dx += 2) {
      put(x + dx, y, shade(tone, 1.35));
      put(x + dx, y + 2, tone);
      put(x + dx, y + 4, shade(tone, 0.55));
    }
  }
  for (let k = 0; k < count / 4; k++) {
    const x = rng.int(0, PAT);
    const y = rng.int(0, PAT);
    const slope = rng.range(-0.5, 0.5);
    for (let i = 0; i < 22; i += 2) put(x + i, y + i * slope, i % 6 ? '#a8542c' : '#e0884c');
  }
}

/** buried pipework and leaking drums */
function pipes(put: Put, seed: number): void {
  const rng = new Rng(seed);
  for (const [y, col] of [[22, '#b85c2c'], [86, '#3c948c']] as const) {
    for (let x = 0; x < PAT; x += 2) {
      [shade(col, 1.45), col, col, shade(col, 0.62), '#14100c'].forEach((c, i) => put(x, y + i * 2, c));
      if (x % 40 < 4) for (let dy = -2; dy < 12; dy += 2) put(x, y + dy, dy < 2 ? '#d0d4d8' : '#6c747c');
    }
  }
  for (let k = 0; k < 3; k++) {
    const x = rng.int(0, PAT);
    const y = rng.int(44, 70) + (k % 2) * 64;
    for (let dy = -4; dy <= 4; dy += 2)
      for (let dx = -4; dx <= 4; dx += 2) if (Math.hypot(dx, dy) <= 4.5) put(x + dx, y + dy, dy < 0 ? '#c8ff40' : '#62b814', true);
    for (let i = 4; i < 8; i += 2) put(x, y + i, '#4c9010', true);
  }
}

export function decorate(b: Biome, pats: { dirt: Pattern; stone: Pattern; back: Pattern }): void {
  const dirt = painter(pats.dirt);
  const stone = painter(pats.stone);
  const back = painter(pats.back);
  switch (b.id) {
    case 'jungle':
      moss(dirt, 5, shade(b.topDark, 0.85), 38);
      moss(stone, 9, b.topDark, 46);
      moss(back, 13, shade(b.topDark, 0.42), 20);
      break;
    case 'desert':
      strata(dirt, [[8, shade(b.dirt, 1.22), 6], [38, shade(b.dirt, 0.72), 8], [66, '#b04c24', 6], [96, shade(b.dirt, 1.32), 4], [112, shade(b.dirt, 0.8), 6]]);
      strata(back, [[20, shade(b.dirtDark, 0.65), 8], [70, shade(b.dirtDark, 0.5), 10]]);
      fossils(dirt, 7, '#ffe4b0', 6);
      strata(stone, [[18, shade(b.rock, 1.3), 4], [80, shade(b.rock, 0.7), 6]]);
      break;
    case 'snow':
      shards(dirt, 3, '#6cb4e8', 18, false);
      shards(stone, 4, '#8cdcff', 26, true);
      shards(back, 6, '#27456c', 20, false);
      moss(dirt, 8, '#c4e0ff', 10);
      break;
    case 'city':
      rubble(dirt, 11, b.brick, 34);
      rubble(stone, 12, '#7c7490', 20);
      rubble(back, 13, '#43283c', 18);
      break;
    case 'industrial':
      pipes(dirt, 21);
      rubble(stone, 22, '#8c6440', 16);
      break;
    case 'volcano':
      cracks(dirt, 31, 22, false);
      cracks(stone, 32, 26, false);
      cracks(back, 33, 18, true);
      break;
  }
}

// ---------------------------------------------------------------- caps on open ground
export interface CapStyle {
  /** cap thickness at world x, including drips */
  height(wx: number, ty: number): number;
  color(wx: number, wy: number, ly: number, capH: number): string;
  /** tufts above the surface: 1 in `every` columns, up to `len` pixels (0 = none) */
  tuft: { every: number; len: number; base: number; color: string; tip: string };
}

const drips = (wx: number, ty: number, every: number, min: number, range: number) =>
  hash2(Math.floor(wx / 2) + 5, ty * 3) % every === 0 ? min + (hash2(Math.floor(wx / 2), 41) % range) : 0;
const lumps = (wx: number, n: number) => hash2(Math.floor(wx / 3) + 17, 3) % n;

export function capStyle(b: Biome): CapStyle {
  const top = b.top;
  const dark = b.topDark;
  const light = shade(top, 1.3);
  const soft = (ly: number, capH: number, speck: boolean) => (ly < 3 ? light : ly >= capH - 2 || speck ? dark : top);
  const speck = (wx: number, wy: number, n: number) => hash2(wx >> 1, wy >> 1) % n === 0;
  switch (b.id) {
    case 'jungle':
      return {
        height: (wx, ty) => 5 + lumps(wx, 3) + drips(wx, ty, 5, 2, 4),
        color: (wx, wy, ly, h) => soft(ly, h, speck(wx, wy, 6)),
        tuft: { every: 3, len: 4, base: 2, color: top, tip: light },
      };
    case 'desert':
      return {
        height: (wx, ty) => 5 + lumps(wx, 2) + drips(wx, ty, 7, 3, 6),
        color: (wx, wy, ly, h) => soft(ly, h, speck(wx, wy, 9)),
        tuft: { every: 11, len: 5, base: 2, color: '#c8782c', tip: '#ffc858' },
      };
    case 'snow':
      return {
        height: (wx, ty) => 7 + lumps(wx, 3) + drips(wx, ty, 4, 2, 4),
        color: (wx, wy, ly, h) => (ly < 4 ? '#ffffff' : ly >= h - 2 ? dark : speck(wx, wy, 7) ? '#d8ecff' : '#e8f6ff'),
        tuft: { every: 5, len: 2, base: 1, color: '#ffffff', tip: '#ffffff' },
      };
    case 'city':
      return {
        // kerb stone over cracked asphalt with a faded centre line
        height: () => 6,
        color: (wx, wy, ly) => (ly === 0 ? '#e0dcf0' : ly === 1 ? top : (wx % 26) < 12 && ly >= 3 && ly <= 4 ? '#ffd040' : speck(wx, wy, 5) ? '#48425c' : '#332e44'),
        tuft: { every: 19, len: 3, base: 1, color: '#8c88a0', tip: '#c8c4dc' },
      };
    case 'industrial':
      return {
        // steel deck: hazard stripes alternating with riveted plate
        height: () => 6,
        color: (wx, _wy, ly) => {
          if (ly === 0) return '#e4ecf0';
          if (Math.floor(wx / 32) % 2 === 0) return Math.floor((wx + ly) / 4) % 2 ? '#ffc818' : '#201c18';
          return wx % 8 < 2 && ly === 3 ? '#e4ecf0' : ly >= 4 ? dark : top;
        },
        tuft: { every: 0, len: 0, base: 0, color: top, tip: top },
      };
    case 'volcano':
      return {
        height: (wx, ty) => 4 + lumps(wx, 3) + drips(wx, ty, 8, 2, 5),
        color: (wx, wy, ly, h) => (ly < 2 ? (speck(wx, wy, 3) ? '#ffc030' : '#f06018') : ly >= h - 2 ? dark : speck(wx, wy, 8) ? '#ff8c20' : top),
        tuft: { every: 9, len: 3, base: 1, color: '#ff7018', tip: '#ffe060' },
      };
  }
}

// ---------------------------------------------------------------- things hanging from ledges
export type Dot = (x: number, y: number, col: string) => void;

export interface HangStyle {
  lips: boolean; // also down the cliff faces below the cap
  every: number; // 1 in `every` overhang slots gets one
  min: number;
  range: number;
  draw(dot: Dot, x: number, y: number, len: number, h: number): void;
}

export function hangStyle(b: Biome): HangStyle {
  switch (b.id) {
    case 'jungle': {
      const root = shade(b.vines ?? b.topDark, 0.75);
      return {
        lips: true, every: 3, min: 6, range: 20,
        draw: (dot, x, y, len, h) => {
          for (let i = 0; i < len; i++) {
            const wx = x + Math.round(Math.sin((i + (h % 7)) * 0.35) * 1.2);
            dot(wx, y + i, root);
            if ((i + h) % 5 === 0 || i === len - 1) {
              const side = (i + h) % 2 ? 1 : -1;
              dot(wx + side, y + i, b.top);
              dot(wx + side * 2, y + i, b.top);
              dot(wx + side, y + i + 1, b.topDark);
              dot(wx + side * 2, y + i - 1, shade(b.top, 1.3));
            }
          }
        },
      };
    }
    case 'desert':
      return {
        lips: true, every: 3, min: 5, range: 13,
        draw: (dot, x, y, len, h) => {
          let wx = x;
          for (let i = 0; i < len; i++) {
            if ((i + h) % 4 === 0) wx += (h >> (i % 8)) & 1 ? 1 : -1;
            dot(wx, y + i, i % 3 ? '#a0642c' : '#d89c54');
            if ((i + h) % 6 === 3) {
              dot(wx + 1, y + i + 1, '#a0642c');
              dot(wx + 2, y + i + 2, '#a0642c');
            }
          }
        },
      };
    case 'snow':
      return {
        lips: true, every: 2, min: 4, range: 13,
        draw: (dot, x, y, len) => {
          for (let i = 0; i < len; i++) {
            const w = Math.max(1, Math.round(4 * (1 - i / len)));
            for (let k = 0; k < w; k++) dot(x + k - (w >> 1), y + i, k === 0 ? '#ffffff' : i > len * 0.6 ? '#9cdcff' : '#c8ecff');
          }
        },
      };
    case 'city':
      return {
        lips: false, every: 2, min: 5, range: 18,
        draw: (dot, x, y, len, h) => {
          if (h % 2) {
            // bent rebar
            for (let i = 0; i < len * 0.7; i++) dot(x + (i > len * 0.4 ? Math.round((i - len * 0.4) * 0.6) : 0), y + i, i % 4 ? '#b8603c' : '#f09458');
            return;
          }
          // torn cable with a live end
          for (let i = 0; i < len; i++) dot(x + Math.round(Math.sin(i * 0.22 + h) * 2), y + i, '#181020');
          const ex = x + Math.round(Math.sin((len - 1) * 0.22 + h) * 2);
          for (const [dx, dy] of [[0, 0], [1, 1], [-1, 1], [0, 2]]) dot(ex + dx, y + len + dy, dy ? '#58e8ff' : '#ffffff');
        },
      };
    case 'industrial':
      return {
        lips: false, every: 2, min: 6, range: 17,
        draw: (dot, x, y, len, h) => {
          if (h % 3 === 0) {
            // dripping coolant
            for (let i = 0; i < len * 0.6; i++) dot(x, y + i, '#70d018');
            for (let dx = -1; dx <= 1; dx++) for (let dy = 0; dy < 3; dy++) dot(x + dx, y + Math.round(len * 0.6) + dy, dy === 0 && dx < 1 ? '#d8ff60' : '#9cf028');
            return;
          }
          for (let i = 0; i < len; i++) {
            const link = i % 5;
            if (link === 0 || link === 3) {
              dot(x, y + i, '#c8d0d8');
              dot(x + 1, y + i, '#7c848c');
            } else if (link < 3) {
              dot(x - 1, y + i, '#a0a8b0');
              dot(x + 2, y + i, '#585c64');
            } else dot(x, y + i, '#7c848c');
          }
        },
      };
    case 'volcano':
      return {
        lips: false, every: 2, min: 5, range: 14,
        draw: (dot, x, y, len) => {
          for (let i = 0; i < len; i++) {
            const w = Math.max(1, Math.round(5 * (1 - i / len)));
            for (let k = 0; k < w; k++) dot(x + k - (w >> 1), y + i, i > len - 3 ? '#ffc838' : i > len - 6 ? '#e85414' : k === 0 ? '#7c4454' : '#30202c');
          }
        },
      };
  }
}
