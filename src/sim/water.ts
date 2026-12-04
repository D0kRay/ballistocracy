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
const FLOW_EVERY = 0.05;
const SPLASH_EVERY = 0.4;
const BODY_LIMIT = 4000; // cells searched to find the surface of a body of water
const DRAIN_REACH = 10; // a puddle runs towards a drop this many cells away

interface WaterBody {
  /** highest row of the body */
  top: number;
  /** its cells in that row that sit at a row end (water leaves from there) */
  tops: number[];
}

/**
 * Water that a blast set free flows like a liquid with a fixed amount of
 * cells: it falls first, slides off ledges, and the weight of the water above
 * pushes it out sideways (also through tunnels), taking it from the top of the
 * body so the surface sinks evenly. A pool blown open drains, water never
 * hangs in the air, and what falls out of the level bottom is gone. Water at
 * rest is not touched: only cells next to a change (w.flood) are looked at.
 */
export function updateFlood(w: World, dt: number): void {
  if (!w.flood.length) return;
  w.floodT -= dt;
  if (w.floodT > 0) return;
  w.floodT = FLOW_EVERY;
  const g = w.grid;
  const W = g.w;
  const N = g.tiles.length;
  const water = (i: number) => i >= 0 && i < N && g.tiles[i] === T.WATER;
  const empty = (x: number, y: number) => g.inBounds(x, y) && g.tiles[y * W + x] === T.EMPTY;
  /** water dropped here keeps falling (air, a stream already falling, or out of the level) */
  const open = (x: number, y: number): boolean =>
    y >= g.h || empty(x, y) || (water(y * W + x) && x >= 0 && x < W && (y + 1 >= g.h || empty(x, y + 1)));

  // the queued cells and their neighbours, each once, bottom row first
  const seen = new Set<number>();
  for (const i of w.flood) {
    if (i < 0 || i >= N) continue;
    const x = i % W;
    seen.add(i);
    if (i >= W) seen.add(i - W);
    if (i + W < N) seen.add(i + W);
    if (x > 0) seen.add(i - 1);
    if (x < W - 1) seen.add(i + 1);
  }
  w.flood = [];
  // alternate the sweep direction so water spreads evenly to both sides
  const flip = Math.floor(w.time / FLOW_EVERY) % 2 === 0;
  const dirs = flip ? [1, -1] : [-1, 1];
  const cells = [...seen].filter(water).sort((a, b) => {
    const ya = Math.floor(a / W);
    const yb = Math.floor(b / W);
    return ya !== yb ? yb - ya : flip ? a - b : b - a;
  });

  // connected water and its surface, found once per tick and kept up to date
  const bodyOf = new Map<number, WaterBody>();
  const findBody = (start: number): WaterBody => {
    const known = bodyOf.get(start);
    if (known) {
      // drop surface cells that moved away meanwhile
      while (known.tops.length && !water(known.tops[known.tops.length - 1])) known.tops.pop();
      if (known.tops.length) return known;
    }
    const body: WaterBody = { top: Infinity, tops: [] };
    const stack = [start];
    const visited = new Set<number>([start]);
    while (stack.length && visited.size < BODY_LIMIT) {
      const i = stack.pop()!;
      bodyOf.set(i, body);
      const y = Math.floor(i / W);
      if (y < body.top) {
        body.top = y;
        body.tops = [];
      }
      if (y === body.top && (!water(i - 1) || !water(i + 1) || i % W === 0 || i % W === W - 1)) body.tops.push(i);
      const x = i % W;
      for (const n of [i - W, i + W, x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1]) {
        if (n >= 0 && !visited.has(n) && water(n)) {
          visited.add(n);
          stack.push(n);
        }
      }
    }
    // a row without ends (wall to wall) still gives water from its first cell
    if (!body.tops.length) body.tops.push(start);
    return body;
  };

  const next = new Set<number>();
  const wake = (i: number) => next.add(i);
  /** a cell water left: puddles two cells away may now find their way down too */
  const vacate = (i: number) => {
    const x = i % W;
    for (let d = -2; d <= 2; d++) if (x + d >= 0 && x + d < W) wake(i + d);
  };
  const moved = new Set<number>();
  /** cells with room beside them that stayed put: looked at again while anything still flows */
  const restless: number[] = [];
  let flowed = -1;
  const move = (from: number, to: number) => {
    g.set(from % W, Math.floor(from / W), T.EMPTY);
    g.set(to % W, Math.floor(to / W), T.WATER);
    bodyOf.delete(from);
    moved.add(to);
    vacate(from);
    wake(to);
    flowed = to;
  };

  for (const i of cells) {
    if (moved.has(i) || !water(i)) continue;
    const x = i % W;
    const y = Math.floor(i / W);
    if (y + 1 >= g.h) {
      // falls out of the level
      g.set(x, y, T.EMPTY);
      bodyOf.delete(i);
      vacate(i);
      continue;
    }
    // fall
    if (empty(x, y + 1)) {
      move(i, i + W);
      continue;
    }
    // slide off a ledge
    const ledge = dirs.find((d) => empty(x + d, y) && empty(x + d, y + 1));
    if (ledge !== undefined) {
      move(i, i + ledge);
      continue;
    }
    // pushed out sideways by the water above: the body loses a cell at its top
    const side = dirs.find((d) => empty(x + d, y));
    if (side === undefined) continue;

    const body = findBody(i);
    if (body.top >= y) {
      // no weight on it, but a drop close by along the floor: run towards it
      // (water on the way is running there as well)
      const drop = (d: number) => {
        for (let k = 1; k <= DRAIN_REACH; k++) {
          const c = (y * W) + x + d * k;
          if (!empty(x + d * k, y) && !(g.inBounds(x + d * k, y) && water(c))) return false;
          if (open(x + d * k, y + 1)) return true;
        }
        return false;
      };
      const run = dirs.find((d) => empty(x + d, y) && drop(d));
      if (run !== undefined) move(i, i + run);
      else restless.push(i);
      continue;
    }
    const src = body.tops.pop()!;
    g.set(src % W, Math.floor(src / W), T.EMPTY);
    g.set(x + side, y, T.WATER);
    bodyOf.set(i + side, body);
    bodyOf.delete(src);
    moved.add(i + side);
    vacate(src);
    wake(i + side);
    flowed = i + side;
  }
  if (flowed >= 0) for (const i of restless) if (water(i)) wake(i);
  for (const i of next) w.flood.push(i);
  if (flowed >= 0 && Math.floor(w.time / SPLASH_EVERY) !== Math.floor((w.time - FLOW_EVERY) / SPLASH_EVERY)) w.sfx('splash', (flowed % W) * TILE);
}
