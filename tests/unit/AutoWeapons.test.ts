import { describe, expect, it, vi } from 'vitest';
import { AutoWeapons, isInBeam, lightningChain, type WeaponContext, type WeaponTarget } from '../../src/systems/AutoWeapons';
import { WEAPON_LEVELS, type WeaponId } from '../../src/systems/upgradeValues';

type Enemy = WeaponTarget & { hp: number };

const enemyAt = (x: number, y: number, extra: Partial<Enemy> = {}): Enemy => ({
  x, y, hp: 1000, hitRadius: 40, isDead: false, isBoss: false, slowTimer: 0, slowFactor: 1, bladeTimer: 0, ...extra,
});

function setup(weapon: WeaponId, enemies: Enemy[], level = 1, fireRate = 1) {
  const weapons = new AutoWeapons<Enemy>();
  const fireMissiles = vi.fn();
  const context: WeaponContext<Enemy> = {
    player: { x: 0, y: 0 },
    enemies,
    levelOf: (id) => (id === weapon ? level : 0),
    fireRate,
    areaMultiplier: 1,
    damage: (enemy, amount) => { enemy.hp -= amount; },
    fireMissiles,
  };
  const run = (seconds: number): void => {
    for (let t = 0; t < seconds; t += 1 / 60) weapons.update(1 / 60, context);
  };
  return { weapons, run, fireMissiles };
}

describe('lightning', () => {
  it('jumps to the closest next enemy and stops at a gap', () => {
    const [a, b, far] = [enemyAt(100, 0), enemyAt(250, 0), enemyAt(700, 0)];
    expect(lightningChain({ x: 0, y: 0 }, [far, b, a], 8)).toEqual([a, b]);
  });

  it('hits at most as many enemies as its level allows', () => {
    const enemies = Array.from({ length: 10 }, (_, i) => enemyAt(50 + i * 20, 0));
    expect(lightningChain({ x: 0, y: 0 }, enemies, 4)).toHaveLength(4);
  });

  it('waits for a target instead of wasting the shot', () => {
    const enemies: Enemy[] = [];
    const { run } = setup('lightning_chain', enemies);
    run(5);
    enemies.push(enemyAt(100, 0));
    run(0.05);
    expect(enemies[0].hp).toBe(1000 - WEAPON_LEVELS.lightning_chain[0].damage);
  });
});

describe('orbital blades', () => {
  it('hurts close enemies repeatedly but not on every frame', () => {
    const enemy = enemyAt(95, 0, { hitRadius: 400 });
    setup('orbital_blades', [enemy]).run(1);
    expect(enemy.hp).toBe(1000 - 3 * WEAPON_LEVELS.orbital_blades[0].damage);
  });

  it('hits more often with a fire rate bonus', () => {
    const enemy = enemyAt(95, 0, { hitRadius: 400 });
    setup('orbital_blades', [enemy], 1, 2).run(1);
    expect(enemy.hp).toBeLessThanOrEqual(1000 - 5 * WEAPON_LEVELS.orbital_blades[0].damage);
  });

  it('leaves distant enemies alone', () => {
    const enemy = enemyAt(400, 0);
    setup('orbital_blades', [enemy]).run(3);
    expect(enemy.hp).toBe(1000);
  });
});

describe('missile swarm', () => {
  it('fires only when there is something to shoot at', () => {
    const enemies: Enemy[] = [];
    const { run, fireMissiles } = setup('missile_swarm', enemies, 2);
    run(3);
    expect(fireMissiles).not.toHaveBeenCalled();
    enemies.push(enemyAt(300, 0));
    run(0.1);
    expect(fireMissiles).toHaveBeenCalledExactlyOnceWith(4, 28);
  });
});

describe('freeze ray', () => {
  it('covers a line in front of the player only', () => {
    expect(isInBeam({ x: 0, y: 0 }, 0, enemyAt(300, 10))).toBe(true);
    expect(isInBeam({ x: 0, y: 0 }, 0, enemyAt(300, 100))).toBe(false);
    expect(isInBeam({ x: 0, y: 0 }, 0, enemyAt(-300, 0))).toBe(false);
  });

  it('damages and slows its target, then pauses', () => {
    const enemy = enemyAt(200, 0);
    const { weapons, run } = setup('freeze_ray', [enemy]);
    run(0.5);
    expect(enemy.hp).toBeLessThan(1000);
    expect(enemy.slowFactor).toBe(0.5);
    run(1);
    expect(weapons.beam).toBeNull();
  });
});

describe('freeze ray without targets', () => {
  it('goes out soon after the last enemy is gone', () => {
    const enemies = [enemyAt(200, 0)];
    const { weapons, run } = setup('freeze_ray', enemies);
    run(0.2);
    expect(weapons.beam).not.toBeNull();
    enemies.pop();
    run(0.25);
    expect(weapons.beam).toBeNull();
  });
});

describe('black hole', () => {
  it('opens in the crowd and pulls everyone but the boss', () => {
    const lonely = enemyAt(-300, 0);
    const crowd = [enemyAt(300, 0), enemyAt(360, 0), enemyAt(300, 80)];
    const boss = enemyAt(300, -100, { isBoss: true });
    const { weapons, run } = setup('black_hole', [lonely, ...crowd, boss]);
    run(1);
    expect(weapons.hole!.x).toBeGreaterThan(200);
    expect(crowd[1].x).toBeLessThan(360);
    expect(boss).toMatchObject({ x: 300, y: -100 });
    expect(boss.hp).toBeLessThan(1000);
    expect(lonely.hp).toBe(1000);
  });
});
