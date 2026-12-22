/**
 * Computer player used with `?bot=1`: keeps away from danger and shoots the closest enemy.
 */

interface Point {
  x: number;
  y: number;
}

export interface BotView {
  player: Point;
  hpRatio: number;
  enemies: readonly Point[];
  enemyProjectiles: readonly Point[];
  /** Spots a boss is about to blow up. */
  strikes?: readonly (Point & { radius: number })[];
  /** Closest point of every boss laser, also while it only takes aim. */
  lasers?: readonly Point[];
  pickups: readonly Point[];
  bounds: { width: number; height: number };
}

export interface BotDecision {
  /** Movement direction, a unit vector or zero. */
  moveX: number;
  moveY: number;
  target: Point | null;
  dash: boolean;
  ultimate: boolean;
  bomb: boolean;
  shield: boolean;
}

const DANGER_RADIUS = 260;
const CENTER_PULL_X = 1 / 60000;
const CENTER_PULL_Y = 1 / 40000;
/** Below this the forces roughly cancel out and moving would only cause jitter. */
const MIN_FORCE = 0.0008;
/** Pull towards the closest pickup; a threat within about 150 px outweighs it. */
const PICKUP_PULL = 0.0065;
/** Stronger than everything else: leaving a marked spot comes first. */
const STRIKE_PUSH = 0.05;
const STRIKE_MARGIN = 30;
const LASER_PUSH = 3;

export function decideBotMove(view: BotView): BotDecision {
  const { player, bounds } = view;
  let forceX = 0;
  let forceY = 0;
  let target: Point | null = null;
  let closest = Infinity;
  let inUltimateRange = 0;
  let nearbyShots = 0;

  const flee = (from: Point, dist: number): void => {
    if (dist >= DANGER_RADIUS) return;
    const safeDist = Math.max(dist, 1);
    forceX += (player.x - from.x) / (safeDist * safeDist);
    forceY += (player.y - from.y) / (safeDist * safeDist);
  };

  for (const enemy of view.enemies) {
    const dist = Math.hypot(enemy.x - player.x, enemy.y - player.y);
    flee(enemy, dist);
    if (dist < 300) inUltimateRange++;
    const visible = enemy.x > 0 && enemy.x < bounds.width && enemy.y > 0 && enemy.y < bounds.height;
    if (visible && dist < closest) {
      closest = dist;
      target = enemy;
    }
  }
  for (const shot of view.enemyProjectiles) {
    const dist = Math.hypot(shot.x - player.x, shot.y - player.y);
    flee(shot, dist);
    if (dist < 200) nearbyShots++;
  }

  for (const strike of view.strikes ?? []) {
    const dist = Math.hypot(strike.x - player.x, strike.y - player.y);
    if (dist >= strike.radius + STRIKE_MARGIN) continue;
    // A strike is aimed at the bot itself, so there may be no direction yet: go for the center
    const [toX, toY] = dist > 1
      ? [player.x - strike.x, player.y - strike.y]
      : [bounds.width / 2 - player.x || 1, bounds.height / 2 - player.y];
    const length = Math.hypot(toX, toY);
    forceX += (toX / length) * STRIKE_PUSH;
    forceY += (toY / length) * STRIKE_PUSH;
  }
  for (const laser of view.lasers ?? []) {
    const dist = Math.hypot(laser.x - player.x, laser.y - player.y);
    for (let i = 0; i < LASER_PUSH; i++) flee(laser, dist);
  }

  let pickup: Point | null = null;
  let pickupDist = Infinity;
  for (const item of view.pickups) {
    const dist = Math.hypot(item.x - player.x, item.y - player.y);
    if (dist < pickupDist) {
      pickupDist = dist;
      pickup = item;
    }
  }
  if (pickup && pickupDist > 1) {
    forceX += ((pickup.x - player.x) / pickupDist) * PICKUP_PULL;
    forceY += ((pickup.y - player.y) / pickupDist) * PICKUP_PULL;
  } else {
    // Only when idle: together both pulls could cancel out and leave the bot stuck
    forceX += (bounds.width / 2 - player.x) * CENTER_PULL_X;
    forceY += (bounds.height / 2 - player.y) * CENTER_PULL_Y;
  }

  const force = Math.hypot(forceX, forceY);
  const moving = force > MIN_FORCE;
  return {
    moveX: moving ? forceX / force : 0,
    moveY: moving ? forceY / force : 0,
    target,
    dash: moving && closest < 80,
    ultimate: inUltimateRange >= 4,
    bomb: nearbyShots >= 3 || view.enemies.length >= 12,
    shield: view.hpRatio < 0.5 && closest < 150,
  };
}
