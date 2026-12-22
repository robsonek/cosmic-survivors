import { beforeEach, describe, expect, it } from 'vitest';
import { ComboSystem } from '../../src/systems/ComboSystem';
import { getUpgradeSystem } from '../../src/systems/UpgradeSystem';
import { EVOLUTIONS, EVOLUTION_IDS, UPGRADE_VALUES, WEAPON_IDS, WEAPON_LEVELS, describeUpgrade, isEvolutionId, isWeaponId, upgradeValue } from '../../src/systems/upgradeValues';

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
    for (const { id, maxLevel } of system.getAllUpgrades()) {
      if (isEvolutionId(id)) expect(maxLevel).toBe(1);
      else expect(maxLevel).toBe((isWeaponId(id) ? WEAPON_LEVELS[id] : UPGRADE_VALUES[id]).length);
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

describe('weapon evolutions', () => {
  beforeEach(() => system.reset());

  const pick = (...ids: Parameters<typeof system.selectUpgrade>[0][]) => ids.forEach((id) => system.selectUpgrade(id));
  const offered = () => system.getRandomUpgrades(3).map(({ id }) => id);

  it('gives every weapon exactly one evolution with an existing upgrade', () => {
    expect(EVOLUTION_IDS.map((id) => EVOLUTIONS[id].weapon).sort()).toEqual([...WEAPON_IDS].sort());
    for (const id of EVOLUTION_IDS) expect(UPGRADE_VALUES).toHaveProperty(EVOLUTIONS[id].needs);
  });

  it('needs both the highest weapon level and the matching upgrade', () => {
    pick('black_hole', 'black_hole', 'damage_boost');
    expect(system.canEvolve('supernova')).toBe(false);
    pick('black_hole');
    expect(system.canEvolve('supernova')).toBe(true);
    system.reset();
    pick('black_hole', 'black_hole', 'black_hole');
    expect(system.canEvolve('supernova')).toBe(false);
  });

  it('is always offered while possible, and only once', () => {
    pick('black_hole', 'black_hole', 'black_hole', 'damage_boost');
    for (let i = 0; i < 50; i++) {
      const cards = offered();
      expect(cards).toContain('supernova');
      expect(new Set(cards).size).toBe(3);
    }
    pick('supernova');
    for (let i = 0; i < 50; i++) expect(offered()).not.toContain('supernova');
  });

  it('reaches every evolution when more are ready than there are cards', () => {
    for (const id of EVOLUTION_IDS) {
      const { weapon, needs } = EVOLUTIONS[id];
      pick(weapon, weapon, weapon, needs);
    }
    const seen = new Set(Array.from({ length: 200 }, offered).flat());
    expect([...seen].sort()).toEqual([...EVOLUTION_IDS].sort());
  });

  it('is never offered too early', () => {
    pick('black_hole');
    for (let i = 0; i < 50; i++) expect(offered().some((id) => isEvolutionId(id))).toBe(false);
  });

  it('tells on the cards what belongs together', () => {
    expect(system.getEvolutionHint('black_hole')).toBe(`Level 3 evolves with\n${system.getUpgrade('damage_boost')!.name}`);
    expect(system.getEvolutionHint('damage_boost')).toBe('');
    pick('black_hole');
    expect(system.getEvolutionHint('damage_boost')).toBe('Evolves Black Hole');
    pick('damage_boost');
    expect(system.getEvolutionHint('damage_boost')).toBe('');
  });

  it('describes the evolutions with their values', () => {
    for (const id of EVOLUTION_IDS) expect(describeUpgrade(id, 0)).not.toMatch(/[{}]|undefined|NaN/);
    expect(describeUpgrade('frost_cross', 0)).toBe('4 beams in a cross slow enemies by 80%, 105 damage/s');
  });
});
