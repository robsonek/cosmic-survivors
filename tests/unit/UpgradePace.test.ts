import { beforeEach, describe, expect, it } from 'vitest';
import { ComboSystem } from '../../src/systems/ComboSystem';
import { getUpgradeSystem } from '../../src/systems/UpgradeSystem';
import { UPGRADE_VALUES, WEAPON_LEVELS, describeUpgrade, isWeaponId, upgradeValue } from '../../src/systems/upgradeValues';

const system = getUpgradeSystem();

describe('upgrade pace', () => {
  beforeEach(() => system.reset());

  it('needs more XP for every next level', () => {
    const costs = Array.from({ length: 50 }, (_, i) => system.getXpRequiredForLevel(i + 2));
    expect(costs[0]).toBe(120);
    for (let i = 1; i < costs.length; i++) expect(costs[i]).toBeGreaterThan(costs[i - 1]);
  });

  it('levels up once when exactly the required XP is collected', () => {
    system.addXp(system.xpToNextLevel);
    expect(system.level).toBe(2);
    expect(system.currentXp).toBe(0);
  });

  it('never gives more than double XP for a long combo', () => {
    const combo = ComboSystem.getInstance();
    let bonus = 0;
    for (let i = 0; i < 400; i++) bonus = combo.registerKill(100);
    expect(bonus).toBe(100);
  });
});

describe('upgrade values', () => {
  beforeEach(() => system.reset());

  it('gives every upgrade as many levels as it has values', () => {
    for (const upgrade of system.getAllUpgrades()) {
      expect(upgrade.maxLevel).toBe(
        (isWeaponId(upgrade.id) ? WEAPON_LEVELS[upgrade.id] : UPGRADE_VALUES[upgrade.id]).length
      );
    }
  });

  it('is 0 before the upgrade is acquired', () => {
    expect(upgradeValue('damage_boost', 0)).toBe(0);
    expect(upgradeValue('damage_boost', 3)).toBe(1.8);
  });

  it('shows the change on the card', () => {
    expect(describeUpgrade('damage_boost', 0)).toBe('Damage +60%');
    expect(describeUpgrade('damage_boost', 1)).toBe('Damage +60% → 120%');
    expect(describeUpgrade('glass_cannon', 0)).toBe('Damage +50%, max HP -25%');
    expect(describeUpgrade('piercing', 0)).toBe('Projectiles pass through enemies');
    expect(describeUpgrade('orbital_blades', 0)).toBe('2 blades circle the ship, 16 damage');
    expect(describeUpgrade('orbital_blades', 1)).toBe('2 → 3 blades circle the ship, 16 → 24 damage');
  });

  it('offers only weapons until one is picked', () => {
    expect(system.getRandomUpgrades(3).every((u) => isWeaponId(u.id))).toBe(true);
    system.selectUpgrade('freeze_ray');
    const offered = Array.from({ length: 50 }, () => system.getRandomUpgrades(3)).flat();
    expect(offered.some((u) => !isWeaponId(u.id))).toBe(true);
  });
});
