import { describe, expect, it } from 'vitest';
import { DT } from '../src/config';
import { IN } from '../src/core/input';
import { SHOES_TIME } from '../src/sim/players';
import { World } from '../src/sim/World';
import { generateLevel } from '../src/world/LevelGen';

function makeWorld(): World {
  const w = new World(generateLevel(1, 4242, 0), [{ pid: 0, hero: 0, name: 'A' }]);
  w.intro = null;
  for (const p of w.players) {
    p.inVehicle = false;
    p.inv = 999;
  }
  for (const e of w.enemies) e.dead = true;
  return w;
}

function settle(w: World): void {
  for (let i = 0; i < 120 && !w.players[0].onGround; i++) w.step(DT, new Map());
  w.step(DT, new Map());
}

/** jump, release at the apex, press jump again; returns the vy right after the 2nd press */
function doubleJump(w: World): number {
  const p = w.players[0];
  w.step(DT, new Map([[0, IN.JUMP]]));
  for (let i = 0; i < 200 && p.vy < 0; i++) w.step(DT, new Map([[0, IN.JUMP]]));
  w.step(DT, new Map());
  w.step(DT, new Map([[0, IN.JUMP]]));
  return p.vy;
}

describe('spring shoes', () => {
  it('without shoes there is no jump in mid-air', () => {
    const w = makeWorld();
    settle(w);
    expect(doubleJump(w)).toBeGreaterThan(0);
  });

  it('picking them up allows one extra jump per flight', () => {
    const w = makeWorld();
    const p = w.players[0];
    settle(w);
    w.spawnPickup('shoes', p.x, p.y, Infinity).vy = 0;
    w.step(DT, new Map());
    expect(p.shoesT).toBeGreaterThan(SHOES_TIME - 0.5);
    settle(w);
    expect(doubleJump(w)).toBeLessThan(-200);
    // only once: the third press in the air does nothing
    for (let i = 0; i < 200 && p.vy < 0; i++) w.step(DT, new Map([[0, IN.JUMP]]));
    w.step(DT, new Map());
    w.step(DT, new Map([[0, IN.JUMP]]));
    expect(p.vy).toBeGreaterThan(0);
  });

  it('wear off after their time', () => {
    const w = makeWorld();
    const p = w.players[0];
    settle(w);
    p.shoesT = 0.5;
    for (let i = 0; i < 40; i++) w.step(DT, new Map());
    expect(p.shoesT).toBe(0);
    settle(w);
    expect(doubleJump(w)).toBeGreaterThan(0);
  });
});
