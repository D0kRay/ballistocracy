import Phaser from 'phaser';
import { Rng } from '../core/rng';

// Effect textures: banded glow for additive lights, chunky fireball animation,
// alert bubbles and the friendly extraction helicopter.

function tex(scene: Phaser.Scene, key: string, w: number, h: number, frames: number, draw: (c: CanvasRenderingContext2D, f: number, ox: number) => void): void {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const t = scene.textures.createCanvas(key, w * frames, h)!;
  const c = t.getContext();
  for (let f = 0; f < frames; f++) draw(c, f, f * w);
  for (let i = 0; i < frames; i++) t.add(i, 0, i * w, 0, w, h);
  t.refresh();
}

const OUT = '#120c10';
export const BOOM_SIZE = 80;
export const BOOM_FRAMES = 12;

export function makeFx(scene: Phaser.Scene): void {
  // stepped radial glow (pixel-art friendly light)
  tex(scene, 'glow', 64, 64, 1, (c) => {
    const bands = [0.06, 0.12, 0.2, 0.32, 0.5];
    for (let y = 0; y < 64; y++)
      for (let x = 0; x < 64; x++) {
        const d = Math.hypot(x - 31.5, y - 31.5) / 32;
        if (d >= 1) continue;
        const i = Math.min(bands.length - 1, Math.floor((1 - d) * bands.length));
        c.fillStyle = `rgba(255,255,255,${bands[i]})`;
        c.fillRect(x, y, 1, 1);
      }
  });

  // explosion: a cluster of round fireballs that cool into grey smoke puffs
  tex(scene, 'boomfx', BOOM_SIZE, BOOM_SIZE, BOOM_FRAMES, (c, f, ox) => {
    const rng = new Rng(41);
    const t = f / (BOOM_FRAMES - 1);
    const mid = BOOM_SIZE / 2;
    // chunky 2px blocks
    const disc = (cx: number, cy: number, r: number, col: string) => {
      c.fillStyle = col;
      for (let y = -r; y <= r; y += 2) {
        const half = Math.round(Math.sqrt(Math.max(0, r * r - y * y)) / 2) * 2;
        if (half <= 0) continue;
        const x0 = Math.max(0, Math.round((cx - half) / 2) * 2);
        const x1 = Math.min(BOOM_SIZE, Math.round((cx + half) / 2) * 2);
        const yy = Math.round((cy + y) / 2) * 2;
        if (yy >= 0 && yy < BOOM_SIZE && x1 > x0) c.fillRect(ox + x0, yy, x1 - x0, 2);
      }
    };
    const grow = 1 - (1 - t) * (1 - t);
    const balls = Array.from({ length: 13 }, (_, i) => {
      const a = (i / 12) * Math.PI * 2 + rng.range(-0.3, 0.3);
      const dist = i === 12 ? 0 : rng.range(0.35, 1);
      const size = i === 12 ? 20 : rng.range(9, 15);
      const cool = rng.range(0, 0.32); // how early this ball turns to smoke
      const heat = 1.25 - t * 1.5 - cool + (i === 12 ? 0.12 : 0);
      const fade = t > 0.65 ? 1 - ((t - 0.65) / 0.35) * rng.range(0.55, 0.95) : 1;
      return {
        x: mid + Math.cos(a) * dist * 24 * (0.35 + grow * 0.65),
        y: mid + Math.sin(a) * dist * 22 * (0.35 + grow * 0.65) - t * t * 10,
        r: size * (0.5 + Math.min(1, t * 2.4) * 0.5) * fade,
        heat,
      };
    });
    if (f === 0) {
      disc(mid, mid, 22, '#ffd040');
      disc(mid, mid, 18, '#fff8b0');
      disc(mid, mid, 12, '#ffffff');
      return;
    }
    // smoke behind, hottest in front
    for (const b of balls.sort((p, q) => p.heat - q.heat)) {
      if (b.r < 2) continue;
      if (b.heat > 0.28) {
        disc(b.x, b.y, b.r, b.heat > 0.55 ? '#d83808' : '#8c2410');
        disc(b.x - 1, b.y - 1, b.r * 0.84, b.heat > 0.55 ? '#ff7410' : '#d85010');
        disc(b.x - b.r * 0.18, b.y - b.r * 0.2, b.r * 0.6, b.heat > 0.55 ? '#ffb81c' : '#ff8c18');
        if (b.heat > 0.55) disc(b.x - b.r * 0.28, b.y - b.r * 0.3, b.r * 0.34, '#ffec60');
        if (b.heat > 0.9) disc(b.x - b.r * 0.3, b.y - b.r * 0.32, b.r * 0.16, '#ffffff');
      } else {
        disc(b.x, b.y, b.r, '#4a4448');
        disc(b.x - 1, b.y - 1, b.r * 0.82, '#757076');
        disc(b.x - b.r * 0.25, b.y - b.r * 0.28, b.r * 0.46, '#a8a2a6');
        if (b.heat > 0.1) disc(b.x + b.r * 0.2, b.y + b.r * 0.3, b.r * 0.3, '#c85418'); // glowing belly
      }
    }
  });

  // flame streak flung out of a blast (points right)
  tex(scene, 'streak', 40, 9, 1, (c) => {
    for (let x = 0; x < 40; x++) {
      const k = x / 39;
      const h = Math.max(1, Math.round(k * k * 9));
      const band = (hh: number, col: string) => {
        if (hh < 1) return;
        c.fillStyle = col;
        c.fillRect(x, 4 - Math.floor(hh / 2), 1, hh);
      };
      const tip = x > 36 ? (x - 36) * 2 : 0;
      band(h - tip, k > 0.35 ? '#ff7c10' : '#c83c08');
      if (k > 0.45) band(h - 3 - tip, '#ffc020');
      if (k > 0.65) band(h - 6 - tip, '#fff8a0');
    }
  });

  // alert / lost bubbles
  tex(scene, 'bubble', 11, 13, 2, (c, f, ox) => {
    c.fillStyle = OUT;
    c.fillRect(ox + 1, 0, 9, 10);
    c.fillRect(ox, 1, 11, 8);
    c.fillRect(ox + 3, 10, 3, 2);
    c.fillRect(ox + 3, 12, 1, 1);
    c.fillStyle = '#ffffff';
    c.fillRect(ox + 2, 1, 7, 8);
    c.fillRect(ox + 1, 2, 9, 6);
    c.fillRect(ox + 4, 9, 1, 2);
    c.fillStyle = f === 0 ? '#e02020' : '#3060c0';
    if (f === 0) {
      c.fillRect(ox + 5, 2, 1, 4);
      c.fillRect(ox + 5, 7, 1, 1);
    } else {
      c.fillRect(ox + 4, 2, 3, 1);
      c.fillRect(ox + 6, 3, 1, 2);
      c.fillRect(ox + 5, 5, 1, 1);
      c.fillRect(ox + 5, 7, 1, 1);
    }
  });

  // friendly extraction helicopter (faces left), 2 rotor frames
  tex(scene, 'chopper', 96, 38, 2, (c, f, ox) => {
    const body = '#5c6a2c';
    const hi = '#8a9a44';
    const mid = '#4a5622';
    const lo = '#2e3814';
    const metal = '#34343a';
    const R = (x: number, y: number, w: number, h: number, col: string) => {
      c.fillStyle = col;
      c.fillRect(ox + x, y, w, h);
    };
    // main rotor and mast
    if (f === 0) { R(2, 2, 76, 2, '#1c1c20'); R(2, 2, 18, 1, '#9a9aa0'); R(60, 2, 18, 1, '#6a6a72'); }
    else { R(20, 2, 40, 2, '#1c1c20'); R(30, 1, 20, 1, '#6a6a72'); }
    R(37, 4, 6, 3, OUT); R(39, 0, 2, 7, metal); R(35, 4, 10, 1, '#8a8a92');
    // engine housing with intake and exhaust
    R(28, 6, 28, 8, OUT); R(29, 7, 26, 6, mid); R(29, 7, 26, 1, hi);
    for (let x = 33; x < 44; x += 3) R(x, 9, 2, 3, OUT);
    R(54, 8, 7, 4, OUT); R(55, 9, 5, 2, '#6a5a50');
    // tail boom
    R(52, 14, 36, 8, OUT); R(53, 15, 34, 6, body); R(53, 15, 34, 1, hi); R(53, 19, 34, 2, lo);
    for (let x = 60; x < 84; x += 8) R(x, 16, 1, 3, mid);
    // tail fin, stabiliser and tail rotor
    R(80, 5, 12, 17, OUT); R(82, 6, 8, 15, body); R(82, 6, 8, 1, hi); R(88, 6, 2, 15, lo);
    R(72, 20, 10, 4, OUT); R(73, 21, 8, 2, mid);
    R(86, 9, 3, 3, metal);
    if (f === 0) R(87, 1, 2, 20, '#1c1c20');
    else { R(78, 10, 18, 2, '#1c1c20'); }
    // cabin: rounded nose to the left
    R(10, 11, 48, 20, OUT); R(7, 15, 4, 14, OUT); R(5, 18, 3, 9, OUT);
    R(11, 12, 46, 18, body); R(8, 16, 3, 12, body); R(6, 19, 2, 7, body);
    R(11, 12, 46, 2, hi); R(8, 25, 49, 2, mid); R(11, 27, 46, 3, lo);
    // cockpit glazing with frames
    R(9, 15, 14, 9, OUT); R(10, 16, 12, 7, '#1c3844'); R(11, 16, 5, 3, '#6ab8d0'); R(11, 16, 2, 2, '#d8f8ff'); R(17, 15, 1, 9, mid);
    R(7, 25, 6, 3, OUT); R(8, 26, 4, 1, '#6ab8d0');
    // open side door with a gunner and pintle gun
    R(26, 15, 16, 13, OUT); R(27, 16, 14, 11, '#181c10');
    R(31, 18, 5, 4, '#d8955e'); R(31, 17, 5, 2, '#38461c'); R(30, 22, 7, 5, '#46521e'); R(34, 19, 1, 1, OUT);
    R(22, 23, 14, 2, metal); R(22, 23, 14, 1, '#8a8a92'); R(33, 25, 2, 3, metal);
    R(42, 15, 4, 13, mid); R(43, 16, 1, 11, hi);
    // white star, panel lines and rivets
    R(50, 17, 3, 7, '#f0f0e0'); R(48, 19, 7, 3, '#f0f0e0'); R(51, 20, 1, 1, '#38461c');
    for (let x = 13; x < 56; x += 4) R(x, 13, 1, 1, lo);
    R(24, 14, 1, 14, mid); R(47, 14, 1, 14, mid);
    // rocket pod
    R(44, 27, 14, 6, OUT); R(45, 28, 12, 4, metal); R(45, 28, 12, 1, '#7a7a82'); R(45, 29, 2, 2, '#d04020');
    // skids
    R(8, 35, 52, 2, '#1c1c20'); R(6, 33, 3, 3, '#1c1c20'); R(17, 30, 2, 5, metal); R(45, 33, 2, 2, metal); R(55, 30, 2, 5, metal);
  });
}

/** 3x5 pixel letters for vehicle lettering */
const LETTERS: Record<string, string[]> = {
  I: ['###', '.#.', '.#.', '.#.', '###'],
  L: ['#..', '#..', '#..', '#..', '###'],
  T: ['###', '.#.', '.#.', '.#.', '.#.'],
};

/** ILTI wagon: red station wagon. Frames 0-1 face right, 2-3 face left (own frames so the lettering stays readable); plus its hood minigun */
export function makeWagon(scene: Phaser.Scene): void {
  const W = 52;
  tex(scene, 'wagon', W, 26, 4, (c, f, ox) => {
    const left = f >= 2;
    const spin = f % 2;
    // draw in "facing right" coordinates, mirrored for the left frames
    const R = (x: number, y: number, w: number, h: number, col: string) => {
      c.fillStyle = col;
      c.fillRect(ox + (left ? W - x - w : x), y, w, h);
    };
    const clear = (x: number, y: number, w: number, h: number) => c.clearRect(ox + (left ? W - x - w : x), y, w, h);
    const red = '#c81c1c';
    const lt = '#f04a3a';
    const dk = '#861010';
    const glass = 'rgba(150,210,240,0.45)';
    // long roof of the combi (rear) down to the windshield
    R(5, 2, 31, 2, OUT); R(3, 3, 3, 12, OUT); R(36, 3, 2, 2, OUT);
    for (let i = 0; i < 6; i++) R(37 + i, 4 + i, 2, 1, OUT); // windshield slope
    R(6, 4, 30, 1, lt);
    R(6, 2, 28, 1, '#3a3a40'); // roof rails
    // body
    R(1, 10, 50, 11, OUT);
    R(2, 11, 48, 9, red);
    R(2, 11, 48, 1, lt);
    R(2, 18, 48, 2, dk);
    R(43, 10, 7, 2, lt); // hood
    // windows (see-through so the driver shows)
    R(4, 5, 34, 6, OUT);
    clear(5, 5, 33, 5);
    R(5, 5, 8, 5, glass); R(14, 5, 10, 5, glass); R(25, 5, 10, 5, glass);
    for (let i = 0; i < 5; i++) R(35 + i, 5 + i, 1, 1, glass);
    R(13, 5, 1, 6, red); R(24, 5, 1, 6, red); R(35, 5, 1, 6, red); // pillars
    clear(36, 5, 3, 1);
    // rear door line, front door line + handle
    R(14, 11, 1, 7, dk); R(36, 11, 1, 7, dk); R(33, 12, 2, 1, '#e0e0e0');
    // lights and bumpers
    R(49, 12, 2, 3, '#ffe880'); R(1, 11, 2, 3, '#ff3020');
    R(0, 18, 4, 2, '#b8b8c0'); R(48, 18, 4, 2, '#b8b8c0');
    // round wheels in arches
    for (const wx of [11, 41]) {
      R(wx - 6, 16, 13, 3, OUT);
      R(wx - 3, 17, 7, 9, OUT); R(wx - 5, 19, 11, 5, OUT); R(wx - 4, 18, 9, 7, OUT);
      R(wx - 2, 18, 5, 7, '#242428'); R(wx - 4, 20, 9, 3, '#242428'); R(wx - 3, 19, 7, 5, '#242428');
      R(wx - 1, 20, 3, 3, '#9a9aa4');
      if (spin) R(wx, 18, 1, 7, '#45454c');
      else R(wx - 4, 21, 9, 1, '#45454c');
      R(wx, 21, 1, 1, '#2a2a30');
    }
    // company lettering ILTI, always readable, centred between the door lines
    c.fillStyle = '#ffffff';
    let lx = 17;
    for (const ch of 'ILTI') {
      const g = LETTERS[ch];
      for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) if (g[y][x] === '#') c.fillRect(ox + lx + x, 12 + y, 1, 1);
      lx += 4;
    }
  });
  // hood minigun, pivot on the left end
  tex(scene, 'wagongun', 18, 7, 1, (c) => {
    const R = (x: number, y: number, w: number, h: number, col: string) => {
      c.fillStyle = col;
      c.fillRect(x, y, w, h);
    };
    R(0, 1, 7, 6, OUT); R(1, 2, 5, 4, '#4a4a52');
    R(6, 1, 12, 5, OUT); R(7, 2, 11, 1, '#9a9aa4'); R(7, 4, 11, 1, '#6a6a74'); R(7, 3, 11, 1, '#2a2a30');
    R(15, 1, 2, 5, '#3a3a40');
  });
}

export function makeVehicles(scene: Phaser.Scene): void {
  makeWagon(scene);
  // military truck (faces right, open cargo bed at the back), 2 frames for wheels
  tex(scene, 'truck', 66, 32, 2, (c, f, ox) => {
    const R = (x: number, y: number, w: number, h: number, col: string) => {
      c.fillStyle = col;
      c.fillRect(ox + x, y, w, h);
    };
    const body = '#5a6a3a';
    // bed
    R(1, 11, 40, 14, OUT); R(2, 12, 38, 12, body); R(2, 12, 38, 2, '#7a8a52'); R(2, 21, 38, 3, '#3a4626');
    for (let x = 6; x < 40; x += 8) R(x, 14, 1, 7, '#3a4626');
    R(1, 6, 2, 6, OUT); R(39, 6, 2, 6, OUT); R(1, 6, 40, 2, OUT); // bed rails
    // cab
    R(41, 4, 22, 21, OUT); R(42, 5, 20, 19, body); R(42, 5, 20, 2, '#7a8a52');
    R(50, 7, 11, 7, OUT); R(51, 8, 9, 5, '#7ad0f0'); R(52, 8, 3, 2, '#e0f8ff');
    R(60, 16, 4, 4, '#f0e080'); // headlight
    R(43, 15, 6, 3, '#f0f0e0'); R(45, 14, 2, 5, '#f0f0e0'); // star
    R(0, 24, 66, 3, OUT);
    // wheels
    for (const wx of [10, 30, 52]) {
      R(wx - 5, 23, 11, 9, OUT);
      R(wx - 4, 24, 9, 7, '#2a2a2a');
      R(wx - 1, 26 + (f ? 1 : 0), 3, 2, '#7a7a7a');
    }
    // exhaust
    R(41, 0, 2, 5, '#3a3a3a');
  });
  // cargo plane (faces right) with rear ramp lowered on the left
  tex(scene, 'plane', 132, 48, 2, (c, f, ox) => {
    const R = (x: number, y: number, w: number, h: number, col: string) => {
      c.fillStyle = col;
      c.fillRect(ox + x, y, w, h);
    };
    const body = '#6a7480';
    const lt = '#8a949e';
    const dk = '#4a525c';
    // tail fin
    R(10, 2, 18, 22, OUT); R(12, 4, 14, 18, body); R(12, 4, 14, 2, lt);
    R(14, 8, 8, 4, '#c03020');
    // fuselage
    R(14, 16, 110, 20, OUT); R(15, 17, 108, 18, body); R(15, 17, 108, 3, lt); R(15, 31, 108, 4, dk);
    R(118, 20, 10, 12, OUT); R(119, 21, 8, 10, body); // nose
    R(112, 20, 9, 6, OUT); R(113, 21, 7, 4, '#7ad0f0');
    for (let x = 40; x < 105; x += 10) R(x, 22, 4, 4, '#2a3038');
    // wing + engines
    R(54, 12, 40, 6, OUT); R(55, 13, 38, 4, dk);
    for (const ex of [62, 82]) {
      R(ex, 6, 12, 8, OUT); R(ex + 1, 7, 10, 6, '#3a3e44');
      R(ex + 10, 5 + f * 2, 2, 10 - f * 4, '#c8c8c8'); // spinning prop
    }
    // star roundel
    R(30, 22, 10, 10, OUT); R(31, 23, 8, 8, '#f0f0e0'); R(33, 25, 4, 4, '#3a5a8a');
    // ramp down to the ground (left)
    for (let i = 0; i < 12; i++) R(4 + i, 36 + Math.floor((12 - i) / 1.2) - 10, 1, 1 + Math.floor((12 - i) / 1.2), dk);
    R(2, 44, 16, 2, OUT);
    // landing gear
    R(48, 35, 3, 9, OUT); R(46, 42, 8, 6, '#1a1a1a');
    R(104, 35, 3, 9, OUT); R(102, 42, 8, 6, '#1a1a1a');
  });
}
