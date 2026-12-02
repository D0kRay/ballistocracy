import { describe, expect, it } from 'vitest';
import { DT, TILE } from '../src/config';
import { IN } from '../src/core/input';
import { applySnapshot, makeSnapshot } from '../src/net/snapshot';
import { ALLY_HP, MAX_ALLIES, makeAlly } from '../src/sim/allies';
import { World } from '../src/sim/World';
import { blankLevel, levelFromFile } from '../src/world/levelFormat';
import { T } from '../src/world/tiles';

const FLOOR = 14; // ground row of the blank level

function world(): World {
  const w = new World(levelFromFile(blankLevel(120)), [{ pid: 0, hero: 0, name: 'A' }], 3);
  w.intro = null;
  for (const p of w.players) {
    p.inVehicle = false;
    p.inv = 0;
  }
  for (const e of w.enemies) e.dead = true;
  step(w, 0, 60); // land
  return w;
}

const step = (w: World, bits: number, n = 1) => {
  for (let i = 0; i < n; i++) w.step(DT, new Map([[0, bits]]));
};

function cage(w: World, tx: number) {
  return w.spawnProp({ type: 'cage', x: tx * TILE, y: (FLOOR - 1) * TILE, w: TILE, h: TILE });
}

/** an ally standing at tile column tx, following the first hero */
function ally(w: World, tx: number) {
  const a = makeAlly(w.id(), tx * TILE, FLOOR * TILE - 14, 0);
  a.leader = w.players[0].id;
  a.inv = 0;
  w.allies.push(a);
  return a;
}

describe('freed prisoners', () => {
  it('breaking a cage gives +1 life and an ally who follows the rescuer', () => {
    const w = world();
    const lives = w.lives;
    w.damageProp(cage(w, 12), 5);
    expect(w.lives).toBe(lives + 1);
    expect(w.allies.length).toBe(1);
    expect(w.allies[0].leader).toBe(w.players[0].id);
  });

  it('still revives a permanently dead hero, and the ally joins too', () => {
    const w = new World(levelFromFile(blankLevel(120)), [{ pid: 0, hero: 0, name: 'A' }, { pid: 1, hero: 1, name: 'B' }], 0);
    w.intro = null;
    for (const p of w.players) p.inVehicle = false;
    const dead = w.players[1];
    w.killPlayer(dead);
    expect(dead.respawnT).toBe(Infinity);
    w.damageProp(cage(w, 12), 5);
    expect(dead.respawnT).toBeLessThan(1);
    expect(w.lives).toBe(0);
    expect(w.allies.length).toBe(1);
  });

  it('a grenade that opens the cage does not hurt the new ally', () => {
    const w = world();
    const c = cage(w, 12);
    w.explode(c.x + 8, c.y + 8, 36, 5, 'p');
    expect(w.allies.length).toBe(1);
    expect(w.allies[0].hp).toBe(ALLY_HP);
  });

  it('the squad is capped, but rescues still pay out', () => {
    const w = world();
    const lives = w.lives;
    for (let i = 0; i < MAX_ALLIES + 2; i++) w.damageProp(cage(w, 20 + i * 2), 5);
    expect(w.allies.length).toBe(MAX_ALLIES);
    expect(w.lives).toBe(lives + MAX_ALLIES + 2);
  });
});

describe('ally behaviour', () => {
  it('follows the hero', () => {
    const w = world();
    const a = ally(w, 2);
    step(w, IN.RIGHT, 180);
    step(w, 0, 90);
    const p = w.players[0];
    expect(Math.abs(a.x - p.x)).toBeLessThan(50);
    expect(a.x).toBeLessThan(p.x);
  });

  it('jumps a pit and climbs a wall to keep up', () => {
    const w = world();
    // a two-tile pit, then a three-tile wall, between ally and hero
    for (let y = FLOOR; y < w.grid.h; y++) for (const x of [10, 11]) w.grid.set(x, y, T.EMPTY);
    for (let y = FLOOR - 3; y < FLOOR; y++) w.grid.set(15, y, T.STONE);
    const p = w.players[0];
    p.x = 19 * TILE;
    const a = ally(w, 6);
    step(w, 0, 150);
    expect(a.dead).toBe(false);
    expect(a.hp).toBe(ALLY_HP);
    expect(a.x).toBeGreaterThan(15 * TILE);
  });

  it('shoots enemies it can see', () => {
    const w = world();
    ally(w, 3);
    const e = w.spawnEnemy('heavy', 11 * TILE, (FLOOR - 1) * TILE);
    e.cd = 99;
    step(w, 0, 90);
    expect(e.hp).toBeLessThan(e.maxHp);
  });

  it('does not shoot through walls', () => {
    const w = world();
    ally(w, 3);
    for (let y = 0; y < FLOOR; y++) w.grid.set(8, y, T.METAL);
    const e = w.spawnEnemy('heavy', 11 * TILE, (FLOOR - 1) * TILE);
    w.events = [];
    step(w, 0, 90);
    expect(e.hp).toBe(e.maxHp);
    expect(w.projectiles.length).toBe(0);
  });

  it('takes enemy bullets and dies after losing all HP', () => {
    const w = world();
    const a = ally(w, 8);
    for (let i = 0; i < ALLY_HP; i++) {
      a.inv = 0;
      w.spawnProjectile('ebullet', a.x - 12, a.y + 7, 400, 0, 'e', 0, 1, 1);
      step(w, 0, 5);
    }
    expect(a.dead).toBe(true);
    expect(w.allies.length).toBe(0);
  });

  it('only enemy blasts hurt it', () => {
    const w = world();
    const a = ally(w, 8);
    w.explode(a.x + 5, a.y + 7, 30, 4, 'p');
    expect(a.hp).toBe(ALLY_HP);
    w.explode(a.x + 5, a.y + 7, 30, 4, 'e');
    expect(a.hp).toBeLessThan(ALLY_HP);
  });

  it('draws enemy fire', () => {
    const w = world();
    const p = w.players[0];
    p.inv = 999;
    const a = ally(w, 40);
    a.leader = -1;
    w.players[0].x = 2 * TILE;
    const e = w.spawnEnemy('grunt', 47 * TILE, (FLOOR - 1) * TILE);
    e.facing = -1;
    step(w, 0, 1);
    expect(e.state).toBe('alert');
    expect(e.targetId).toBe(a.id);
  });

  it('hops back to a hero it lost', () => {
    const w = world();
    const a = ally(w, 20);
    a.leader = -1;
    w.players[0].x = a.x + 170;
    a.x = w.players[0].x - 170;
    a.vx = 0;
    a.leader = w.players[0].id;
    step(w, 0, 200);
    expect(Math.abs(a.x - w.players[0].x)).toBeLessThan(60);
  });

  it('pays 1 HP for falling into a pit and comes back', () => {
    const w = world();
    const a = ally(w, 8);
    a.y = w.levelH + 30;
    step(w, 0, 2);
    expect(a.hp).toBe(ALLY_HP - 1);
    expect(a.y).toBeLessThan(w.levelH);
  });

  it('leaves with the squad when the level is complete', () => {
    const w = world();
    ally(w, 8);
    w.complete();
    expect(w.allies.length).toBe(0);
  });

  it('reaches online guests through snapshots', () => {
    const host = world();
    const guest = world();
    const a = ally(host, 8);
    a.hp = 2;
    a.facing = -1;
    a.firingT = 0.1;
    applySnapshot(guest, JSON.parse(JSON.stringify(makeSnapshot(host, [], []))));
    expect(guest.allies.length).toBe(1);
    expect(guest.allies[0]).toMatchObject({ id: a.id, hp: 2, facing: -1, look: a.look });
    expect(guest.allies[0].firingT).toBeGreaterThan(0);
    host.allies = [];
    applySnapshot(guest, JSON.parse(JSON.stringify(makeSnapshot(host, [], []))));
    expect(guest.allies.length).toBe(0);
  });
});

describe('left-behind allies', () => {
  it('goneT runs while the ally is off screen and it dies after 5 s', () => {
    const w = world();
    const a = ally(w, 40);
    a.x = w.cam.x - 60;
    a.leader = -1;
    w.players[0].alive = false; // nobody to follow, ally stays put
    step(w, 0, 60 * 2);
    expect(a.goneT).toBeGreaterThan(1.5);
    expect(a.dead).toBe(false);
    step(w, 0, 60 * 4);
    expect(a.dead).toBe(true);
  });

  it('timer resets once the ally is back on screen', () => {
    const w = world();
    const a = ally(w, 8);
    a.goneT = 3;
    a.x = w.cam.x + 100;
    step(w, 0, 2);
    expect(a.goneT).toBe(0);
  });

  it('goneT survives the snapshot', () => {
    const w = world();
    const a = ally(w, 8);
    a.goneT = 2.5;
    const g = new World(levelFromFile(blankLevel(120)), [{ pid: 0, hero: 0, name: 'A' }], 3);
    applySnapshot(g, makeSnapshot(w, [], []) as never);
    expect(g.allies[0].goneT).toBeCloseTo(2.5, 1);
  });

  it('hops up onto a ledge where the hero stands', () => {
    const w = world();
    for (let x = 30; x < 40; x++) w.grid.set(x, FLOOR - 2, T.DIRT);
    const a = ally(w, 28);
    const p = w.players[0];
    p.x = 34 * TILE;
    p.y = (FLOOR - 2) * TILE - p.h;
    p.vx = p.vy = 0;
    step(w, 0, 60 * 4);
    expect(a.y + a.h).toBeLessThanOrEqual((FLOOR - 2) * TILE + 1);
  });
});
