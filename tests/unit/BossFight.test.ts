import { describe, expect, it, vi } from 'vitest';
import { BossFight, closestOnLaser, STRIKE_FUSE, type BossAttack, type BossContext } from '../../src/systems/BossFight';

const DT = 1 / 60;

function makeContext(overrides: Partial<Pick<BossContext, 'boss' | 'player' | 'bounds' | 'enemyCount'>> = {}) {
  return {
    boss: { x: 640, y: 200, damage: 100 },
    hpRatio: 1,
    player: { x: 640, y: 500 },
    bounds: { width: 1280, height: 720 },
    enemyCount: 5,
    fire: vi.fn(),
    summon: vi.fn(),
    hitPlayer: vi.fn(),
    strikeLanded: vi.fn(),
    enraged: vi.fn(),
    ...overrides,
  };
}

function run(fight: BossFight, context: BossContext, seconds: number, onStep?: () => void): void {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    fight.update(DT, context);
    onStep?.();
  }
}

/** Runs until the given attack starts being charged. */
function runUntilCharge(fight: BossFight, context: BossContext, attack: BossAttack): void {
  for (let i = 0; i < 60 * 60; i++) {
    fight.update(DT, context);
    if (fight.stage === 'charge' && fight.attack === attack) return;
  }
  throw new Error(`${attack} never started`);
}

describe('BossFight', () => {
  it('flies in fast and does not attack before it is inside the arena', () => {
    const fight = new BossFight('mothership');
    const context = makeContext({ boss: { x: 640, y: -50, damage: 100 } });
    run(fight, context, 10);
    expect(fight.stage).toBe('enter');
    expect(context.fire).not.toHaveBeenCalled();
  });

  it.each([[50, -50], [-50, 670], [1330, 50], [1230, 770]])('starts the fight from any spawn point (%i, %i), wherever the player is', (x, y) => {
    const fight = new BossFight('destroyer');
    const boss = { x, y, damage: 100, speed: 20, facing: 0 };
    const context = makeContext({ boss, player: { x: 40, y: 40 } });
    run(fight, context, 8, () => {
      if (fight.stage === 'enter') fight.flyIn(boss, context.bounds, DT);
    });
    expect(fight.stage).not.toBe('enter');
  });

  it('stands still and does no harm while charging', () => {
    const fight = new BossFight('mothership');
    const context = makeContext();
    runUntilCharge(fight, context, 'rings');
    expect(fight.speedFactor).toBe(0);
    run(fight, context, 0.7);
    expect(fight.chargeProgress).toBeGreaterThan(0.8);
    expect(context.fire).not.toHaveBeenCalled();
  });

  it('mothership rotates bullet rings, drones and a spiral', () => {
    const fight = new BossFight('mothership');
    const context = makeContext();
    const seen: BossAttack[] = [];
    run(fight, context, 25, () => {
      if (fight.attack && seen.at(-1) !== fight.attack) seen.push(fight.attack);
    });
    expect(seen.slice(0, 4)).toEqual(['rings', 'summon', 'spiral', 'rings']);
    expect(context.summon).toHaveBeenCalledWith('drone', expect.anything());
  });

  it('fires exactly three full rings', () => {
    const fight = new BossFight('mothership');
    const context = makeContext();
    runUntilCharge(fight, context, 'rings');
    run(fight, context, 2.5);
    expect(context.fire).toHaveBeenCalledTimes(36);
  });

  it('does not summon into a crowded arena', () => {
    const fight = new BossFight('mothership');
    const context = makeContext({ enemyCount: 80 });
    run(fight, context, 25);
    expect(context.summon).not.toHaveBeenCalled();
  });

  it('strikes hurt a player who stays, but not one who leaves', () => {
    const stays = makeContext();
    const fight = new BossFight('destroyer');
    runUntilCharge(fight, stays, 'strikes');
    run(fight, stays, 0.4 + STRIKE_FUSE + 0.1);
    expect(stays.strikeLanded).toHaveBeenCalledTimes(1);
    expect(stays.hitPlayer).toHaveBeenCalledTimes(1);

    const leaves = makeContext();
    const other = new BossFight('destroyer');
    runUntilCharge(other, leaves, 'strikes');
    run(other, leaves, 4, () => { leaves.player.x += 200 * DT; });
    expect(leaves.strikeLanded).toHaveBeenCalledTimes(3);
    expect(leaves.hitPlayer).not.toHaveBeenCalled();
  });

  it.each([0.1, 0.9])('laser starts beside the player and sweeps over them (random %s)', (random) => {
    const fight = new BossFight('destroyer', () => random);
    const context = makeContext();
    runUntilCharge(fight, context, 'laser');
    context.hitPlayer.mockClear();
    run(fight, context, 1.5);
    expect(context.hitPlayer).not.toHaveBeenCalled();
    run(fight, context, 2.6);
    expect(context.hitPlayer).toHaveBeenCalled();
    expect(context.hitPlayer.mock.calls.length).toBeLessThanOrEqual(2);
  });

  it('gets enraged once, when low on health', () => {
    const fight = new BossFight('destroyer');
    const context = makeContext();
    run(fight, context, 5);
    expect(fight.isEnraged).toBe(false);
    context.hpRatio = 0.3;
    run(fight, context, 20);
    expect(fight.isEnraged).toBe(true);
    expect(context.enraged).toHaveBeenCalledTimes(1);
    expect(context.fire).toHaveBeenCalled();
  });

  it('takes weak damage in full, but survives at least 19 seconds of any damage', () => {
    const weak = new BossFight('mothership');
    expect(weak.limitDamage(30, 1000)).toBe(30);

    const fight = new BossFight('mothership');
    const context = makeContext();
    let hp = 1000;
    let seconds = 0;
    while (hp > 1e-6 && seconds < 60) {
      fight.update(DT, context);
      hp -= fight.limitDamage(5000, 1000);
      seconds += DT;
    }
    expect(seconds).toBeGreaterThan(18.9);
    expect(seconds).toBeLessThan(20.1);
  });

  it('uses smaller strikes on a phone', () => {
    const fight = new BossFight('destroyer');
    const context = makeContext({ bounds: { width: 844, height: 390 }, boss: { x: 400, y: 120, damage: 10 }, player: { x: 400, y: 300 } });
    runUntilCharge(fight, context, 'strikes');
    run(fight, context, 0.6);
    expect(fight.strikes[0].radius).toBe(80);
  });
});

describe('closestOnLaser', () => {
  it('projects onto the beam and never behind the boss', () => {
    expect(closestOnLaser({ x: 0, y: 0 }, 0, { x: 100, y: 40 })).toEqual({ x: 100, y: 0 });
    expect(closestOnLaser({ x: 0, y: 0 }, 0, { x: -100, y: 40 })).toEqual({ x: 0, y: 0 });
  });
});
