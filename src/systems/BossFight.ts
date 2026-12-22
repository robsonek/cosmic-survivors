/**
 * Boss attacks, independent of Phaser. Every attack is announced before it can
 * hurt: the boss stands still and charges, then the attack happens, then it rests.
 */

import { wrapAngle } from './EnemyBehavior';

export type BossAttack = 'rings' | 'spiral' | 'summon' | 'laser' | 'strikes';
export type BossStage = 'enter' | 'rest' | 'charge' | 'attack';

interface Point {
  x: number;
  y: number;
}

export interface BossContext {
  boss: Point & { damage: number };
  hpRatio: number;
  player: Point;
  bounds: { width: number; height: number };
  /** Number of enemies alive, so a boss does not flood a crowded arena. */
  enemyCount: number;
  fire(angle: number, speed: number, damage: number): void;
  summon(type: string, position: Point): void;
  hitPlayer(damage: number): void;
  strikeLanded(strike: Strike): void;
  enraged(): void;
}

/** A spot on the ground that explodes when the fuse runs out. */
export interface Strike extends Point {
  radius: number;
  timeLeft: number;
}

/** Damage values are fractions of the boss damage, which grows with waves and difficulty. */
const ATTACKS = {
  rings: { charge: 0.8, duration: 1.4, interval: 0.6, shots: 12, enragedShots: 16, speed: 160, damage: 0.35 },
  spiral: { charge: 0.8, duration: 3.5, interval: 0.16, arms: 3, enragedArms: 4, turnRate: 1.1, speed: 170, damage: 0.35 },
  summon: { charge: 1, duration: 0.3, count: 4, enragedCount: 6, distance: 90, maxEnemies: 60 },
  laser: { charge: 1.3, duration: 2.6, turnRate: 0.45, enragedTurnRate: 0.6, interval: 0.35, damage: 0.3 },
  strikes: { charge: 0.4, duration: 2.2, interval: 0.6, count: 3, enragedCount: 4, radius: 130, damage: 0.6 },
} as const;

const ATTACK_ORDER: Record<string, { normal: readonly BossAttack[]; enraged: readonly BossAttack[] }> = {
  mothership: { normal: ['rings', 'summon', 'spiral'], enraged: ['spiral', 'rings', 'summon'] },
  destroyer: { normal: ['strikes', 'laser'], enraged: ['laser', 'rings', 'strikes'] },
};

export const STRIKE_FUSE = 1.1;
export const LASER_HALF_WIDTH = 12;
export const LASER_LENGTH = 2500;
export const ENRAGE_HP_RATIO = 0.35;
/** Bosses are slow by design, so they fly in faster than they fight. */
export const ENTER_SPEED_FACTOR = 5;
/**
 * Most health a boss can lose per second, as a fraction of its maximum. Strong
 * builds would otherwise kill it before its first attack.
 */
export const MAX_HP_LOSS_PER_SECOND = 0.05;
const REST_SECONDS = 2;
const ENRAGED_REST_SECONDS = 1.1;
/** How deep inside the arena the fight starts. */
const ENTER_MARGIN = 90;
const PLAYER_RADIUS = 14;
/** The arena height the strike radius was designed for; phones are much lower. */
const DESIGN_HEIGHT = 720;
const MIN_STRIKE_RADIUS = 80;

/** Closest point of the laser to the given position. */
export function closestOnLaser(origin: Point, angle: number, to: Point): Point {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const along = Math.max(0, Math.min(LASER_LENGTH, (to.x - origin.x) * cos + (to.y - origin.y) * sin));
  return { x: origin.x + cos * along, y: origin.y + sin * along };
}

export class BossFight {
  stage: BossStage = 'enter';
  attack: BossAttack | null = null;
  isEnraged = false;
  /** Current laser direction; during the charge it shows where the sweep starts. */
  laserAngle = 0;
  /** 1 or -1. */
  laserDirection = 1;
  strikes: Strike[] = [];

  private readonly order: { normal: readonly BossAttack[]; enraged: readonly BossAttack[] };
  private attackIndex = 0;
  private stageTime = 0;
  /** Time until the next shot, ring, strike or laser hit. */
  private tickTimer = 0;
  private ticks = 0;
  private aim = 0;
  /** Fraction of the maximum health that can be taken right now. */
  private damageBudget = MAX_HP_LOSS_PER_SECOND;

  constructor(bossId: string, private readonly random: () => number = Math.random) {
    this.order = ATTACK_ORDER[bossId] ?? ATTACK_ORDER.mothership;
  }

  /** From 0 to 1 while charging, otherwise 0. */
  get chargeProgress(): number {
    if (this.stage !== 'charge' || !this.attack) return 0;
    return Math.min(1, this.stageTime / ATTACKS[this.attack].charge);
  }

  get isLaserOn(): boolean {
    return this.stage === 'attack' && this.attack === 'laser';
  }

  get isLaserVisible(): boolean {
    return this.attack === 'laser' && (this.stage === 'charge' || this.stage === 'attack');
  }

  /** How fast the boss moves compared to its normal speed once it is inside, see flyIn. */
  get speedFactor(): number {
    if (this.stage !== 'rest') return 0;
    return this.isEnraged ? 2.2 : 1.5;
  }

  /** Returns how much of the damage the boss really takes. */
  limitDamage(amount: number, maxHp: number): number {
    const taken = Math.min(amount, this.damageBudget * maxHp);
    this.damageBudget -= taken / maxHp;
    return taken;
  }

  /**
   * Entrance: straight to the middle of the arena. Following the player instead
   * could keep the boss at an edge forever, without ever starting the fight.
   */
  flyIn(boss: Point & { speed: number; facing: number }, bounds: { width: number; height: number }, distanceFactor: number): void {
    boss.facing = Math.atan2(bounds.height / 2 - boss.y, bounds.width / 2 - boss.x);
    boss.x += Math.cos(boss.facing) * boss.speed * ENTER_SPEED_FACTOR * distanceFactor;
    boss.y += Math.sin(boss.facing) * boss.speed * ENTER_SPEED_FACTOR * distanceFactor;
  }

  update(dt: number, context: BossContext): void {
    // Unused budget is kept for up to a second, so single big hits still count
    this.damageBudget = Math.min(MAX_HP_LOSS_PER_SECOND, this.damageBudget + MAX_HP_LOSS_PER_SECOND * dt);
    this.updateStrikes(dt, context);
    if (!this.isEnraged && this.stage !== 'enter' && context.hpRatio <= ENRAGE_HP_RATIO) {
      this.isEnraged = true;
      this.attackIndex = 0;
      context.enraged();
    }

    this.stageTime += dt;
    switch (this.stage) {
      case 'enter': {
        const { boss, bounds } = context;
        if (boss.x >= ENTER_MARGIN && boss.x <= bounds.width - ENTER_MARGIN &&
            boss.y >= ENTER_MARGIN && boss.y <= bounds.height - ENTER_MARGIN) {
          this.enterStage('rest');
        }
        break;
      }
      case 'rest':
        if (this.stageTime >= (this.isEnraged ? ENRAGED_REST_SECONDS : REST_SECONDS)) this.startCharge(context);
        break;
      case 'charge':
        if (this.stageTime >= ATTACKS[this.attack!].charge) {
          this.enterStage('attack');
          this.tickTimer = 0;
          this.ticks = 0;
        }
        break;
      case 'attack':
        this.performAttack(dt, context);
        if (this.stageTime >= ATTACKS[this.attack!].duration) {
          this.enterStage('rest');
          this.attack = null;
        }
        break;
    }
  }

  private enterStage(stage: BossStage): void {
    this.stage = stage;
    this.stageTime = 0;
  }

  private startCharge(context: BossContext): void {
    const order = this.isEnraged ? this.order.enraged : this.order.normal;
    let attack = order[this.attackIndex++ % order.length];
    if (attack === 'summon' && context.enemyCount >= ATTACKS.summon.maxEnemies) attack = 'rings';
    this.attack = attack;
    this.aim = Math.atan2(context.player.y - context.boss.y, context.player.x - context.boss.x);
    if (attack === 'laser') {
      // Starts beside the player and sweeps over them, ending as far on the other side
      this.laserDirection = this.random() < 0.5 ? 1 : -1;
      this.laserAngle = wrapAngle(this.aim - (this.laserDirection * this.laserTurnRate * ATTACKS.laser.duration) / 2);
    }
    this.enterStage('charge');
  }

  private get laserTurnRate(): number {
    return this.isEnraged ? ATTACKS.laser.enragedTurnRate : ATTACKS.laser.turnRate;
  }

  private performAttack(dt: number, context: BossContext): void {
    const { boss, player } = context;
    this.tickTimer -= dt;

    switch (this.attack) {
      case 'rings': {
        if (this.tickTimer > 0) return;
        const config = ATTACKS.rings;
        const shots = this.isEnraged ? config.enragedShots : config.shots;
        // Every other ring is turned by half a gap, so standing still is not safe
        const offset = this.aim + (this.ticks % 2) * (Math.PI / shots);
        this.fireCircle(context, shots, offset, config.speed, config.damage);
        this.nextTick(config.interval);
        break;
      }
      case 'spiral': {
        if (this.tickTimer > 0) return;
        const config = ATTACKS.spiral;
        const offset = this.aim + this.ticks * config.interval * config.turnRate;
        this.fireCircle(context, this.isEnraged ? config.enragedArms : config.arms, offset, config.speed, config.damage);
        this.nextTick(config.interval);
        break;
      }
      case 'summon': {
        if (this.ticks > 0) return;
        const config = ATTACKS.summon;
        const count = this.isEnraged ? config.enragedCount : config.count;
        for (let i = 0; i < count; i++) {
          const angle = this.aim + ((i + 0.5) / count) * Math.PI * 2;
          context.summon('drone', { x: boss.x + Math.cos(angle) * config.distance, y: boss.y + Math.sin(angle) * config.distance });
        }
        this.ticks++;
        break;
      }
      case 'laser': {
        this.laserAngle = wrapAngle(this.laserAngle + this.laserDirection * this.laserTurnRate * dt);
        if (this.tickTimer > 0) return;
        const closest = closestOnLaser(boss, this.laserAngle, player);
        if (Math.hypot(player.x - closest.x, player.y - closest.y) <= LASER_HALF_WIDTH + PLAYER_RADIUS) {
          context.hitPlayer(boss.damage * ATTACKS.laser.damage);
          this.nextTick(ATTACKS.laser.interval);
        }
        break;
      }
      case 'strikes': {
        const config = ATTACKS.strikes;
        if (this.tickTimer > 0 || this.ticks >= (this.isEnraged ? config.enragedCount : config.count)) return;
        const radius = Math.max(MIN_STRIKE_RADIUS, config.radius * Math.min(1, context.bounds.height / DESIGN_HEIGHT));
        this.strikes.push({ x: player.x, y: player.y, radius, timeLeft: STRIKE_FUSE });
        this.nextTick(config.interval);
        break;
      }
    }
  }

  private nextTick(interval: number): void {
    this.ticks++;
    this.tickTimer += interval;
    // The laser only counts down after a hit, so the timer may be far below zero
    if (this.tickTimer <= 0) this.tickTimer = interval;
  }

  private fireCircle(context: BossContext, count: number, offset: number, speed: number, damage: number): void {
    for (let i = 0; i < count; i++) {
      context.fire(offset + (i / count) * Math.PI * 2, speed, context.boss.damage * damage);
    }
  }

  private updateStrikes(dt: number, context: BossContext): void {
    for (const strike of this.strikes) {
      strike.timeLeft -= dt;
      if (strike.timeLeft > 0) continue;
      context.strikeLanded(strike);
      if (Math.hypot(context.player.x - strike.x, context.player.y - strike.y) <= strike.radius) {
        context.hitPlayer(context.boss.damage * ATTACKS.strikes.damage);
      }
    }
    this.strikes = this.strikes.filter((strike) => strike.timeLeft > 0);
  }
}
