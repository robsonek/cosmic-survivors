import { beforeEach, describe, expect, it } from 'vitest';
import {
  BASE_PLAYER_STATS,
  DYNAMIC_UPGRADE_IDS,
  STAT_UPGRADE_IDS,
  computePlayerStats,
} from '../../src/systems/PlayerStats';
import { getUpgradeSystem } from '../../src/systems/UpgradeSystem';

const system = getUpgradeSystem();

describe('computePlayerStats', () => {
  beforeEach(() => system.reset());

  it('handles every upgrade the game can offer', () => {
    const offered = system.getAllUpgrades().map((u) => u.id).sort();
    expect([...STAT_UPGRADE_IDS, ...DYNAMIC_UPGRADE_IDS].sort()).toEqual(offered);
  });

  it.each(STAT_UPGRADE_IDS.map((id) => [id]))('%s changes the stats', (id) => {
    expect(computePlayerStats([{ id, currentLevel: 1 }])).not.toEqual(BASE_PLAYER_STATS);
  });

  it('returns base stats without upgrades', () => {
    expect(computePlayerStats([])).toEqual(BASE_PLAYER_STATS);
  });

  it('makes Rapid Fire shoot faster with each level', () => {
    const rate = (currentLevel: number) =>
      computePlayerStats([{ id: 'fire_rate', currentLevel }]).fireRateMultiplier;
    expect(rate(1)).toBeCloseTo(1.5 * 1.4);
    expect(rate(3)).toBeGreaterThan(rate(1));
  });

  it('does not depend on the order in which upgrades were picked', () => {
    const picks = [
      { id: 'glass_cannon', currentLevel: 1 },
      { id: 'hp_boost', currentLevel: 2 },
      { id: 'damage_boost', currentLevel: 1 },
    ] as const;
    const stats = computePlayerStats(picks);
    expect(stats).toEqual(computePlayerStats([...picks].reverse()));
    expect(stats.maxHp).toBe(203); // (150 + 120) * 0.75, rounded
    expect(stats.damageMultiplier).toBeCloseTo(2.4); // 1.6 * 1.5
  });
});
