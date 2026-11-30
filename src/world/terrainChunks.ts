import { TILE } from '../config';
import type { Rng } from '../core/rng';
import type { EnemyType, LevelPlan } from '../progress/difficulty';
import type { Grid } from './Grid';
import type { EnemySpawn, ItemId, PropSpawn, PropType } from './LevelGen';
import { T } from './tiles';

// The big terrain features: lakes, dive passages, gorges, caverns and steep
// climbs. Each builder fills columns from x and returns how many it used.
// All routes stay passable: heroes can wall-climb and swim.

export interface Builder {
  readonly rng: Rng;
  readonly plan: LevelPlan;
  readonly grid: Grid;
  readonly back: Uint8Array;
  readonly H: number;
  readonly minG: number;
  readonly maxG: number;
  /** current surface row */
  g: number;
  ground(x: number, surf: number): void;
  fill(x0: number, y0: number, x1: number, y1: number, t: number): void;
  enemies: EnemySpawn[];
  enemyAt(col: number, row: number, type?: EnemyType): void;
  propAt(type: PropType, col: number, row: number, extra?: Partial<PropSpawn>): void;
  scene(type: string, col: number, row: number): void;
  item(): ItemId;
  /** columns later passes (tunnels, shafts) must leave alone */
  reserved: Set<number>;
  /** build a simpler chunk when there is no room for a big one */
  fallback(name: 'flat' | 'cave' | 'cliff' | 'bridge', x: number, maxW: number): number;
}

/** one column of a pool: water from `top` down to the floor */
function wetColumn(b: Builder, x: number, top: number, floor: number): void {
  b.ground(x, floor);
  b.fill(x, top, x, floor - 1, T.WATER);
  // dark earth behind the water, open sky behind the surface row
  for (let y = top + 1; y <= floor; y++) b.back[y * b.grid.w + x] = 1;
}

/** piranha swimming in the given cell (not on the first level) */
function fishAt(b: Builder, col: number, row: number): void {
  if (b.plan.level < 2 || b.grid.get(col, row) !== T.WATER) return;
  b.enemies.push({ type: 'fish', x: col * TILE + 2, y: row * TILE - 2 });
}

const fishCount = (b: Builder, max: number) => b.rng.int(1, Math.max(1, Math.min(max, 1 + Math.floor(b.plan.level / 3))));

/** open water between two banks: swim or hop across, loot and mines below */
export function lake(b: Builder, x: number, maxW: number): number {
  const { rng, g } = b;
  const room = b.H - 2 - g;
  if (room < 3 || maxW < 11) return b.fallback('flat', x, maxW);
  const width = Math.min(maxW - 4, rng.int(9, 16));
  const len = width + 4;
  const depth = Math.min(room, rng.int(4, 7));
  for (const i of [0, 1, len - 2, len - 1]) b.ground(x + i, g);
  const floors: number[] = [];
  for (let i = 0; i < width; i++) {
    const edge = Math.min(i, width - 1 - i);
    const d = Math.min(depth, 2 + edge * 2) - (edge > 2 && rng.chance(0.3) ? 1 : 0);
    floors.push(g + d);
    wetColumn(b, x + 2 + i, g, g + d);
  }
  const first = x + 2;
  const mid = Math.floor(width / 2);
  if (width >= 12) {
    // a rock island with something worth the swim
    for (const i of [mid, mid + 1]) b.ground(first + i, g);
    if (rng.chance(b.plan.mutator === 'prison' ? 0.8 : 0.35)) b.propAt('cage', first + mid, g);
    else if (rng.chance(0.5)) b.propAt('crate', first + mid, g, { item: b.item() });
    else b.enemyAt(first + mid, g);
  } else {
    b.fill(first + mid - 1, g - 2, first + mid, g - 2, T.PLATFORM);
    if (rng.chance(0.5)) b.enemyAt(first + mid, g - 2);
  }
  // sunken supplies and a mine on the bed
  const loot = rng.int(2, mid - 2);
  b.propAt('crate', first + loot, floors[loot], { item: b.item() });
  const mine = rng.int(mid + 2, width - 3);
  if (rng.chance(b.plan.trapRate + 0.25)) b.propAt('mine', first + mine, floors[mine]);
  for (let k = fishCount(b, 3); k > 0; k--) fishAt(b, first + rng.int(2, width - 3), g + 2);
  b.enemyAt(x + len - 1, g);
  return len;
}

/** a rock wall up to the sky with a flooded passage underneath: dive through */
export function dive(b: Builder, x: number, maxW: number): number {
  const { rng, g } = b;
  const mass = rng.int(4, 6);
  const pool = 3;
  const len = 2 + pool + mass + pool + 2;
  if (g > b.H - 7 || maxW < len) return lake(b, x, maxW);
  const floor = g + 5;
  for (const i of [0, 1, len - 2, len - 1]) b.ground(x + i, g);
  for (let i = 2; i < len - 2; i++) {
    const cx = x + i;
    const covered = i >= 2 + pool && i < 2 + pool + mass;
    wetColumn(b, cx, covered ? g + 2 : g, floor);
    if (!covered) continue;
    for (let y = 0; y <= g + 1; y++) {
      b.grid.init(cx, y, (y * 7 + cx * 3) % 11 < 4 ? T.DIRT : T.STONE);
      b.back[y * b.grid.w + cx] = 1;
    }
    // the wall holds itself up: blasting near it must not drop it into the passage
    b.grid.markAnchor(cx, g + 1);
    b.grid.markAnchor(cx, Math.floor(g / 2));
  }
  for (let i = 0; i < len; i++) b.reserved.add(x + i);
  b.scene('sign', x + 1, g);
  b.propAt('crate', x + 2 + pool + Math.floor(mass / 2), floor, { item: b.item() });
  if (b.plan.level >= 3) fishAt(b, x + 3, g + 3);
  fishAt(b, x + len - 4, g + 3);
  b.enemyAt(x + len - 1, g);
  return len;
}

/** deep ravine with water at the bottom, a rickety bridge and ledges below */
export function gorge(b: Builder, x: number, maxW: number): number {
  const { rng, g, H } = b;
  if (g > H - 8 || maxW < 15) return b.fallback('bridge', x, maxW);
  const gap = Math.min(maxW - 6, rng.int(9, 13));
  const len = gap + 6;
  const surface = Math.max(g + 4, H - 5);
  for (const i of [0, 1, 2, len - 3, len - 2, len - 1]) b.ground(x + i, g);
  for (let i = 0; i < gap; i++) {
    wetColumn(b, x + 3 + i, surface, H - 2);
    // the cliff sides stay dark all the way down
    for (let y = g + 1; y < surface; y++) b.back[y * b.grid.w + x + 3 + i] = 1;
    b.grid.init(x + 3 + i, g, rng.chance(0.22) ? T.CRUMBLE : T.PLATFORM);
  }
  const ledge = Math.min(surface - 2, g + 4);
  const a = x + 4 + rng.int(0, 1);
  b.fill(a, ledge, a + 2, ledge, T.PLATFORM);
  b.fill(x + len - 7, ledge - 1, x + len - 5, ledge - 1, T.PLATFORM);
  b.propAt(rng.chance(0.4) ? 'cage' : 'crate', a + 1, ledge, { item: b.item() });
  b.enemyAt(x + len - 6, ledge - 1);
  b.enemyAt(x + 3 + Math.floor(gap / 2), g);
  for (let k = fishCount(b, 2); k > 0; k--) fishAt(b, x + 3 + rng.int(1, gap - 2), surface + 1);
  return len;
}

/** a rock massif with a cave system through it; the brave can also go over the top */
export function cavern(b: Builder, x: number, maxW: number): number {
  const { rng, g, H, grid } = b;
  const room = H - 3 - g;
  const len = Math.min(maxW, rng.int(24, 32));
  if (len < 18 || room < 2 || g < 8) return b.fallback('cave', x, maxW);
  const depth = Math.min(room, rng.int(3, 7));
  const rise = Math.min(rng.int(5, 9), g - 3);
  const floor: number[] = [];
  const ceil: number[] = [];
  const top: number[] = [];
  let head = 3;
  for (let i = 0; i < len; i++) {
    floor.push(g + Math.max(0, Math.min(depth, i - 2, len - 3 - i)));
    if (i % 3 === 0) head = Math.max(3, Math.min(5, head + rng.int(-1, 1)));
    const u = Math.max(0, Math.min(1, (i - 3) / (len - 7)));
    top.push(Math.max(1, Math.min(g - 4, g - Math.round(rise * Math.sqrt(Math.sin(Math.PI * u))) - (i % 4 === 0 ? 1 : 0))));
    ceil.push(Math.max(floor[i] - head, top[i] + 2));
  }
  const inside = (i: number) => i >= 3 && i <= len - 4;
  for (let i = 0; i < len; i++) {
    const cx = x + i;
    if (!inside(i)) {
      b.ground(cx, floor[i]);
      continue;
    }
    b.ground(cx, top[i]);
    for (let y = ceil[i]; y < floor[i]; y++) grid.init(cx, y, T.EMPTY);
  }
  // an underground pool across the deepest stretch
  let wet0 = -1;
  let wet1 = -1;
  const flatFrom = depth + 3;
  const flatTo = len - 4 - depth;
  if (flatTo - flatFrom >= 5 && g + depth + 3 <= H - 2 && rng.chance(0.75)) {
    const w = Math.min(rng.int(3, 6), flatTo - flatFrom - 1);
    wet0 = flatFrom + 1;
    wet1 = wet0 + w - 1;
    for (let i = wet0; i <= wet1; i++) {
      grid.init(x + i, floor[i], T.WATER);
      grid.init(x + i, floor[i] + 1, T.WATER);
      grid.init(x + i, floor[i] + 2, T.WATER);
    }
    fishAt(b, x + wet0 + 1, floor[wet0] + 1);
    if (rng.chance(0.5)) b.propAt('crate', x + wet1, floor[wet1] + 3, { item: b.item() });
  }
  const dry = (i: number) => i < wet0 - 0 || i > wet1;
  // guards, traps and loot along the cave floor
  let k = 0;
  for (let i = 5; i < len - 5; i += rng.int(3, 5)) {
    if (!dry(i)) continue;
    b.enemyAt(x + i, floor[i], k++ === 0 && b.plan.enemyTypes.includes('shield') ? 'shield' : undefined);
    if (floor[i] - ceil[i] >= 5) {
      b.fill(x + i - 1, floor[i] - 3, x + i + 1, floor[i] - 3, T.PLATFORM);
      if (rng.chance(0.6)) b.enemyAt(x + i + 1, floor[i] - 3);
    }
  }
  const spot = () => {
    for (let t = 0; t < 8; t++) {
      const i = rng.int(5, len - 6);
      if (dry(i)) return i;
    }
    return 4;
  };
  const cage = spot();
  b.propAt(rng.chance(b.plan.mutator === 'prison' ? 0.9 : 0.5) ? 'cage' : 'crate', x + cage, floor[cage], { item: b.item() });
  if (rng.chance(0.55)) {
    const i = spot();
    b.propAt('barrel', x + i, floor[i]);
  }
  if (rng.chance(b.plan.trapRate + 0.2)) {
    const i = spot();
    b.propAt('crusher', x + i, ceil[i] + 1);
  }
  const fire = spot();
  b.scene(rng.pick(['campfire', 'campfire', 'bones', 'skullpile']), x + fire, floor[fire]);
  // lookouts on the roof of the massif
  const peak = Math.floor(len / 2);
  b.enemyAt(x + peak, top[peak]);
  if (rng.chance(0.5)) b.enemyAt(x + peak + 4, top[peak + 4]);
  if (rng.chance(0.4)) b.scene('enemyflag', x + peak - 2, top[peak - 2]);
  return len;
}

/** a flight of rock steps up (or down) to a new height */
export function climb(b: Builder, x: number, maxW: number, up: boolean): number {
  const { rng } = b;
  const room = up ? b.g - b.minG : b.maxG - b.g;
  if (room < 4) up = !up;
  const steps = rng.int(2, 3);
  const width = 4;
  const len = steps * width + 2;
  if (maxW < len) return b.fallback('cliff', x, maxW);
  b.ground(x, b.g);
  for (let s = 0; s < steps; s++) {
    const before = b.g;
    b.g = Math.max(b.minG, Math.min(b.maxG, b.g + (up ? -1 : 1) * rng.int(2, 4)));
    const x0 = x + 1 + s * width;
    for (let i = 0; i < width; i++) b.ground(x0 + i, b.g);
    const drop = Math.abs(before - b.g);
    if (up && drop >= 3) b.fill(x0 - 1, b.g, x0 - 1, before - 1, T.LADDER);
    if (!up && drop >= 3) b.fill(x0, b.g - drop, x0, b.g - 1, T.LADDER);
    if (rng.chance(0.75)) b.enemyAt(x0 + 2, b.g);
    if (rng.chance(0.3)) b.grid.init(x0 + (up ? 1 : width - 1), b.g - 1, T.SANDBAG);
    else if (rng.chance(0.25)) b.propAt(rng.chance(0.5) ? 'barrel' : 'crate', x0 + 1, b.g, { item: b.item() });
    if (rng.chance(0.3)) {
      // an overhead ledge for a sharpshooter
      b.fill(x0 + 1, b.g - 4, x0 + 3, b.g - 4, T.PLATFORM);
      b.enemyAt(x0 + 2, b.g - 4);
    }
  }
  b.ground(x + len - 1, b.g);
  return len;
}
