import { describe, expect, it } from 'vitest';
import {
  DETONATE_DISTANCE,
  TELEPORT_INTERVAL,
  hitsShield,
  stepEnemy,
  type EnemyAction,
  type SteeredEnemy,
} from '../../src/systems/EnemyBehavior';
import { BOSS_TYPES, ENEMY_TYPES } from '../../src/systems/WaveManager';

const bounds = { width: 1280, height: 720 };
const player = { x: 640, y: 360 };
const DT = 1 / 60;

function make(overrides: Partial<SteeredEnemy> = {}): SteeredEnemy {
  return { x: -50, y: 360, speed: 100, behavior: 'chase', behaviorTimer: 0, facing: 0, ...overrides };
}

function run(enemy: SteeredEnemy, seconds: number, speedFactor = 1): EnemyAction[] {
  const actions: EnemyAction[] = [];
  for (let i = 0; i < seconds / DT; i++) {
    const action = stepEnemy(enemy, player, DT, bounds, speedFactor, () => 0.5);
    if (action) actions.push(action);
  }
  return actions;
}

describe('stepEnemy', () => {
  it.each(Object.values({ ...ENEMY_TYPES, ...BOSS_TYPES }).map((t) => [t.id, t] as const))(
    '%s enters the arena from its spawn point',
    (_id, type) => {
      const enemy = make({ behavior: type.behavior, speed: type.speed });
      run(enemy, 6);
      expect(enemy.x).toBeGreaterThan(0);
    }
  );

  it('slows down with the speed factor', () => {
    const normal = make();
    const slowed = make();
    run(normal, 1);
    run(slowed, 1, 0.5);
    expect(slowed.x + 50).toBeCloseTo((normal.x + 50) / 2);
  });

  it('teleports on its interval and stays inside the arena', () => {
    const enemy = make({ behavior: 'teleport' });
    expect(run(enemy, TELEPORT_INTERVAL + 0.1)).toEqual(['teleported']);
    expect(enemy.x).toBeGreaterThanOrEqual(40);
    expect(enemy.x).toBeLessThanOrEqual(bounds.width - 40);
  });

  it('detonates next to the player', () => {
    const enemy = make({ behavior: 'explode', x: player.x - DETONATE_DISTANCE + 1 });
    expect(stepEnemy(enemy, player, DT, bounds)).toBe('detonate');
  });

  it('turns a shield too slowly to follow a flanking player', () => {
    const enemy = make({ behavior: 'shield', x: 500, facing: Math.PI });
    run(enemy, 0.5);
    expect(Math.abs(enemy.facing)).toBeGreaterThan(Math.PI / 2);
  });
});

describe('hitsShield', () => {
  it('blocks shots from the front and lets through the ones from behind', () => {
    expect(hitsShield(0, -100, 0)).toBe(true); // looks right, shot flies left
    expect(hitsShield(0, 100, 0)).toBe(false);
    expect(hitsShield(0, 0, -100)).toBe(false);
  });
});
