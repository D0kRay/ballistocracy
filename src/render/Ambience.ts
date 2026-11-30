import Phaser from 'phaser';
import { VIEW_H, VIEW_W } from '../config';
import { PARALLAX_H, type Anchor } from '../gfx/parallax';
import type { Biome, BiomeId } from '../world/biomes';

// Life in the background: birds, aurora, chimney smoke, lava fountains, neon,
// searchlights... Drawn between the parallax layers and scrolling with them.
// Purely cosmetic (Math.random is fine: nothing here touches the simulation).

interface Puff {
  layer: number;
  x: number; // layer coordinates, relative to the scrolled layer
  y: number;
  vx: number;
  vy: number;
  r: number;
  grow: number;
  g: number;
  life: number;
  max: number;
  c: number;
  alpha: number;
}

interface Bird {
  x: number;
  y: number;
  speed: number;
  phase: number;
  c: number;
  size: number;
}

const FLOCKS: Record<BiomeId, { n: number; colors: number[]; size: number }> = {
  jungle: { n: 5, colors: [0xff4030, 0xffd020, 0x30d0ff], size: 3 },
  desert: { n: 3, colors: [0x5c1c14], size: 4 },
  snow: { n: 4, colors: [0xffffff], size: 3 },
  city: { n: 7, colors: [0x180820], size: 2 },
  industrial: { n: 4, colors: [0x14241c], size: 2 },
  volcano: { n: 6, colors: [0x14040c], size: 3 },
};

const S = VIEW_H / PARALLAX_H;
const mod = (v: number, m: number) => ((v % m) + m) % m;

export class Ambience {
  private g: Phaser.GameObjects.Graphics[];
  private puffs: Puff[] = [];
  private birds: Bird[] = [];
  private timers: number[];
  private t = 0;

  constructor(
    scene: Phaser.Scene,
    private biome: Biome,
    private layers: Phaser.GameObjects.TileSprite[],
    private anchors: Anchor[],
    private night: boolean,
  ) {
    this.g = layers.map((l) => scene.add.graphics().setScrollFactor(0).setDepth(l.depth + 0.5));
    this.timers = anchors.map(() => Math.random());
    const f = FLOCKS[biome.id];
    for (let i = 0; i < f.n; i++) {
      this.birds.push({ x: Math.random() * VIEW_W, y: 34 + Math.random() * 70, speed: 12 + Math.random() * 22, phase: Math.random() * 6, c: f.colors[i % f.colors.length], size: f.size });
    }
    // let the smoke columns stand before the first frame is shown
    for (let i = 0; i < 90; i++) this.simulate(1 / 30);
  }

  update(dt: number): void {
    this.simulate(dt);
    for (const g of this.g) g.clear();
    if (this.biome.id === 'snow') this.aurora();
    this.drawBirds();
    for (const a of this.anchors) this.drawAnchor(a);
    for (const p of this.puffs) {
      const [x, y] = this.place(p.layer, p.x, p.y);
      this.g[p.layer].fillStyle(p.c, p.alpha * Math.min(1, (p.life / p.max) * 1.6)).fillCircle(x, y, p.r);
    }
  }

  /** layer coordinates -> screen */
  private place(layer: number, x: number, y: number): [number, number] {
    const l = this.layers[layer];
    // wrap with a margin so wide effects do not pop at the screen edge
    return [Math.round(mod(x * S - l.tilePositionX * l.tileScaleX + 60, VIEW_W) - 60), Math.round(y * S + l.y)];
  }

  private simulate(dt: number): void {
    this.t += dt;
    for (const b of this.birds) {
      b.x += b.speed * dt;
      if (b.x > VIEW_W + 20) {
        b.x = -20;
        b.y = 34 + Math.random() * 70;
      }
    }
    this.anchors.forEach((a, i) => {
      if (a.kind !== 'smoke' && a.kind !== 'erupt') return;
      this.timers[i] -= dt;
      if (this.timers[i] > 0) return;
      const big = a.w === 3;
      if (a.kind === 'smoke') {
        this.timers[i] = 0.28 + Math.random() * 0.25;
        this.puffs.push({ layer: a.layer, x: a.x + (Math.random() - 0.5) * 4, y: a.y, vx: 5 + Math.random() * 6, vy: -(12 + Math.random() * 8), r: big ? 5 : 2.5, grow: big ? 3.5 : 2.2, g: 0, life: 4, max: 4, c: a.color, alpha: 0.6 });
      } else {
        this.timers[i] = 0.05 + Math.random() * (Math.sin(this.t * 0.9 + i) > 0.4 ? 0.05 : 0.5);
        this.puffs.push({ layer: a.layer, x: a.x + (Math.random() - 0.5) * (a.w ?? 20) * 0.7, y: a.y, vx: (Math.random() - 0.5) * 40, vy: -(30 + Math.random() * 55), r: 1 + Math.random() * 1.6, grow: 0, g: 60, life: 1.6, max: 1.6, c: Math.random() < 0.4 ? 0xfff080 : a.color, alpha: 1 });
      }
    });
    for (const p of this.puffs) {
      p.life -= dt;
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.r += p.grow * dt;
    }
    this.puffs = this.puffs.filter((p) => p.life > 0);
  }

  private drawBirds(): void {
    const g = this.g[0];
    const circling = this.biome.id === 'desert';
    for (const b of this.birds) {
      const x = Math.round(circling ? b.x + Math.cos(this.t * 0.8 + b.phase) * 26 : b.x);
      const y = Math.round(b.y + (circling ? Math.sin(this.t * 0.8 + b.phase) * 12 : Math.sin(this.t * 2 + b.phase) * 4));
      // two blocky wings beating up and down
      const beat = circling ? 0.35 : Math.sin(this.t * 11 + b.phase * 3);
      g.fillStyle(b.c, 1).fillRect(x - 1, y, 3, 2);
      for (let i = 1; i <= b.size; i++) {
        const dy = -Math.round(beat * i * 0.8);
        g.fillRect(x - 1 - i * 2, y + dy, 2, 2);
        g.fillRect(x + i * 2, y + dy, 2, 2);
      }
    }
  }

  /** curtains of polar light behind the mountains */
  private aurora(): void {
    const g = this.g[0];
    const strength = this.night ? 1 : 0.55;
    const bands: [number, number, number][] = [[0x40ffb0, 52, 0], [0x50d8ff, 70, 2.1], [0xc070ff, 38, 4.2]];
    for (const [c, base, phase] of bands) {
      for (let x = 0; x < VIEW_W; x += 5) {
        const wave = Math.sin(x * 0.018 + this.t * 0.35 + phase) * 16 + Math.sin(x * 0.047 - this.t * 0.6 + phase) * 8;
        const h = 22 + Math.sin(x * 0.09 + this.t * 1.3 + phase) * 10;
        const y = Math.round(base + wave);
        const a = (0.1 + 0.09 * Math.sin(x * 0.031 + this.t * 0.8 + phase * 2)) * strength;
        g.fillStyle(c, a).fillRect(x, y - h, 5, h);
        g.fillStyle(c, a * 1.8).fillRect(x, y, 5, 3);
        g.fillStyle(c, a * 0.5).fillRect(x, y - h - 12, 5, 12);
      }
    }
  }

  private drawAnchor(a: Anchor): void {
    const g = this.g[a.layer];
    const [x, y] = this.place(a.layer, a.x, a.y);
    const w = (a.w ?? 8) * S;
    const h = (a.h ?? 8) * S;
    const seed = a.x * 0.37;
    switch (a.kind) {
      case 'blink':
        if (Math.sin(this.t * 3 + seed) < 0.1) return;
        g.fillStyle(a.color, 0.3).fillCircle(x, y, 5);
        g.fillStyle(a.color, 1).fillRect(x - 1, y - 1, 3, 3);
        break;
      case 'neon': {
        // steady with an occasional stutter
        const off = Math.sin(this.t * 1.7 + seed) > 0.92 && Math.floor(this.t * 18) % 2 === 0;
        if (off) g.fillStyle(0x100818, 0.75).fillRect(x, y, w, h);
        else g.fillStyle(a.color, 0.14 + 0.05 * Math.sin(this.t * 5 + seed)).fillRect(x - 5, y - 5, w + 10, h + 10);
        break;
      }
      case 'search': {
        const ang = -Math.PI / 2 + Math.sin(this.t * 0.45 + seed) * 0.6;
        for (const [spread, alpha] of [[0.1, 0.07], [0.045, 0.09]]) {
          g.fillStyle(a.color, alpha).fillTriangle(x, y, x + Math.cos(ang - spread) * 220, y + Math.sin(ang - spread) * 220, x + Math.cos(ang + spread) * 220, y + Math.sin(ang + spread) * 220);
        }
        break;
      }
      case 'dust': {
        const sway = Math.sin(this.t * 0.5 + seed) * 22;
        for (let i = 0; i < 12; i++) {
          const rw = 3 + i * 1.4;
          const ox = Math.sin(this.t * 7 - i * 0.7 + seed) * rw * 0.6;
          g.fillStyle(a.color, 0.4 - i * 0.025).fillRect(x + sway * (i / 12) + ox - rw / 2, y - i * 4, rw, 2);
        }
        break;
      }
      case 'glow': {
        const k = 0.5 + 0.5 * Math.sin(this.t * 2.2 + seed);
        g.fillStyle(a.color, 0.08 + 0.1 * k).fillEllipse(x, y, w, h);
        g.fillStyle(a.color, 0.1 + 0.12 * k).fillEllipse(x, y, w * 0.55, h * 0.55);
        break;
      }
      case 'erupt': {
        const k = 0.5 + 0.5 * Math.sin(this.t * 3 + seed);
        g.fillStyle(a.color, 0.14 + 0.14 * k).fillCircle(x, y, w * (0.6 + 0.25 * k));
        g.fillStyle(0xfff0a0, 0.25 + 0.2 * k).fillEllipse(x, y, w, w * 0.25);
        break;
      }
      default:
        break;
    }
  }
}
