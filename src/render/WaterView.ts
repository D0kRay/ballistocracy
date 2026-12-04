import Phaser from 'phaser';
import { TILE, VIEW_H, VIEW_W } from '../config';
import { hash2 } from '../core/rng';
import type { BiomeId } from '../world/biomes';
import type { Grid } from '../world/Grid';
import { T, isSolid } from '../world/tiles';

// Water is drawn every frame over whatever swims in it: a translucent body that
// darkens with depth, a rolling surface, light shafts, weeds and bubbles.

interface Tone {
  top: number;
  deep: number;
  foam: number;
  weed: number;
}

const TONES: Record<BiomeId, Tone> = {
  jungle: { top: 0x28b4c8, deep: 0x0c5878, foam: 0xd0fcff, weed: 0x2c8c34 },
  desert: { top: 0x20c4bc, deep: 0x0c6c7c, foam: 0xe0fff4, weed: 0x5c9c2c },
  snow: { top: 0x4ca4ec, deep: 0x143c94, foam: 0xffffff, weed: 0x3c7c8c },
  city: { top: 0x3c8cb4, deep: 0x1c2c5c, foam: 0xb8e4f4, weed: 0x4c6c3c },
  industrial: { top: 0x2cac94, deep: 0x0c4c44, foam: 0xc8ffe4, weed: 0x6c8c24 },
  volcano: { top: 0x3c7cc4, deep: 0x1c1c54, foam: 0xffd8b8, weed: 0x8c4c34 },
};

export class WaterView {
  private weeds: Phaser.GameObjects.Graphics;
  private body: Phaser.GameObjects.Graphics;
  private bubbles: { x: number; y: number; v: number; r: number }[] = [];
  private tone: Tone;

  constructor(scene: Phaser.Scene, private grid: Grid, biome: BiomeId) {
    // weeds stand behind the swimmers, the water itself lies over them
    this.weeds = scene.add.graphics().setDepth(3);
    this.body = scene.add.graphics().setDepth(16.5);
    this.tone = TONES[biome];
  }

  /** a puff of air bubbles that rise to the surface */
  bubble(x: number, y: number, n: number, spread = 6): void {
    for (let i = 0; i < n && this.bubbles.length < 240; i++) {
      this.bubbles.push({ x: x + (Math.random() - 0.5) * spread, y: y + (Math.random() - 0.5) * spread, v: 18 + Math.random() * 30, r: Math.random() < 0.25 ? 2 : 1 });
    }
  }

  draw(camX: number, camY: number, time: number, dt: number): void {
    const g = this.grid;
    const body = this.body;
    const weeds = this.weeds;
    const t = this.tone;
    body.clear();
    weeds.clear();
    const x0 = Math.max(0, Math.floor(camX / TILE) - 1);
    const x1 = Math.min(g.w - 1, Math.ceil((camX + VIEW_W) / TILE) + 1);
    const y0 = Math.max(0, Math.floor(camY / TILE) - 1);
    const y1 = Math.min(g.h - 1, Math.ceil((camY + VIEW_H) / TILE) + 1);
    const glints: number[] = [];
    const deepColor = t.deep;
    const deepAlpha = 0.58;
    for (let tx = x0; tx <= x1; tx++) {
      const px = tx * TILE;
      // depth runs down the column; cells 5+ deep share one colour and are drawn as one rect
      let depth = -1;
      let run = -1;
      const flush = (end: number) => {
        if (run >= 0) body.fillStyle(deepColor, deepAlpha).fillRect(px, run * TILE, TILE, (end - run) * TILE);
        run = -1;
      };
      for (let ty = y0; ty <= y1; ty++) {
        if (g.get(tx, ty) !== T.WATER) {
          flush(ty);
          depth = -1;
          continue;
        }
        const py = ty * TILE;
        if (depth < 0) {
          depth = 0;
          while (depth < 6 && g.get(tx, ty - depth - 1) === T.WATER) depth++;
        } else depth = Math.min(6, depth + 1);
        const h = hash2(tx * 13 + 7, ty * 29 + 3);
        // drifting glints (drawn over the water body afterwards)
        const gx = (h + Math.floor(time * 6)) % 48;
        if (gx < TILE - 4) glints.push(px + gx, py + 5 + (h % 9));
        if (depth >= 5) {
          if (run < 0) run = ty;
        } else {
          flush(ty);
          this.cell(px, py, depth, !isSolid(g.get(tx, ty - 1)), time);
        }
        // weeds swaying on the bed
        if (isSolid(g.get(tx, ty + 1)) && h % 3 !== 0) {
          const len = 6 + (h % (depth > 0 ? 14 : 7));
          const root = px + 2 + (h % 11);
          for (let i = 0; i < len; i += 2) {
            const sway = Math.round(Math.sin(time * 1.6 + i * 0.35 + h) * (i / len) * 3);
            weeds.fillStyle(t.weed, 1).fillRect(root + sway, py + TILE - i - 2, 2, 2);
            if (i % 6 === 2) weeds.fillRect(root + sway + (i % 12 === 2 ? 2 : -2), py + TILE - i - 3, 2, 2);
          }
        }
        // the odd bubble from the bed
        if (h % 5 === 0 && Math.random() < 0.004) this.bubble(px + 8, py + 12, 1);
      }
      flush(y1 + 1);
    }
    if (glints.length) body.fillStyle(t.foam, 0.4);
    for (let i = 0; i < glints.length; i += 2) body.fillRect(glints[i], glints[i + 1], 4, 1);
    for (const b of this.bubbles) {
      b.y -= b.v * dt;
      b.x += Math.sin(time * 6 + b.y * 0.2) * 8 * dt;
      if (!g.waterAt(b.x, b.y - 2)) {
        b.v = -1;
        continue;
      }
      body.fillStyle(t.foam, 0.8).fillRect(Math.round(b.x), Math.round(b.y), b.r, b.r);
    }
    this.bubbles = this.bubbles.filter((b) => b.v > 0);
  }

  /** one water cell less than 5 deep: surface waves or plain body, plus light shafts */
  private cell(px: number, py: number, depth: number, open: boolean, time: number): void {
    const body = this.body;
    const t = this.tone;
    const surface = depth === 0 && open;
    const deep = Math.min(1, depth / 5);
    const color = mix(t.top, t.deep, deep);
    const alpha = 0.42 + deep * 0.16;
    if (surface) {
      // rolling surface in 2px steps
      for (let i = 0; i < TILE; i += 2) {
        const wave = Math.round(3 + Math.sin((px + i) * 0.11 + time * 3) * 1.4 + Math.sin((px + i) * 0.043 - time * 1.7) * 1.2);
        body.fillStyle(color, alpha).fillRect(px + i, py + wave, 2, TILE - wave);
        body.fillStyle(t.foam, 0.9).fillRect(px + i, py + wave, 2, 1);
        body.fillStyle(t.foam, 0.35).fillRect(px + i, py + wave + 1, 2, 2);
      }
    } else body.fillStyle(color, alpha).fillRect(px, py, TILE, TILE);
    // slanted shafts of light near the surface
    if (depth < 3) {
      const phase = Math.sin((px + depth * 9) * 0.05 + time * 0.9);
      if (phase > 0.55) body.fillStyle(t.foam, (phase - 0.55) * 0.35 * (1 - depth / 3)).fillRect(px + 4 + depth * 2, py + 3, 4, TILE - 3);
    }
  }

  get foam(): number {
    return this.tone.foam;
  }
}

function mix(a: number, b: number, t: number): number {
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
