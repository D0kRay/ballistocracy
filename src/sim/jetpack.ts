import { IN, has } from '../core/input';
import type { Player } from './types';
import { inWater } from './water';
import type { World } from './World';

// Jetpack (cheat code): hold JUMP in the air to thrust. Fuel refills on the ground and on ladders.

/** cheat code: DOWN DOWN UP UP LEFT LEFT RIGHT RIGHT GRAB */
export const JETPACK_CHEAT = [IN.DOWN, IN.DOWN, IN.UP, IN.UP, IN.LEFT, IN.LEFT, IN.RIGHT, IN.RIGHT, IN.INTERACT];

export const JET_FUEL = 2.5; // seconds of thrust on a full tank
export const JET_SPEED = 150; // fastest climb under thrust
const JET_ACCEL = 1900; // must beat gravity
const REFILL = 2; // fuel seconds gained per second of standing
const SFX_EVERY = 0.12;

/** strap a full jetpack on (entering the code again refills it) */
export function grantJetpack(w: World, p: Player): void {
  p.fuel = JET_FUEL;
  w.emit({ k: 'banner', s: 'JETPACK', sub: 'JUMP, THEN HOLD JUMP TO FLY' });
  w.sfx('pickup', p.x);
}

/** runs inside the movement step, so online guests predict their own flight */
export function updateJetpack(w: World, p: Player, dt: number, fx: boolean): void {
  p.jetT = Math.max(0, p.jetT - dt);
  if (p.fuel < 0) return; // no pack
  if (inWater(w, p)) return; // no thrust (and no refill) under water
  if (p.onGround || p.climbing) {
    p.fuel = Math.min(JET_FUEL, p.fuel + REFILL * dt);
    return;
  }
  // DOWN is left free so DOWN+JUMP still drops through platforms
  if (p.fuel <= 0 || !has(p.bits, IN.JUMP) || has(p.bits, IN.DOWN) || p.vy < -JET_SPEED - 1) return;
  p.vy = Math.max(-JET_SPEED, p.vy - JET_ACCEL * dt);
  p.fuel = Math.max(0, p.fuel - dt);
  p.jetT = 0.1;
  if (fx && Math.floor(w.time / SFX_EVERY) !== Math.floor((w.time - dt) / SFX_EVERY)) w.sfx('jet', p.x);
}
