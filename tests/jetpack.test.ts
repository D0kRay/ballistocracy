import { describe, expect, it } from 'vitest';
import { DT } from '../src/config';
import { IN } from '../src/core/input';
import { applySnapshot, makeSnapshot } from '../src/net/snapshot';
import { CHEAT } from '../src/sim/cars';
import { JETPACK_CHEAT, JET_FUEL } from '../src/sim/jetpack';
import { predictPlayer } from '../src/sim/players';
import { World } from '../src/sim/World';
import { blankLevel, levelFromFile } from '../src/world/levelFormat';

function world(): World {
  const w = new World(levelFromFile(blankLevel(120)), [{ pid: 0, hero: 0, name: 'A' }], 99);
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

function enter(w: World, code: readonly number[]) {
  for (const bit of code) {
    step(w, bit, 3);
    step(w, 0, 3);
  }
}

/** highest point (smallest y) reached while holding the bits */
function apex(w: World, bits: number, n: number): number {
  let y = w.players[0].y;
  for (let i = 0; i < n; i++) {
    step(w, bits);
    y = Math.min(y, w.players[0].y);
  }
  return y;
}

describe('jetpack cheat', () => {
  it('the code straps on a full jetpack and spawns no wagon', () => {
    const w = world();
    expect(w.players[0].fuel).toBe(-1);
    enter(w, JETPACK_CHEAT);
    expect(w.players[0].fuel).toBe(JET_FUEL);
    expect(w.cars.length).toBe(0);
  });

  it('the wagon code still works and gives no jetpack', () => {
    const w = world();
    enter(w, CHEAT);
    expect(w.cars.length).toBe(1);
    expect(w.players[0].fuel).toBe(-1);
  });

  it('a wrong input resets the code', () => {
    const w = world();
    enter(w, [...JETPACK_CHEAT.slice(0, 4), IN.FIRE, ...JETPACK_CHEAT.slice(4)]);
    expect(w.players[0].fuel).toBe(-1);
  });
});

describe('jetpack flight', () => {
  it('holding JUMP flies far higher than a jump and burns fuel', () => {
    const plain = world();
    const jumpApex = apex(plain, IN.JUMP, 80);
    const w = world();
    w.players[0].fuel = JET_FUEL;
    const flyApex = apex(w, IN.JUMP, 80);
    expect(flyApex).toBeLessThan(jumpApex - 60);
    expect(w.players[0].fuel).toBeLessThan(JET_FUEL);
    expect(w.players[0].jetT).toBeGreaterThan(0);
    expect(w.events.some((e) => e.k === 'sfx' && e.n === 'jet')).toBe(true);
  });

  it('runs dry, falls, and refills on the ground', () => {
    const w = world();
    const p = w.players[0];
    p.fuel = 0.3;
    for (let i = 0; i < 90 && p.fuel > 0; i++) step(w, IN.JUMP);
    expect(p.fuel).toBe(0);
    step(w, IN.JUMP, 12);
    expect(p.jetT).toBe(0);
    expect(p.vy).toBeGreaterThan(0);
    step(w, 0, 180);
    expect(p.onGround).toBe(true);
    expect(p.fuel).toBe(JET_FUEL);
  });

  it('DOWN cuts the thrust', () => {
    const w = world();
    const p = w.players[0];
    p.fuel = JET_FUEL;
    step(w, IN.JUMP, 40);
    step(w, IN.JUMP | IN.DOWN, 20);
    expect(p.jetT).toBe(0);
    expect(p.vy).toBeGreaterThan(0);
  });

  it('cannot leave the level through the top', () => {
    const w = world();
    const p = w.players[0];
    for (let i = 0; i < 400; i++) {
      p.fuel = JET_FUEL;
      step(w, IN.JUMP);
      expect(p.y).toBeGreaterThanOrEqual(0);
    }
  });

  it('is lost on death', () => {
    const w = world();
    const p = w.players[0];
    p.fuel = JET_FUEL;
    w.killPlayer(p);
    step(w, 0, 200);
    expect(p.alive).toBe(true);
    expect(p.fuel).toBe(-1);
  });
});

describe('jetpack online', () => {
  it('guests receive the pack and predict their own flight like the host', () => {
    const host = world();
    const guest = world();
    host.players[0].fuel = JET_FUEL;
    step(host, IN.JUMP, 30);
    applySnapshot(guest, JSON.parse(JSON.stringify(makeSnapshot(host, [], []))));
    const g = guest.players[0];
    expect(g.fuel).toBeCloseTo(host.players[0].fuel, 1);
    expect(g.jetT).toBeGreaterThan(0);
    g.bits = IN.JUMP; // the button was already held, as in the guest's input history
    g.coyote = 0;
    for (let i = 0; i < 30; i++) {
      g.prev = g.bits;
      g.bits = IN.JUMP;
      predictPlayer(guest, g, DT);
    }
    step(host, IN.JUMP, 30);
    expect(Math.abs(g.y - host.players[0].y)).toBeLessThan(4);
  });
});
