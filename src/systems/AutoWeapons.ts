/**
 * Extra weapons that aim and fire on their own next to the player's laser.
 * Independent of Phaser: the scene supplies enemies and applies the damage,
 * WeaponVisuals draws the public state.
 */

import { WEAPON_LEVELS, type WeaponId } from './upgradeValues';

export interface WeaponTarget {
  x: number;
  y: number;
  hitRadius: number;
  isDead: boolean;
  isBoss: boolean;
  /** Seconds left of the freeze effect and its speed factor. */
  slowTimer: number;
  slowFactor: number;
  /** Seconds until blades can hit this enemy again. */
  bladeTimer: number;
}

export interface WeaponContext<T extends WeaponTarget> {
  player: { x: number; y: number };
  enemies: readonly T[];
  levelOf(id: WeaponId): number;
  /** 1 = base rate, higher shortens the cooldowns. */
  fireRate: number;
  areaMultiplier: number;
  /** `isTick` marks the small, repeated hits of the beam and the black hole. */
  damage(enemy: T, amount: number, color: number, isTick?: boolean): void;
  fireMissiles(count: number, damage: number): void;
}

interface Point {
  x: number;
  y: number;
}

export const WEAPON_COLORS = {
  lightning: 0xb9a0ff,
  blades: 0x39ffd0,
  missiles: 0xff5bd0,
  freeze: 0x8fe9ff,
  blackHole: 0xa040ff,
} as const;

export const LIGHTNING_RANGE = 450;
const LIGHTNING_JUMP = 200;
const LIGHTNING_DECAY = 0.85;
export const LIGHTNING_VISIBLE = 0.18;
const BLADE_SPEED = 3.6;
const BLADE_REACH = 14;
const BLADE_HIT_INTERVAL = 0.4;
export const BEAM_LENGTH = 520;
const BEAM_HALF_WIDTH = 16;
const BEAM_TURN_RATE = 2.5;
/** The last seconds of the beam, when it fades out. */
export const BEAM_FADE = 0.2;
const FREEZE_SECONDS = 1.5;
const HOLE_RANGE = 500;
const HOLE_PULL = 150;
const TICK = 0.2;

const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

function nearest<T extends WeaponTarget>(from: Point, enemies: readonly T[], range: number, skip?: ReadonlySet<T>): T | null {
  let best: T | null = null;
  let bestDistance = range;
  for (const enemy of enemies) {
    if (enemy.isDead || skip?.has(enemy)) continue;
    const d = distance(from, enemy);
    if (d <= bestDistance) {
      best = enemy;
      bestDistance = d;
    }
  }
  return best;
}

/** Enemies hit by one bolt: the nearest one, then always the closest next one. */
export function lightningChain<T extends WeaponTarget>(from: Point, enemies: readonly T[], maxTargets: number): T[] {
  const hit = new Set<T>();
  let next = nearest(from, enemies, LIGHTNING_RANGE);
  while (next) {
    hit.add(next);
    next = hit.size < maxTargets ? nearest(next, enemies, LIGHTNING_JUMP, hit) : null;
  }
  return [...hit];
}

export function isInBeam(from: Point, angle: number, enemy: WeaponTarget): boolean {
  const dx = enemy.x - from.x;
  const dy = enemy.y - from.y;
  const along = dx * Math.cos(angle) + dy * Math.sin(angle);
  const across = Math.abs(dy * Math.cos(angle) - dx * Math.sin(angle));
  return along >= 0 && along <= BEAM_LENGTH && across <= BEAM_HALF_WIDTH + enemy.hitRadius * 0.6;
}

export class AutoWeapons<T extends WeaponTarget> {
  /** Recent lightning bolts, drawn until `ttl` runs out. */
  bolts: { points: Point[]; ttl: number }[] = [];
  blades: Point[] = [];
  bladeAngle = 0;
  beam: { angle: number; timeLeft: number; tick: number } | null = null;
  hole: { x: number; y: number; radius: number; timeLeft: number; tick: number } | null = null;

  private readonly cooldowns: Partial<Record<WeaponId, number>> = {};

  update(dt: number, ctx: WeaponContext<T>): void {
    for (const bolt of this.bolts) bolt.ttl -= dt;
    this.bolts = this.bolts.filter((bolt) => bolt.ttl > 0);

    this.updateLightning(dt, ctx);
    this.updateBlades(dt, ctx);
    this.updateMissiles(dt, ctx);
    this.updateBeam(dt, ctx);
    this.updateHole(dt, ctx);
  }

  /** Counts the cooldown down and tells whether the weapon can fire. */
  private isReady(id: WeaponId, dt: number, fireRate: number): boolean {
    const left = Math.max(0, (this.cooldowns[id] ?? 0) - dt * fireRate);
    this.cooldowns[id] = left;
    return left === 0;
  }

  private updateLightning(dt: number, ctx: WeaponContext<T>): void {
    const level = ctx.levelOf('lightning_chain');
    if (level === 0 || !this.isReady('lightning_chain', dt, ctx.fireRate)) return;
    const { damage, targets, cooldown } = WEAPON_LEVELS.lightning_chain[level - 1];
    const chain = lightningChain(ctx.player, ctx.enemies, targets);
    if (chain.length === 0) return;

    this.cooldowns.lightning_chain = cooldown;
    // Positions are copied first, because damage can remove the enemies
    this.bolts.push({ points: [ctx.player, ...chain].map(({ x, y }) => ({ x, y })), ttl: LIGHTNING_VISIBLE });
    chain.forEach((enemy, i) => ctx.damage(enemy, damage * LIGHTNING_DECAY ** i, WEAPON_COLORS.lightning));
  }

  private updateBlades(dt: number, ctx: WeaponContext<T>): void {
    const level = ctx.levelOf('orbital_blades');
    if (level === 0) {
      this.blades = [];
      return;
    }
    const { damage, count, radius } = WEAPON_LEVELS.orbital_blades[level - 1];
    this.bladeAngle += BLADE_SPEED * ctx.fireRate * dt;
    this.blades = Array.from({ length: count }, (_, i) => {
      const angle = this.bladeAngle + (i / count) * Math.PI * 2;
      return {
        x: ctx.player.x + Math.cos(angle) * radius * ctx.areaMultiplier,
        y: ctx.player.y + Math.sin(angle) * radius * ctx.areaMultiplier,
      };
    });
    for (const enemy of [...ctx.enemies]) {
      if (enemy.isDead) continue;
      enemy.bladeTimer -= dt;
      if (enemy.bladeTimer > 0) continue;
      if (this.blades.some((blade) => distance(blade, enemy) <= BLADE_REACH + enemy.hitRadius * 0.7)) {
        enemy.bladeTimer = BLADE_HIT_INTERVAL / ctx.fireRate;
        ctx.damage(enemy, damage, WEAPON_COLORS.blades);
      }
    }
  }

  private updateMissiles(dt: number, ctx: WeaponContext<T>): void {
    const level = ctx.levelOf('missile_swarm');
    if (level === 0 || !this.isReady('missile_swarm', dt, ctx.fireRate)) return;
    if (!ctx.enemies.some((enemy) => !enemy.isDead)) return;
    const { damage, count, cooldown } = WEAPON_LEVELS.missile_swarm[level - 1];
    this.cooldowns.missile_swarm = cooldown;
    ctx.fireMissiles(count, damage);
  }

  private updateBeam(dt: number, ctx: WeaponContext<T>): void {
    const level = ctx.levelOf('freeze_ray');
    if (level === 0) {
      this.beam = null;
      return;
    }
    const { damage, slow, duration, cooldown } = WEAPON_LEVELS.freeze_ray[level - 1];
    const target = nearest(ctx.player, ctx.enemies, BEAM_LENGTH);

    if (!this.beam) {
      if (!this.isReady('freeze_ray', dt, ctx.fireRate) || !target) return;
      this.beam = { angle: Math.atan2(target.y - ctx.player.y, target.x - ctx.player.x), timeLeft: duration, tick: 0 };
    }

    const beam = this.beam;
    if (target) {
      const wanted = Math.atan2(target.y - ctx.player.y, target.x - ctx.player.x);
      const diff = Math.atan2(Math.sin(wanted - beam.angle), Math.cos(wanted - beam.angle));
      beam.angle += Math.max(-BEAM_TURN_RATE * dt, Math.min(BEAM_TURN_RATE * dt, diff));
    } else {
      // Nothing left to hit: fade out instead of shining into empty space
      beam.timeLeft = Math.min(beam.timeLeft, BEAM_FADE);
    }
    beam.tick -= dt;
    if (beam.tick <= 0) {
      beam.tick += TICK;
      for (const enemy of [...ctx.enemies]) {
        if (enemy.isDead || !isInBeam(ctx.player, beam.angle, enemy)) continue;
        enemy.slowTimer = FREEZE_SECONDS;
        enemy.slowFactor = 1 - slow;
        ctx.damage(enemy, damage * TICK, WEAPON_COLORS.freeze, true);
      }
    }
    beam.timeLeft -= dt;
    if (beam.timeLeft <= 0) {
      this.beam = null;
      this.cooldowns.freeze_ray = cooldown;
    }
  }

  private updateHole(dt: number, ctx: WeaponContext<T>): void {
    const level = ctx.levelOf('black_hole');
    if (level === 0) {
      this.hole = null;
      return;
    }
    const { damage, radius, duration, cooldown } = WEAPON_LEVELS.black_hole[level - 1];

    if (!this.hole) {
      if (!this.isReady('black_hole', dt, ctx.fireRate)) return;
      const center = this.densestSpot(ctx, radius * ctx.areaMultiplier);
      if (!center) return;
      this.hole = { x: center.x, y: center.y, radius: radius * ctx.areaMultiplier, timeLeft: duration, tick: 0 };
    }

    const hole = this.hole;
    hole.tick -= dt;
    const hits = hole.tick <= 0;
    if (hits) hole.tick += TICK;
    for (const enemy of [...ctx.enemies]) {
      const d = distance(hole, enemy);
      if (enemy.isDead || d > hole.radius) continue;
      if (!enemy.isBoss && d > 1) {
        const pull = Math.min(d, HOLE_PULL * dt);
        enemy.x += ((hole.x - enemy.x) / d) * pull;
        enemy.y += ((hole.y - enemy.y) / d) * pull;
      }
      if (hits) ctx.damage(enemy, damage * TICK, WEAPON_COLORS.blackHole, true);
    }
    hole.timeLeft -= dt;
    if (hole.timeLeft <= 0) {
      this.hole = null;
      this.cooldowns.black_hole = cooldown;
    }
  }

  /** The enemy in range with the most others around it. */
  private densestSpot(ctx: WeaponContext<T>, radius: number): T | null {
    let best: T | null = null;
    let bestCount = 0;
    for (const enemy of ctx.enemies) {
      if (enemy.isDead || distance(ctx.player, enemy) > HOLE_RANGE) continue;
      const count = ctx.enemies.filter((other) => distance(enemy, other) <= radius).length;
      if (count > bestCount) {
        best = enemy;
        bestCount = count;
      }
    }
    return best;
  }
}
