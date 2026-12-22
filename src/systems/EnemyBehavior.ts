/**
 * Enemy movement and special behaviors, independent of Phaser.
 */

export type EnemyBehaviorId =
  | 'chase' | 'circle' | 'dash' | 'ranged'
  | 'teleport' | 'shield' | 'explode' | 'support';

export interface SteeredEnemy {
  x: number;
  y: number;
  speed: number;
  behavior: EnemyBehaviorId;
  behaviorTimer: number;
  /** Direction the enemy looks at, in radians. */
  facing: number;
  dashTarget?: { x: number; y: number };
}

export interface Bounds {
  width: number;
  height: number;
}

/** Something the scene has to carry out on behalf of the enemy. */
export type EnemyAction = 'shoot' | 'teleported' | 'detonate' | null;

export const TELEPORT_INTERVAL = 3;
export const EXPLOSION_RADIUS = 80;
export const DETONATE_DISTANCE = 45;
export const HEAL_RADIUS = 150;
export const HEAL_PER_SECOND = 5;
export const SHIELD_HALF_ARC = Math.PI / 3;
/** Fraction of damage that gets through a raised shield. */
export const SHIELD_DAMAGE_FACTOR = 0.2;
/** Slow enough for the player to flank the shield. */
const SHIELD_TURN_RATE = 0.8;
const ORBIT_RADIUS = 200;

export function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

function move(enemy: SteeredEnemy, angle: number, distance: number): void {
  enemy.x += Math.cos(angle) * distance;
  enemy.y += Math.sin(angle) * distance;
}

/** Keep the player between min and max distance. */
function keepDistance(enemy: SteeredEnemy, dist: number, angle: number, step: number, min: number, max: number): void {
  if (dist < min) move(enemy, angle, -step);
  else if (dist > max) move(enemy, angle, step);
}

export function stepEnemy(
  enemy: SteeredEnemy,
  player: { x: number; y: number },
  dt: number,
  bounds: Bounds,
  speedFactor = 1,
  random: () => number = Math.random
): EnemyAction {
  enemy.behaviorTimer += dt;

  const angle = Math.atan2(player.y - enemy.y, player.x - enemy.x);
  const dist = Math.hypot(player.x - enemy.x, player.y - enemy.y);
  const step = enemy.speed * speedFactor * dt;
  let action: EnemyAction = null;

  if (enemy.behavior === 'shield') {
    const diff = wrapAngle(angle - enemy.facing);
    const maxTurn = SHIELD_TURN_RATE * dt;
    enemy.facing = wrapAngle(enemy.facing + Math.max(-maxTurn, Math.min(maxTurn, diff)));
  } else {
    enemy.facing = angle;
  }

  switch (enemy.behavior) {
    case 'chase':
    case 'shield':
      move(enemy, angle, Math.min(step, dist));
      break;

    case 'dash': {
      if (!enemy.dashTarget || enemy.behaviorTimer > 2) {
        enemy.dashTarget = { x: player.x, y: player.y };
        enemy.behaviorTimer = 0;
      }
      const dx = enemy.dashTarget.x - enemy.x;
      const dy = enemy.dashTarget.y - enemy.y;
      const dashDist = Math.hypot(dx, dy);
      if (dashDist > 10) move(enemy, Math.atan2(dy, dx), Math.min(step * 3, dashDist));
      break;
    }

    case 'circle':
      if (dist > ORBIT_RADIUS + 50) {
        move(enemy, angle, step);
      } else {
        // Close in on the orbit gradually instead of snapping to it
        const radius = dist > ORBIT_RADIUS
          ? Math.max(ORBIT_RADIUS, dist - step)
          : Math.min(ORBIT_RADIUS, dist + step);
        const orbitAngle = angle + Math.PI + step * 0.01;
        enemy.x = player.x + Math.cos(orbitAngle) * radius;
        enemy.y = player.y + Math.sin(orbitAngle) * radius;
      }
      break;

    case 'ranged':
      keepDistance(enemy, dist, angle, step, 250, 350);
      if (enemy.behaviorTimer > 2) {
        enemy.behaviorTimer = 0;
        action = 'shoot';
      }
      break;

    case 'teleport':
      if (enemy.behaviorTimer >= TELEPORT_INTERVAL) {
        enemy.behaviorTimer = 0;
        const target = random() * Math.PI * 2;
        const distance = 150 + random() * 80;
        const margin = 40;
        enemy.x = Math.max(margin, Math.min(bounds.width - margin, player.x + Math.cos(target) * distance));
        enemy.y = Math.max(margin, Math.min(bounds.height - margin, player.y + Math.sin(target) * distance));
        action = 'teleported';
      } else {
        move(enemy, angle, Math.min(step, dist));
      }
      break;

    case 'explode':
      if (dist <= DETONATE_DISTANCE) action = 'detonate';
      else move(enemy, angle, step);
      break;

    case 'support':
      keepDistance(enemy, dist, angle, step, 260, 340);
      break;
  }

  // Retreating enemies must stay reachable
  if (enemy.behavior === 'ranged' || enemy.behavior === 'support') {
    if (dist < 350) {
      enemy.x = Math.max(20, Math.min(bounds.width - 20, enemy.x));
      enemy.y = Math.max(20, Math.min(bounds.height - 20, enemy.y));
    }
  }

  return action;
}

/** True when a projectile flying with (vx, vy) hits the front of the shield. */
export function hitsShield(facing: number, vx: number, vy: number): boolean {
  return Math.abs(wrapAngle(Math.atan2(-vy, -vx) - facing)) <= SHIELD_HALF_ARC;
}
