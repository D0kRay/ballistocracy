import Phaser from 'phaser';
import { Rng } from '../core/rng';
import type { Biome } from '../world/biomes';
import { PARALLAX_H, PARALLAX_W, SCAPES, blob, wrap, type Anchor, type Brush } from './scapes';

// Background layers are painted on canvases at 384x216 as hard-edged silhouettes,
// every layer a step darker than the one behind it.

// painted at a fixed design size and scaled to the view by the renderer
export { PARALLAX_H, PARALLAX_W, type Anchor };
const W = PARALLAX_W;
const H = PARALLAX_H;

function mk(scene: Phaser.Scene, key: string, draw: (c: CanvasRenderingContext2D) => void): void {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const tex = scene.textures.createCanvas(key, W, H)!;
  draw(tex.getContext());
  tex.refresh();
}

function lerpColor(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (s: number) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
  return '#' + [ch(16), ch(8), ch(0)].map((v) => v.toString(16).padStart(2, '0')).join('');
}

/** dithered haze band rising from the bottom of a layer */
function fog(c: CanvasRenderingContext2D, col: string, from: number, alpha: number): void {
  const steps = 6;
  for (let i = 0; i < steps; i++) {
    const y0 = from + ((H - from) * i) / steps;
    c.globalAlpha = (alpha * (i + 1)) / steps;
    c.fillStyle = col;
    c.fillRect(0, Math.round(y0), W, Math.ceil((H - from) / steps) + 1);
  }
  c.globalAlpha = 1;
}

function paintSky(c: CanvasRenderingContext2D, b: Biome, rng: Rng, night: boolean): void {
  // banded gradient with dithered seams (very 80s)
  const bands = 10;
  for (let i = 0; i < bands; i++) {
    c.fillStyle = lerpColor(b.skyTop, b.skyBottom, i / (bands - 1));
    c.fillRect(0, Math.floor((i * H) / bands), W, Math.ceil(H / bands) + 1);
    if (i > 0) {
      c.fillStyle = lerpColor(b.skyTop, b.skyBottom, (i - 1) / (bands - 1));
      const y = Math.floor((i * H) / bands);
      for (let x = (i % 2) * 2; x < W; x += 4) c.fillRect(x, y, 2, 1);
      for (let x = ((i + 1) % 2) * 2; x < W; x += 8) c.fillRect(x, y + 2, 2, 1);
    }
  }
  if (b.sun) {
    const sx = W * 0.72;
    const sy = H * 0.32;
    // stepped halo rings around a crisp disc
    c.fillStyle = b.sun;
    const rings = b.id === 'desert' ? [[52, 0.1], [38, 0.16], [28, 0.28]] : [[34, 0.12], [25, 0.2]];
    for (const [r, a] of rings) {
      c.globalAlpha = a;
      blob(c, sx, sy, r, r);
    }
    c.globalAlpha = 1;
    blob(c, sx, sy, b.id === 'desert' ? 21 : 17, b.id === 'desert' ? 21 : 17);
  }
  if (b.id === 'snow' || b.id === 'city' || night) {
    c.fillStyle = '#ffffff';
    for (let i = 0; i < 60; i++) c.fillRect(rng.int(0, W), rng.int(0, H * 0.5), 1, 1);
  }
  // blocky cloud banks
  c.fillStyle = b.cloud;
  c.globalAlpha = 0.5;
  for (let i = 0; i < 5; i++) {
    const cx = rng.int(0, W);
    const cy = rng.int(40, 112);
    const s = rng.int(8, 16);
    wrap((dx) => {
      for (let k = 0; k < 5; k++) blob(c, cx + dx + k * s, cy - (k % 2) * s * 0.5 - (k === 2 ? s * 0.4 : 0), s, s * 0.7);
    });
  }
  c.globalAlpha = 1;
  if (b.id === 'industrial' || b.id === 'city') {
    // long smog / dusk streaks
    for (let i = 0; i < 14; i++) {
      c.fillStyle = i % 2 ? b.cloud : b.skyBottom;
      c.globalAlpha = 0.35;
      const x = rng.int(0, W);
      const y = rng.int(24, 120);
      const w = rng.int(40, 130);
      wrap((dx) => c.fillRect(x + dx, y, w, rng.int(1, 3) * 2));
    }
    c.globalAlpha = 1;
  }
  if (b.id === 'volcano') {
    // ash clouds lit from below
    for (let i = 0; i < 16; i++) {
      const x = rng.int(0, W);
      const y = rng.int(6, 58);
      const r = rng.int(14, 30);
      wrap((dx) => {
        c.fillStyle = '#c83c18';
        blob(c, x + dx, y + 4, r, r * 0.42);
        c.fillStyle = i % 2 ? '#2c0c20' : '#481430';
        blob(c, x + dx, y, r, r * 0.42);
      });
    }
    fog(c, '#ff9820', H * 0.4, 0.5);
  }
}

/**
 * Paints sky + three silhouette layers. Spots that should move (smoke, blinking
 * lights, lava) are collected in `anchors`.
 */
export function makeParallax(scene: Phaser.Scene, b: Biome, seed = 0, night = false, anchors: Anchor[] = []): string[] {
  const rng = new Rng(b.id.length * 1337 + b.name.charCodeAt(0) + seed * 7919);
  const keys = [`bg0_${b.id}`, `bg1_${b.id}`, `bg2_${b.id}`, `bg3_${b.id}`];
  mk(scene, keys[0], (c) => paintSky(c, b, rng, night));

  // far and mid layers fade into the horizon colour; the near layer stays solid
  const layers = [
    { col: lerpColor(b.far, b.skyBottom, 0.18), from: 0.55, haze: 0.35 },
    { col: lerpColor(b.mid, b.skyBottom, 0.08), from: 0.74, haze: 0.28 },
    { col: b.near, from: 1, haze: 0 },
  ];
  layers.forEach((l, i) => {
    const layer = i + 1;
    mk(scene, keys[layer], (c) => {
      c.fillStyle = l.col;
      const brush: Brush = { c, rng, col: l.col, night, anchor: (a) => anchors.push({ ...a, layer }) };
      SCAPES[b.id][i](brush);
      if (!l.haze) return;
      c.save();
      c.globalCompositeOperation = 'source-atop';
      fog(c, b.skyBottom, H * l.from, l.haze);
      c.restore();
    });
  });
  return keys;
}
