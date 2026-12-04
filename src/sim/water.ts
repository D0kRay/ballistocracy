import { JUMP_VEL, TILE } from '../config';
import { IN, has, pressed } from '../core/input';
import { T } from '../world/tiles';
import type { Body } from './physics';
import type { Player, Projectile, ProjType } from './types';
import type { World } from './World';

// Water: swimming, breath, drag on everything that flies, and flooding of
// holes blown next to a pool.

export const AIR_MAX = 9; // seconds of breath
export const AIR_LOW = 3; // the warning starts here
const DROWN_EVERY = 1.2; // seconds per lost HP once out of breath
const REFILL = 6; // breath seconds regained per second above water

const SINK = 28; // idle sinking speed
const SWIM_UP = 85;
const SWIM_DOWN = 85;
const ACCEL = 520;

/** is the body deep enough in water to swim? */
export const inWater = (w: World, b: Body): boolean => w.grid.waterAt(b.x + b.w / 2, b.y + b.h * 0.55);
/** is the head under the surface? */
export const headUnder = (w: World, b: Body): boolean => w.grid.waterAt(b.x + b.w / 2, b.y + 3);

export const approach = (v: number, target: number, step: number): number => (v < target ? Math.min(target, v + step) : Math.max(target, v - step));

/** input -> velocity while swimming; also runs in the guest's movement prediction */
export function swim(w: World, p: Player, dt: number, move: number, speed: number, fx: boolean): void {
  const b = p.bits;
  const up = has(b, IN.UP) || has(b, IN.JUMP);
  const down = has(b, IN.DOWN);
  p.vx = move * speed * 0.65;
  p.coyote = 0;
  const target = down ? SWIM_DOWN : up ? -SWIM_UP : SINK;
  // a dive from a height brakes hard, a leap out of the water keeps its momentum
  const rate = p.vy > 150 ? 1400 : p.vy < -150 ? 300 : ACCEL;
  p.vy = approach(p.vy, target, rate * dt);
  if (headUnder(w, p)) return;
  if (pressed(b, p.prev, IN.JUMP) && !down) {
    p.vy = -JUMP_VEL * 0.9; // leap out at the surface
    if (fx) w.sfx('splash', p.x);
  } else if (up && ((move > 0 && p.wallR) || (move < 0 && p.wallL))) p.vy = -160; // scramble up the bank
}

/** breath runs out under water; empty lungs cost health (armour does not help) */
export function breathe(w: World, p: Player, dt: number): void {
  if (!headUnder(w, p)) {
    p.air = Math.min(AIR_MAX, p.air + REFILL * dt);
    p.drownT = 0;
    return;
  }
  const before = p.air;
  p.air = Math.max(0, p.air - dt);
  if (p.air < AIR_LOW && Math.ceil(p.air) !== Math.ceil(before)) w.sfx('beep', p.x);
  if (p.air > 0) return;
  p.drownT -= dt;
  if (p.drownT > 0) return;
  p.drownT = DROWN_EVERY;
  p.hp--;
  w.emit({ k: 'splash', x: p.x + p.w / 2, y: p.y, n: 6 });
  if (p.hp <= 0) {
    w.text(p.x - 14, p.y - 10, 'DROWNED', '#80d0ff');
    w.killPlayer(p);
  } else w.sfx('hurt', p.x);
}

/** splash when a body crosses the surface */
export function splashCheck(w: World, p: Player): void {
  const wet = inWater(w, p);
  if (wet !== p.wet && Math.abs(p.vy) > 40) {
    w.emit({ k: 'splash', x: p.x + p.w / 2, y: p.y + p.h * 0.5, n: 10 });
    w.sfx('splash', p.x);
  }
  p.wet = wet;
}

// ---------------------------------------------------------------- projectiles
/** drag per second: small fast slugs lose speed hardest, as in real water */
const DRAG: Partial<Record<ProjType, number>> = {
  bullet: 5.5, pellet: 7, ebullet: 4.5, rocket: 2.2, missile: 1.8, shell: 2.5, grenade: 3, c4: 3, thrown: 3.5, bomb: 2.5, mortar: 2.5, rock: 2.5,
};
const SLUGS = new Set<ProjType>(['bullet', 'pellet', 'ebullet']);
const MIN_SLUG_SPEED = 60;

/** gravity felt by a falling projectile under water */
export const WATER_GRAVITY = 0.3;

/** slows a projectile that is under water; flames go out, spent bullets vanish */
export function dragProjectile(w: World, pr: Projectile, dt: number): void {
  if (pr.type === 'flame') {
    pr.dead = true;
    w.emit({ k: 'splash', x: pr.x, y: pr.y, n: 2 });
    return;
  }
  const k = Math.exp(-(DRAG[pr.type] ?? 4) * dt);
  pr.vx *= k;
  pr.vy *= k;
  if (SLUGS.has(pr.type) && Math.hypot(pr.vx, pr.vy) < MIN_SLUG_SPEED) pr.dead = true;
}

// ---------------------------------------------------------------- flooding
const FLOW_EVERY = 0.07;
const SPREAD = 9; // how far water creeps sideways from where it fell

/**
 * Cells opened next to water fill up: from above without limit, sideways for a
 * few cells. Water never climbs.
 */
export function updateFlood(w: World, dt: number): void {
  if (!w.flood.length) return;
  w.floodT -= dt;
  if (w.floodT > 0) return;
  w.floodT = FLOW_EVERY;
  const g = w.grid;
  // each cell once: neighbours shared by several new water cells would
  // otherwise be queued again and again and the queue grows exponentially
  const queue = new Set(w.flood);
  w.flood = [];
  const filled: number[] = [];
  for (const i of queue) {
    const x = i % g.w;
    const y = Math.floor(i / g.w);
    if (g.get(x, y) !== T.EMPTY) continue;
    let reach = -1;
    if (g.get(x, y - 1) === T.WATER) reach = SPREAD;
    else {
      for (const nx of [x - 1, x + 1]) {
        if (nx < 0 || nx >= g.w || g.get(nx, y) !== T.WATER) continue;
        reach = Math.max(reach, (w.floodReach.get(y * g.w + nx) ?? SPREAD) - 1);
      }
    }
    if (reach < 0) continue;
    w.floodReach.set(i, reach);
    filled.push(i);
  }
  // fill after looking, so water advances one cell per tick
  for (const i of filled) g.set(i % g.w, Math.floor(i / g.w), T.WATER);
  const next = new Set<number>();
  for (const i of filled) {
    const x = i % g.w;
    const y = Math.floor(i / g.w);
    if (x > 0 && g.get(x - 1, y) === T.EMPTY) next.add(i - 1);
    if (x < g.w - 1 && g.get(x + 1, y) === T.EMPTY) next.add(i + 1);
    if (y < g.h - 1 && g.get(x, y + 1) === T.EMPTY) next.add(i + g.w);
  }
  for (const i of next) w.flood.push(i);
  if (filled.length) w.sfx('splash', (filled[0] % g.w) * TILE);
}
