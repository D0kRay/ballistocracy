import { GRAVITY, MAX_FALL, TILE } from '../config';
import type { EnemyType } from '../progress/difficulty';
import { isOneWay, isSolid } from '../world/tiles';
import { alliesIn, hurtAlly } from './allies';
import { approach, headUnder, inWater } from './water';
import { moveBody } from './physics';
import type { Ally, Enemy, Player } from './types';
import type { World } from './World';

export interface EnemyDef {
  hp: number;
  speed: number;
  chase: number;
  sight: number;
  w: number;
  h: number;
}

export const ENEMY_DEFS: Record<EnemyType, EnemyDef> = {
  grunt: { hp: 1, speed: 28, chase: 50, sight: 170, w: 10, h: 14 },
  shield: { hp: 3, speed: 20, chase: 38, sight: 150, w: 12, h: 14 },
  sniper: { hp: 1, speed: 0, chase: 0, sight: 300, w: 10, h: 14 },
  bomber: { hp: 1, speed: 28, chase: 100, sight: 150, w: 10, h: 14 },
  dog: { hp: 1, speed: 40, chase: 118, sight: 160, w: 14, h: 9 },
  drone: { hp: 2, speed: 35, chase: 60, sight: 190, w: 14, h: 8 },
  heavy: { hp: 9, speed: 16, chase: 26, sight: 190, w: 12, h: 15 },
  fish: { hp: 1, speed: 30, chase: 72, sight: 130, w: 12, h: 8 },
};

/** enemies fight heroes and their freed allies alike */
type Target = Player | Ally;

function targets(w: World): Target[] {
  return [...w.players.filter((p) => p.alive && !p.inVehicle), ...w.allies.filter((a) => !a.dead)];
}

function findTarget(w: World, e: Enemy, range: number): Target | null {
  let best: Target | null = null;
  let bd = Infinity;
  const ex = e.x + e.w / 2;
  const ey = e.y + 4;
  for (const p of targets(w)) {
    const dx = p.x + p.w / 2 - ex;
    const dy = p.y + p.h / 2 - ey;
    if (Math.abs(dx) > range || Math.abs(dy) > (e.type === 'drone' ? 160 : 72)) continue;
    const facingOk = Math.sign(dx) === e.facing || Math.abs(dx) < 36 || e.state !== 'patrol';
    if (!facingOk) continue;
    if (!w.grid.los(ex, ey, p.x + p.w / 2, p.y + 5)) continue;
    const d = Math.abs(dx) + Math.abs(dy);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}

function alarm(w: World, src: Enemy): void {
  for (const o of w.enemies) {
    if (o === src || o.dead || o.state !== 'patrol') continue;
    if (Math.abs(o.x - src.x) < 110 && Math.abs(o.y - src.y) < 60) {
      o.state = 'alert';
      o.t = 0.5 + w.rng.range(0, 0.4);
      o.facing = src.x > o.x ? 1 : -1;
    }
  }
}

function ledgeAhead(w: World, e: Enemy): boolean {
  const col = Math.floor((e.facing > 0 ? e.x + e.w + 2 : e.x - 2) / TILE);
  const row = Math.floor((e.y + e.h + 2) / TILE);
  const t = w.grid.get(col, row);
  return !isSolid(t) && !isOneWay(t);
}

function shoot(w: World, e: Enemy, target: Target, speed: number, aimFactor = 0.6): void {
  const sx = e.x + e.w / 2 + e.facing * 7;
  const sy = e.y + 6;
  const dx = target.x + target.w / 2 - sx;
  const dy = target.y + 6 - sy;
  const d = Math.hypot(dx, dy) || 1;
  const vy = Math.max(-speed * aimFactor, Math.min(speed * aimFactor, (dy / d) * speed));
  w.spawnProjectile('ebullet', sx, sy, e.facing * Math.sqrt(Math.max(1, speed * speed - vy * vy)), vy, 'e', e.id, 1, 1.3);
  w.emit({ k: 'muzzle', x: sx, y: sy, d: e.facing });
  w.sfx(e.type === 'sniper' ? 'snipe' : 'eshoot', e.x);
}

export function updateEnemies(w: World, dt: number): void {
  for (const e of w.enemies) {
    if (e.dead || !w.isActive(e.x)) continue;
    const def = ENEMY_DEFS[e.type];
    e.animT += dt;
    e.hurtT = Math.max(0, e.hurtT - dt);
    e.cd -= dt;
    e.t -= dt;

    if (e.type === 'fish') {
      updateFish(w, e, def, dt);
      continue;
    }

    const target = findTarget(w, e, def.sight);
    const flying = e.type === 'drone';

    if (e.state === 'patrol') {
      e.vx = e.facing * def.speed;
      if (!flying && (ledgeAhead(w, e) || (e.facing > 0 ? e.wallR : e.wallL))) {
        e.facing = -e.facing;
        e.vx = 0;
      }
      if (flying && (e.facing > 0 ? e.wallR : e.wallL)) e.facing = -e.facing;
      if (target) {
        e.state = 'alert';
        e.t = e.type === 'dog' || e.type === 'bomber' ? 0.25 : 0.45;
        e.targetId = target.id;
        e.facing = target.x > e.x ? 1 : -1;
        w.text(e.x + 2, e.y - 10, '!', '#ff4040');
        w.sfx('alert', e.x);
        alarm(w, e);
      }
    } else if (e.state === 'alert') {
      e.vx = 0;
      if (target) e.facing = target.x > e.x ? 1 : -1;
      if (e.t <= 0) {
        e.state = 'attack';
        e.t = 3;
      }
    } else {
      // attack / aim
      if (target) {
        e.t = 3;
        e.targetId = target.id;
      } else if (e.t <= 0) {
        e.state = 'patrol';
        e.burst = 0;
      }
      const tp = target ?? targets(w).find((p) => p.id === e.targetId) ?? null;
      if (!tp) {
        e.state = 'patrol';
      } else {
        const dx = tp.x - e.x;
        const dist = Math.abs(dx);
        e.facing = dx > 0 ? 1 : -1;
        attack(w, e, def, tp, target !== null, dist, dt);
      }
    }

    // physics
    if (flying) {
      const bob = Math.sin(e.animT * 3) * 8;
      e.vy = (e.baseY + bob - e.y) * 3;
      moveBody(e, w.grid, dt, true);
    } else if (inWater(w, e)) {
      // soldiers float up, paddle slowly and scramble out at the bank
      e.vy = approach(e.vy, headUnder(w, e) ? -45 : 12, 600 * dt);
      if (!headUnder(w, e) && (e.facing > 0 ? e.wallR : e.wallL)) e.vy = -250;
      const vxWanted = e.vx;
      e.vx *= 0.55;
      moveBody(e, w.grid, dt, true);
      e.vx = vxWanted * 0.9;
    } else {
      e.vy = Math.min(MAX_FALL, e.vy + GRAVITY * dt);
      const vxWanted = e.vx;
      moveBody(e, w.grid, dt);
      e.vx = vxWanted * 0.9;
    }
    if (e.y > w.levelH + 16) w.killEnemy(e);

    // contact damage
    if ((e.type === 'dog' || e.type === 'bomber') && e.state === 'attack') {
      const p = w.overlapsAnyPlayer(e);
      const ally = p ? undefined : alliesIn(w, e)[0];
      if (p || ally) {
        if (e.type === 'bomber') {
          w.killEnemy(e);
        } else if (e.cd <= 0) {
          if (p) w.hurtPlayer(p, 1, e.x);
          else if (ally) hurtAlly(w, ally, 1, e.x);
          // bite, then jump back and circle: gives the player a moment to shoot it
          e.cd = 1.6;
          e.vx = -e.facing * 140;
          e.vy = -170;
        }
      }
    }
  }
}

/** piranhas stay in the water, rush swimmers and bite; stranded ones flop and die */
function updateFish(w: World, e: Enemy, def: EnemyDef, dt: number): void {
  const cx = e.x + e.w / 2;
  const cy = e.y + e.h / 2;
  if (!w.grid.waterAt(cx, cy)) {
    e.vy = Math.min(MAX_FALL, e.vy + GRAVITY * dt);
    if (e.onGround) {
      e.vy = -90;
      w.hurtEnemy(e, dt * 0.7, e.x);
    }
    moveBody(e, w.grid, dt);
    return;
  }
  const prey = targets(w)
    .filter((p) => w.grid.waterAt(p.x + p.w / 2, p.y + p.h * 0.55) && Math.hypot(p.x - e.x, p.y - e.y) < def.sight)
    .sort((a, b) => Math.hypot(a.x - e.x, a.y - e.y) - Math.hypot(b.x - e.x, b.y - e.y))[0];
  if (prey) {
    const dx = prey.x + prey.w / 2 - cx;
    const dy = prey.y + prey.h / 2 - cy;
    const d = Math.hypot(dx, dy) || 1;
    // back off for a moment after a bite
    const dir = e.cd > 0.7 ? -0.7 : 1;
    e.state = 'attack';
    e.targetId = prey.id;
    e.vx = approach(e.vx, (dx / d) * def.chase * dir, 300 * dt);
    e.vy = approach(e.vy, (dy / d) * def.chase * dir, 300 * dt);
    if (Math.abs(dx) > 3) e.facing = dx * dir > 0 ? 1 : -1;
  } else {
    e.state = 'patrol';
    e.vx = e.facing * def.speed;
    e.vy = approach(e.vy, Math.sin(e.animT * 2) * 12, 100 * dt);
  }
  // never leave the water on purpose
  if (!w.grid.waterAt(cx + Math.sign(e.vx) * (e.w / 2 + 2), cy)) {
    if (!prey) e.facing = -e.facing;
    e.vx = prey ? 0 : e.facing * def.speed;
  }
  if (!w.grid.waterAt(cx, cy + Math.sign(e.vy) * (e.h / 2 + 2))) e.vy = 0;
  moveBody(e, w.grid, dt, true);
  const hero = w.overlapsAnyPlayer(e);
  const ally = hero ? undefined : alliesIn(w, e)[0];
  if ((hero || ally) && e.cd <= 0) {
    if (hero) w.hurtPlayer(hero, 1, e.x);
    else if (ally) hurtAlly(w, ally, 1, e.x);
    e.cd = 1.4;
  }
}

function attack(w: World, e: Enemy, def: EnemyDef, tp: Target, visible: boolean, dist: number, dt: number): void {
  const dy = tp.y - e.y;
  switch (e.type) {
    case 'grunt':
    case 'heavy': {
      const far = e.type === 'grunt' ? 120 : 150;
      e.vx = dist > far && !ledgeAhead(w, e) ? e.facing * def.chase : 0;
      if (e.burst > 0 && e.cd <= 0) {
        shoot(w, e, tp, e.type === 'heavy' ? 260 : 220);
        e.burst--;
        e.cd = e.burst > 0 ? (e.type === 'heavy' ? 0.07 : 0.14) : w.rng.range(1.2, 2.0);
      } else if (e.burst === 0 && e.cd <= 0 && visible && Math.abs(dy) < 50) {
        e.burst = e.type === 'heavy' ? 10 : 3;
      }
      break;
    }
    case 'shield': {
      e.vx = dist > 50 && !ledgeAhead(w, e) ? e.facing * def.chase : 0;
      if (e.cd <= 0 && visible && Math.abs(dy) < 40) {
        shoot(w, e, tp, 200);
        e.cd = w.rng.range(1.6, 2.4);
      }
      break;
    }
    case 'sniper': {
      e.vx = 0;
      if (e.state === 'attack' && e.cd <= 0 && visible) {
        e.state = 'aim';
        e.cd = 0.9;
      } else if (e.state === 'aim' && e.cd <= 0) {
        if (visible) shoot(w, e, tp, 520, 1);
        e.state = 'attack';
        e.cd = w.rng.range(2, 2.8);
      }
      break;
    }
    case 'bomber': {
      e.vx = e.facing * def.chase;
      if ((e.facing > 0 ? e.wallR : e.wallL) && e.onGround) e.vy = -280;
      if (dist < 14 && Math.abs(dy) < 16) w.killEnemy(e);
      break;
    }
    case 'dog': {
      // after a bite the dog backs off for a moment (e.cd counts down the bite cooldown)
      if (e.cd > 0.9) {
        e.vx = -e.facing * 90;
        break;
      }
      e.vx = e.facing * def.chase;
      if (e.onGround && ((e.facing > 0 ? e.wallR : e.wallL) || (dist < 50 && dy < -4) || ledgeAhead(w, e))) {
        e.vy = -270;
      }
      break;
    }
    case 'drone': {
      const tx = tp.x + tp.w / 2 - (e.x + e.w / 2);
      e.vx = Math.sign(tx) * Math.min(def.chase, Math.abs(tx) * 3);
      if (Math.abs(tx) < 12 && e.cd <= 0) {
        w.spawnProjectile('bomb', e.x + e.w / 2, e.y + e.h + 2, 0, 20, 'e', e.id, 3, 4);
        e.cd = 1.8;
      }
      break;
    }
  }
  void dt;
}
