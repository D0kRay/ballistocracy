import { describe, expect, it } from 'vitest';
import { RESPAWN_TIME, TILE, VIEW_W } from '../src/config';
import { World } from '../src/sim/World';
import { generateLevel } from '../src/world/LevelGen';
import { T } from '../src/world/tiles';

function makeWorld(): World {
  const w = new World(generateLevel(3, 777, 0), [{ pid: 0, hero: 0, name: 'A' }]);
  w.intro = null;
  for (const p of w.players) {
    p.inVehicle = false;
    p.inv = 0;
  }
  return w;
}

/** run until the dead hero is back */
function waitRespawn(w: World): void {
  for (let i = 0; i < Math.ceil(RESPAWN_TIME / 0.02) + 5 && !w.players[0].alive; i++) w.step(0.02, new Map());
}

describe('world restore on death', () => {
  it('blown-away terrain comes back when the hero respawns', () => {
    const w = makeWorld();
    const before = w.grid.tiles.slice();
    const backBefore = w.grid.back.slice();
    // blast a crater far away from the hero
    const x = w.levelW * 0.6;
    const col = Math.floor(x / TILE);
    const row = w.grid.surfaceRow(col);
    w.explode(x, row * TILE + 8, 50, 6, 'p');
    w.explode(x + 30, row * TILE + 30, 50, 6, 'p');
    expect(Array.from(w.grid.tiles)).not.toEqual(Array.from(before));
    w.grid.drainDirty();

    w.killPlayer(w.players[0]);
    waitRespawn(w);
    expect(w.players[0].alive).toBe(true);
    let diff = 0;
    for (let i = 0; i < before.length; i++) if (w.grid.tiles[i] !== before[i]) diff++;
    expect(diff).toBe(0);
    expect(Array.from(w.grid.back)).toEqual(Array.from(backBefore));
    // the changes are recorded so renderer and guests follow
    expect(w.grid.drainDirty().length).toBeGreaterThan(0);
  });

  it('leaves cells open where someone stands', () => {
    const w = makeWorld();
    const e = w.enemies[0];
    const tx = Math.floor((e.x + e.w / 2) / TILE);
    const ty = Math.floor((e.y + e.h / 2) / TILE);
    const orig = w.grid.get(tx, ty);
    // pretend the enemy stands where solid ground used to be
    w.grid.init(tx, ty, T.DIRT);
    (w as unknown as { origTiles: Uint8Array }).origTiles[ty * w.grid.w + tx] = T.DIRT;
    w.grid.set(tx, ty, T.EMPTY);
    w.restoreWorld();
    expect(w.grid.get(tx, ty)).toBe(T.EMPTY);
    w.grid.set(tx, ty, orig);
  });

  it('killed enemies outside the view come back, ones on screen do not', () => {
    const w = makeWorld();
    const total = w.enemies.length;
    expect(total).toBeGreaterThan(0);
    for (const e of [...w.enemies]) w.killEnemy(e);
    w.step(0.02, new Map());
    expect(w.enemies.length).toBe(0);

    w.killPlayer(w.players[0]);
    waitRespawn(w);
    const inView = w.level.enemies.filter((s) => s.x > w.cam.x - 3 * TILE && s.x < w.cam.x + VIEW_W + 3 * TILE).length;
    expect(w.enemies.length).toBeGreaterThan(0);
    expect(w.enemies.length).toBeLessThanOrEqual(total);
    expect(w.enemies.length).toBeGreaterThanOrEqual(total - inView);
    for (const e of w.enemies) expect(e.hp).toBe(e.maxHp);

    // living enemies are not doubled on the next death
    const n = w.enemies.length;
    w.killPlayer(w.players[0]);
    waitRespawn(w);
    expect(w.enemies.length).toBeLessThanOrEqual(n + inView);
    expect(w.enemies.length).toBeLessThanOrEqual(total);
  });

  it('respawns over ground, not over a pit', () => {
    const w = makeWorld();
    const p = w.players[0];
    // carve a bottomless pit under the hero's column and its neighbours
    const c = Math.floor((p.x + p.w / 2) / TILE);
    for (let x = c - 4; x <= c + 4; x++) for (let y = 0; y < w.grid.h; y++) w.grid.init(x, y, T.EMPTY);
    (w as unknown as { origTiles: Uint8Array }).origTiles.set(w.grid.tiles);
    p.alive = false;
    w.respawnPlayer(p);
    const col = Math.floor((p.x + p.w / 2) / TILE);
    expect(Math.abs(col - c)).toBeGreaterThan(4);
    expect(w.landsOnGround(col, Math.floor(p.y / TILE))).toBe(true);
  });
});
