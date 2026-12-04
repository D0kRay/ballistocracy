import { describe, expect, it } from 'vitest';
import { DT, PLAYER_HP, TILE } from '../src/config';
import { IN } from '../src/core/input';
import { applySnapshot, makeSnapshot } from '../src/net/snapshot';
import { makeAlly } from '../src/sim/allies';
import { JET_FUEL } from '../src/sim/jetpack';
import { predictPlayer } from '../src/sim/players';
import { AIR_MAX } from '../src/sim/water';
import { World } from '../src/sim/World';
import { generateLevel } from '../src/world/LevelGen';
import { blankLevel, levelFromFile, levelToFile, validateLevel } from '../src/world/levelFormat';
import { T, isSolid } from '../src/world/tiles';

const FLOOR = 14; // ground row of the blank level
const POOL = { x0: 10, x1: 24, depth: 4 }; // water rows 14..17

/** flat ground with a pool from column 10 to 24 */
function poolFile() {
  const f = blankLevel(80);
  for (let y = FLOOR; y < FLOOR + POOL.depth; y++) f.tiles[y] = f.tiles[y].slice(0, POOL.x0) + '~'.repeat(POOL.x1 - POOL.x0 + 1) + f.tiles[y].slice(POOL.x1 + 1);
  return f;
}

function world(): World {
  const w = new World(levelFromFile(poolFile()), [{ pid: 0, hero: 0, name: 'A' }], 5);
  w.intro = null;
  for (const p of w.players) {
    p.inVehicle = false;
    p.inv = 0;
  }
  step(w, 0, 60);
  return w;
}

const step = (w: World, bits: number, n = 1) => {
  for (let i = 0; i < n; i++) w.step(DT, new Map([[0, bits]]));
};

/** drop the hero into the middle of the pool */
function dip(w: World, row = FLOOR + 1) {
  const p = w.players[0];
  p.x = 16 * TILE;
  p.y = row * TILE;
  p.vx = 0;
  p.vy = 0;
  return p;
}

describe('swimming', () => {
  it('sinks slowly, swims up and dives down', () => {
    const w = world();
    const p = dip(w, FLOOR);
    step(w, 0, 20);
    expect(p.vy).toBeGreaterThan(0);
    expect(p.vy).toBeLessThan(40);
    step(w, IN.DOWN, 10);
    expect(p.vy).toBeGreaterThan(60);
    step(w, IN.UP, 30);
    expect(p.vy).toBeLessThan(0);
  });

  it('is slower than running', () => {
    const w = world();
    const p = dip(w);
    step(w, IN.RIGHT, 10);
    expect(p.vx).toBeLessThan(80);
    expect(p.vx).toBeGreaterThan(0);
  });

  it('can leap from the surface onto the bank', () => {
    const w = world();
    const p = w.players[0];
    p.x = (POOL.x0 + 3) * TILE;
    p.y = FLOOR * TILE + 2;
    for (let i = 0; i < 240; i++) step(w, IN.LEFT | (i % 20 < 10 ? IN.JUMP : IN.UP));
    expect(p.x).toBeLessThan(POOL.x0 * TILE);
    expect(p.y).toBeLessThan(FLOOR * TILE);
  });

  it('switches the jetpack off', () => {
    const w = world();
    const p = dip(w);
    p.fuel = JET_FUEL - 1;
    step(w, IN.JUMP, 10);
    expect(p.jetT).toBe(0);
    expect(p.fuel).toBeCloseTo(JET_FUEL - 1);
  });
});

describe('breath', () => {
  it('runs out under water, then costs health until the hero drowns', () => {
    const w = world();
    const p = dip(w, FLOOR + 2);
    p.armor = 3; // armour does not help against drowning
    step(w, IN.DOWN, 60);
    expect(p.air).toBeLessThan(AIR_MAX - 0.8);
    expect(p.hp).toBe(PLAYER_HP);
    p.air = 0.01;
    step(w, IN.DOWN, 5);
    expect(p.hp).toBe(PLAYER_HP - 1);
    step(w, IN.DOWN, 60 * 4);
    expect(p.alive).toBe(false);
  });

  it('comes back at the surface', () => {
    const w = world();
    const p = dip(w, FLOOR + 2);
    step(w, IN.DOWN, 120);
    const low = p.air;
    step(w, IN.UP, 200);
    expect(p.air).toBeGreaterThan(low);
    step(w, IN.UP, 120);
    expect(p.air).toBe(AIR_MAX);
  });

  it('is full again after a respawn', () => {
    const w = world();
    const p = w.players[0];
    p.air = 1;
    w.killPlayer(p);
    for (let i = 0; i < 300 && !p.alive; i++) step(w, 0);
    expect(p.alive).toBe(true);
    expect(p.air).toBe(AIR_MAX);
  });
});

describe('projectiles under water', () => {
  /** distance a rifle bullet travels before it is gone */
  function range(y: number): number {
    const w = world();
    const b = w.spawnProjectile('bullet', 12 * TILE, y, 430, 0, 'p', 0, 1, 0.6);
    let x = b.x;
    for (let i = 0; i < 60 && !b.dead; i++) {
      step(w, 0);
      x = b.x;
    }
    return x - 12 * TILE;
  }

  it('slows bullets so they stop far sooner than in air', () => {
    const air = range((FLOOR - 4) * TILE);
    const wet = range((FLOOR + 2) * TILE);
    expect(wet).toBeGreaterThan(30);
    expect(wet).toBeLessThan(air * 0.5);
  });

  it('slows grenades and puts out flames', () => {
    const w = world();
    const g = w.spawnProjectile('grenade', 14 * TILE, (FLOOR + 1) * TILE, 200, 0, 'p', 0, 5, 1.6);
    const f = w.spawnProjectile('flame', 14 * TILE, (FLOOR + 1) * TILE, 150, 0, 'p', 0, 1, 0.4);
    step(w, 0, 30);
    expect(f.dead).toBe(true);
    expect(Math.abs(g.vx)).toBeLessThan(70);
  });

  it('splash when they hit the surface', () => {
    const w = world();
    w.events = [];
    w.spawnProjectile('bullet', 16 * TILE, (FLOOR - 2) * TILE, 0, 400, 'p', 0, 1, 0.6);
    step(w, 0, 10);
    expect(w.events.some((e) => e.k === 'splash')).toBe(true);
  });
});

describe('piranhas and swimmers', () => {
  it('a piranha hunts a swimmer and ignores someone on the bank', () => {
    const w = world();
    const fish = w.spawnEnemy('fish', 20 * TILE, (FLOOR + 2) * TILE - 2);
    const p = w.players[0];
    step(w, 0, 30);
    expect(fish.state).toBe('patrol');
    dip(w, FLOOR + 1);
    for (let i = 0; i < 200 && p.hp === PLAYER_HP; i++) step(w, 0);
    expect(p.hp).toBeLessThan(PLAYER_HP);
    expect(w.grid.waterAt(fish.x + fish.w / 2, fish.y + fish.h / 2)).toBe(true);
  });

  it('soldiers float instead of sinking', () => {
    const w = world();
    const e = w.spawnEnemy('grunt', 16 * TILE, (FLOOR + 2) * TILE);
    step(w, 0, 120);
    expect(e.y).toBeLessThan((FLOOR + 1) * TILE);
  });

  it('allies swim after their hero', () => {
    const w = world();
    const a = makeAlly(w.id(), 5 * TILE, FLOOR * TILE - 14, 0);
    a.leader = w.players[0].id;
    w.allies.push(a);
    w.players[0].x = 30 * TILE;
    step(w, 0, 360);
    expect(a.x).toBeGreaterThan(POOL.x1 * TILE);
  });
});

const countWater = (w: World) => w.grid.tiles.reduce((n, t) => n + (t === T.WATER ? 1 : 0), 0);

describe('flooding', () => {
  it('water pours into a tunnel blown beside the pool until both stand level', () => {
    const w = world();
    const before = countWater(w);
    const x = POOL.x1 + 1;
    for (let k = 0; k < 20; k++) {
      w.grid.set(x + k, FLOOR + 1, T.EMPTY);
      w.flood.push((FLOOR + 1) * w.grid.w + x + k);
    }
    step(w, 0, 200);
    expect(w.grid.get(x, FLOOR + 1)).toBe(T.WATER);
    expect(w.grid.get(x + 5, FLOOR + 1)).toBe(T.WATER);
    expect(w.grid.get(x + 18, FLOOR + 1)).toBe(T.EMPTY);
    expect(w.grid.get(x, FLOOR - 1)).toBe(T.EMPTY); // never upwards
    expect(countWater(w)).toBe(before); // nothing appears out of thin air
    // the pool gave its top row to the tunnel
    for (let c = POOL.x0; c <= POOL.x1; c++) expect(w.grid.get(c, FLOOR)).toBe(T.EMPTY);
    expect(w.grid.get(16, FLOOR + 1)).toBe(T.WATER);
  });

  it('a pool blown open on top of a hill pours down without flooding the queue', () => {
    const f = blankLevel(120);
    const put = (x: number, y: number, c: string) => (f.tiles[y] = f.tiles[y].slice(0, x) + c + f.tiles[y].slice(x + 1));
    // a dirt hill holding a pool, next to a deep basin
    for (let y = 4; y < 14; y++) for (let x = 40; x <= 70; x++) put(x, y, y < 10 && x >= 44 && x <= 66 ? '~' : 'd');
    for (let y = 14; y < 19; y++) for (let x = 75; x <= 115; x++) put(x, y, '.');
    const w = new World(levelFromFile(f), [{ pid: 0, hero: 0, name: 'A' }], 5);
    w.intro = null;
    for (const p of w.players) {
      p.inVehicle = false;
      p.inv = 999;
      p.x = 10 * TILE;
    }
    for (let k = 0; k < 6; k++) for (let c = 0; c < 3; c++) w.explode((67 + c * 3) * TILE, (5 + k * 2) * TILE, 40, 8, 'p');
    const before = countWater(w);
    let maxQ = 0;
    for (let i = 0; i < 3000 && (i < 10 || w.flood.length); i++) {
      step(w, 0);
      maxQ = Math.max(maxQ, w.flood.length);
    }
    expect(w.flood.length).toBe(0); // settled
    expect(maxQ).toBeLessThan(400); // used to grow into the millions
    // the water came down the hill into the basin, the pool on top drained
    expect(w.grid.get(95, 18)).toBe(T.WATER);
    expect(w.grid.get(55, 4)).toBe(T.EMPTY);
    expect(countWater(w)).toBe(before);
    // nothing hangs in the air
    for (let i = 0; i < w.grid.tiles.length; i++) {
      if (w.grid.tiles[i] === T.WATER) expect(w.grid.tiles[i + w.grid.w]).not.toBe(T.EMPTY);
    }
  });

  it('water running into a bottomless pit is gone', () => {
    const w = world();
    // open the pool floor all the way down
    for (let y = FLOOR + POOL.depth; y < w.grid.h; y++) {
      w.grid.set(16, y, T.EMPTY);
      w.flood.push(y * w.grid.w + 16);
    }
    step(w, 0, 1200);
    expect(countWater(w)).toBe(0);
  });

  it('an explosion under water cannot remove the water', () => {
    const w = world();
    w.explode(16 * TILE, (FLOOR + 2) * TILE, 40, 6, 'p');
    expect(w.grid.get(16, FLOOR + 2)).toBe(T.WATER);
  });
});

describe('water online', () => {
  it('guests get the air gauge and predict swimming like the host', () => {
    const host = world();
    const guest = world();
    dip(host);
    step(host, IN.RIGHT | IN.DOWN, 30);
    applySnapshot(guest, JSON.parse(JSON.stringify(makeSnapshot(host, [], []))));
    const g = guest.players[0];
    expect(g.air).toBeCloseTo(host.players[0].air, 1);
    g.bits = IN.RIGHT | IN.UP;
    for (let i = 0; i < 20; i++) {
      g.prev = g.bits;
      predictPlayer(guest, g, DT);
    }
    step(host, IN.RIGHT | IN.UP, 20);
    expect(Math.abs(g.y - host.players[0].y)).toBeLessThan(4);
  });
});

describe('level shapes', () => {
  const levels = () => Array.from({ length: 24 }, (_, i) => generateLevel(2 + (i % 3), 300 + i * 41, 0)).filter((l) => !l.plan.isBoss);

  it('normal levels are tall, hilly and have water', () => {
    for (const l of levels()) {
      const g = l.grid;
      expect(g.h).toBeGreaterThanOrEqual(30);
      expect(Array.from(g.tiles)).toContain(T.WATER);
      const surface = new Set<number>();
      for (let x = 0; x < g.w - 20; x++) {
        const s = g.surfaceRow(x);
        if (s > 0) surface.add(s);
      }
      expect(surface.size).toBeGreaterThan(5);
    }
  });

  it('pools never start out leaking', () => {
    for (const l of levels()) {
      const g = l.grid;
      for (let y = 0; y < g.h; y++)
        for (let x = 0; x < g.w; x++) {
          if (g.get(x, y) !== T.WATER) continue;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1]]) {
            const t = g.get(x + dx, y + dy);
            expect(t === T.WATER || isSolid(t)).toBe(true);
          }
        }
    }
  });

  it('water and piranhas survive the level file format', () => {
    const lvl = generateLevel(7, 91, 0);
    const f = levelToFile(lvl, { name: 'W', author: 'T' });
    expect(validateLevel(f).errors).toEqual([]);
    expect(f.tiles.join('')).toContain('~');
    const again = levelFromFile(f);
    const fish = (l: typeof lvl) => l.enemies.filter((e) => e.type === 'fish').map((e) => `${e.x},${e.y}`);
    expect(fish(again)).toEqual(fish(lvl));
  });
});
