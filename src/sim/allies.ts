import { CLIMB_SPEED, GRAVITY, JUMP_VEL, MAX_FALL, PLAYER_H, PLAYER_W, RUN_SPEED, TILE, VIEW_H, VIEW_W } from '../config';
import { T, isOneWay, isSolid } from '../world/tiles';
import { makeBody, moveBody, overlap } from './physics';
import { approach, headUnder, inWater } from './water';
import type { Ally, Player, Prop } from './types';
import type { World } from './World';

// Freed prisoners: NPC allies that follow a hero, shoot at enemies and can die.

export const MAX_ALLIES = 4;
export const ALLY_HP = 3;
export const ALLY_LOOKS = 3;
const FIRE_RATE = 0.42;
const BULLET_SPEED = 400;
const SIGHT_X = 180;
const SIGHT_Y = 64;
const HIT_INV = 0.9;
const REJOIN_AFTER = 1.5; // seconds out of reach before an ally hops back to its hero
export const GONE_DEATH = 5; // seconds off screen until a left-behind ally is lost
export const GONE_RED = 4; // the warning bubble turns red from here

type Box = { x: number; y: number; w: number; h: number };

/** the look of a prisoner is the same in the cage and after being freed */
export const allyLook = (cageId: number): number => cageId % ALLY_LOOKS;

export function makeAlly(id: number, x: number, y: number, look: number): Ally {
  return {
    ...makeBody(x, y, PLAYER_W, PLAYER_H), id, look, leader: -1, hp: ALLY_HP, facing: 1, fireCd: 0.8, firingT: 0, aim: 0,
    inv: 1.5, hurtT: 0, climbing: false, lostT: 0, goneT: 0, animT: 0, dead: false,
  };
}

const canLead = (p: Player) => p.alive && !p.inVehicle;

function nearestLeader(w: World, x: number, y: number): Player | undefined {
  let best: Player | undefined;
  let bd = Infinity;
  for (const p of w.players) {
    if (!canLead(p)) continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}

/** the prisoner steps out of a broken cage; returns null when the squad is already full */
export function freePrisoner(w: World, cage: Prop): Ally | null {
  if (w.allies.filter((a) => !a.dead).length >= MAX_ALLIES) {
    w.text(cage.x - 8, cage.y - 16, 'THANKS!', '#a0ffa0');
    return null;
  }
  const a = makeAlly(w.id(), cage.x + (cage.w - PLAYER_W) / 2, cage.y + cage.h - PLAYER_H, allyLook(cage.id));
  a.vy = -170;
  const lead = nearestLeader(w, a.x, a.y);
  if (lead) {
    a.leader = lead.id;
    a.facing = lead.x < a.x ? -1 : 1;
  }
  w.allies.push(a);
  w.text(cage.x - 20, cage.y - 16, 'ALLY JOINED!', '#a0ffa0');
  return a;
}

export function alliesIn(w: World, b: Box): Ally[] {
  return w.allies.filter((a) => !a.dead && overlap(a, b));
}

export function hurtAlly(w: World, a: Ally, n: number, fromX?: number): void {
  if (a.dead || a.inv > 0) return;
  a.hp -= n;
  a.inv = HIT_INV;
  a.hurtT = 0.12;
  if (fromX !== undefined) {
    a.vx = Math.sign(a.x - fromX || 1) * 120;
    a.vy = -150;
  }
  w.emit({ k: 'blood', x: a.x + a.w / 2, y: a.y + 5, c: '#c01818', n: 6 });
  if (a.hp <= 0) killAlly(w, a);
  else w.sfx('hurt', a.x);
}

export function killAlly(w: World, a: Ally): void {
  if (a.dead) return;
  a.dead = true;
  a.hp = 0;
  w.emit({ k: 'blood', x: a.x + a.w / 2, y: a.y + 5, c: '#c01818', n: 20 });
  w.sfx('die', a.x);
  w.text(a.x - 16, a.y - 10, 'ALLY DOWN', '#ff8080');
}

/** nearest enemy (or boss part) the ally can see and that is on screen */
function findTarget(w: World, a: Ally): { x: number; y: number } | null {
  const ax = a.x + a.w / 2;
  const ay = a.y + 5;
  let best: { x: number; y: number } | null = null;
  let bd = Infinity;
  const consider = (b: Box, rx: number, ry: number) => {
    const x = b.x + b.w / 2;
    const y = b.y + b.h / 2;
    const dx = Math.abs(x - ax);
    const dy = Math.abs(y - ay);
    if (dx > rx || dy > ry || x < w.cam.x - 8 || x > w.cam.x + VIEW_W + 8 || dx + dy >= bd) return;
    if (!w.grid.los(ax, ay, x, y)) return;
    bd = dx + dy;
    best = { x, y };
  };
  for (const e of w.enemies) if (!e.dead) consider(e, SIGHT_X, SIGHT_Y);
  const b = w.boss;
  if (b && b.visible && !b.dead && b.dying <= 0) consider(b, SIGHT_X * 1.4, SIGHT_Y * 1.6);
  return best;
}

function shootAt(w: World, a: Ally, t: { x: number; y: number }): void {
  const ax = a.x + a.w / 2;
  a.facing = t.x < ax ? -1 : 1;
  a.aim = Math.max(-0.7, Math.min(0.7, Math.atan2(t.y - (a.y + 7), Math.abs(t.x - ax))));
  if (a.fireCd > 0) return;
  a.fireCd = FIRE_RATE + w.rng.range(0, 0.15);
  a.firingT = 0.15;
  const mx = ax + a.facing * Math.cos(a.aim) * 8;
  const my = a.y + 7 + Math.sin(a.aim) * 8;
  const ang = a.aim + (w.rng.next() - 0.5) * 0.1;
  const shot = w.spawnProjectile('bullet', mx, my, Math.cos(ang) * BULLET_SPEED * a.facing, Math.sin(ang) * BULLET_SPEED, 'p', a.id, 1, 0.5);
  // like the heroes: the hit test starts at the body, so point-blank targets are hit too
  shot.ox = ax;
  shot.oy = my;
  w.emit({ k: 'muzzle', x: mx, y: my, d: a.facing, r: a.aim });
  w.sfx('shoot', a.x);
}

const standable = (w: World, col: number, row: number) => {
  const t = w.grid.get(col, row);
  return isSolid(t) || isOneWay(t) || t === T.WATER; // water is safe: allies swim
};

/** no floor within three tiles below the spot just ahead */
function pitAhead(w: World, a: Ally, dir: number): boolean {
  const col = Math.floor((dir > 0 ? a.x + a.w + 4 : a.x - 4) / TILE);
  const row = Math.floor((a.y + a.h + 2) / TILE);
  return !standable(w, col, row) && !standable(w, col, row + 1) && !standable(w, col, row + 2);
}

function hazardAhead(w: World, a: Ally, dir: number): boolean {
  const box = { x: dir > 0 ? a.x + a.w : a.x - 18, y: a.y + a.h - 6, w: 18, h: 12 };
  return w.props.some((p) => !p.dead && (p.type === 'mine' || p.type === 'spikes' || p.type === 'acid') && overlap(p, box));
}

/** walk, jump, wall-climb and use ladders towards a spot next to the hero */
function move(w: World, a: Ally, lead: Player | undefined, slot: number, dt: number): void {
  const cx = a.x + a.w / 2;
  const feet = a.y + a.h;
  let dir = 0;
  let speed = RUN_SPEED;
  let up = false;
  let down = false;
  let dx = 0;
  if (lead) {
    dx = lead.x + lead.w / 2 - lead.facing * (20 + slot * 17) - cx;
    if (Math.abs(dx) > 6) dir = Math.sign(dx);
    if (Math.abs(dx) > 60) speed = RUN_SPEED * 1.3;
    up = lead.y + lead.h < feet - 20;
    down = lead.y + lead.h > feet + 20;
  }

  const onLadder = w.grid.ladderAt(cx, a.y + a.h / 2) || w.grid.ladderAt(cx, feet + 1);
  a.climbing = onLadder && (up || down) && Math.abs(dx) < 80;
  let dropThrough = false;
  if (a.climbing) {
    a.vy = up ? -CLIMB_SPEED : CLIMB_SPEED;
    // settle on the middle of the ladder
    a.vx = (Math.floor(cx / TILE) * TILE + TILE / 2 - cx) * 4;
    dropThrough = down;
  } else if (inWater(w, a)) {
    a.vx = dir * speed * 0.65;
    a.vy = approach(a.vy, down ? 70 : up || headUnder(w, a) ? -75 : 8, 520 * dt);
    if (!headUnder(w, a) && (dir > 0 ? a.wallR : dir < 0 ? a.wallL : false)) a.vy = -JUMP_VEL * 0.85;
    if (dir !== 0) a.facing = dir;
  } else {
    a.vx = dir * speed;
    a.vy = Math.min(MAX_FALL, a.vy + GRAVITY * dt);
    const wall = dir > 0 ? a.wallR : dir < 0 ? a.wallL : false;
    // hero stands on a ledge above: hop up (one-way platforms let us through)
    const hop = a.onGround && up && !onLadder && Math.abs(dx) < 70 && lead !== undefined && lead.y + lead.h > feet - TILE * 3.2;
    if (a.onGround && (hop || (dir !== 0 && (wall || hazardAhead(w, a, dir) || (!down && pitAhead(w, a, dir)))))) a.vy = -JUMP_VEL;
    else if (!a.onGround && wall) a.vy = Math.max(-CLIMB_SPEED, a.vy - 1400 * dt);
    else if (a.onGround && down && Math.abs(dx) < 40 && isOneWay(w.grid.get(Math.floor(cx / TILE), Math.floor((feet + 1) / TILE)))) {
      dropThrough = true;
      a.y += 2;
    }
    if (dir !== 0) a.facing = dir;
    else if (lead) a.facing = lead.facing;
  }
  moveBody(a, w.grid, dt, dropThrough);
}

/** hop back next to the hero (only while the hero is somewhere safe) */
function rejoin(w: World, a: Ally, lead: Player): void {
  w.emit({ k: 'spark', x: a.x + a.w / 2, y: a.y + a.h / 2 });
  a.x = lead.x;
  a.y = lead.y + lead.h - a.h;
  a.vx = 0;
  a.vy = -120;
  a.lostT = 0;
  a.inv = Math.max(a.inv, 0.8);
  w.emit({ k: 'spark', x: a.x + a.w / 2, y: a.y + a.h / 2 });
}

const safeToJoin = (p: Player) => p.onGround || p.climbing || p.car >= 0;

export function updateAllies(w: World, dt: number): void {
  const slots = new Map<number, number>();
  for (const a of w.allies) {
    if (a.dead) continue;
    a.animT += dt;
    a.fireCd -= dt;
    a.firingT = Math.max(0, a.firingT - dt);
    a.inv = Math.max(0, a.inv - dt);
    a.hurtT = Math.max(0, a.hurtT - dt);

    let lead = w.players.find((p) => p.id === a.leader && canLead(p));
    if (!lead) {
      lead = nearestLeader(w, a.x, a.y);
      a.leader = lead?.id ?? -1;
    }
    const slot = slots.get(a.leader) ?? 0;
    slots.set(a.leader, slot + 1);

    // fell off the world: wait for the hero to stand somewhere, then climb back at the cost of 1 HP
    if (a.y > w.levelH + 16) {
      if (!lead) killAlly(w, a);
      else if (safeToJoin(lead)) {
        a.inv = 0;
        hurtAlly(w, a, 1);
        if (!a.dead) rejoin(w, a, lead);
      } else {
        a.y = w.levelH + 17;
        a.vy = 0;
      }
      continue;
    }

    move(w, a, lead, slot, dt);

    const target = findTarget(w, a);
    if (target && !a.climbing) shootAt(w, a, target);
    else a.aim = 0;

    // left behind by the scrolling screen: warning bubble, then gone
    const cx = a.x + a.w / 2;
    const off = cx < w.cam.x || cx > w.cam.x + VIEW_W || a.y + a.h < w.cam.y || a.y > w.cam.y + VIEW_H;
    a.goneT = off ? a.goneT + dt : 0;
    if (a.goneT >= GONE_DEATH) {
      killAlly(w, a);
      continue;
    }

    if (lead && !off) {
      const lost = Math.abs(lead.x - a.x) > 150 || Math.abs(lead.y - a.y) > 80;
      a.lostT = lost ? a.lostT + dt : 0;
      if (a.lostT > REJOIN_AFTER && safeToJoin(lead)) rejoin(w, a, lead);
    }
  }
}
