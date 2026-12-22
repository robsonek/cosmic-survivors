/**
 * Pure calculation of player stats from acquired upgrade levels.
 * Upgrade ids must match the definitions in UpgradeSystem.
 */

import { EVOLUTION_IDS, GLASS_CANNON_HP_PENALTY, WEAPON_IDS, isEvolutionId, isWeaponId, upgradeValue, type StatUpgradeId, type UpgradeId } from './upgradeValues';

export interface PlayerStats {
  maxHp: number;
  speed: number;
  damageMultiplier: number;
  /** Shots per second multiplier - higher is faster. */
  fireRateMultiplier: number;
  magnetRadius: number;
  regenRate: number;
  additionalProjectiles: number;
  piercingBonus: number;
  critChance: number;
  /** Fraction of dealt damage returned as HP. */
  lifeSteal: number;
  /** Fraction of taken damage reflected to the attacker. */
  thorns: number;
  luckyXpChance: number;
  /** Seconds between automatic blocks, 0 when not acquired. */
  blockCooldown: number;
  /** Projectile explosion radius, 0 when not acquired. */
  explosionRadius: number;
  /** Speed multiplier for enemies near the player. */
  enemySlowFactor: number;
  enemySlowRadius: number;
  areaMultiplier: number;
}

export const BASE_PLAYER_STATS: Readonly<PlayerStats> = {
  maxHp: 150,
  speed: 300,
  damageMultiplier: 1,
  fireRateMultiplier: 1.5,
  magnetRadius: 180,
  regenRate: 0,
  additionalProjectiles: 0,
  piercingBonus: 0,
  critChance: 0,
  lifeSteal: 0,
  thorns: 0,
  luckyXpChance: 0,
  blockCooldown: 0,
  explosionRadius: 0,
  enemySlowFactor: 1,
  enemySlowRadius: 0,
  areaMultiplier: 1,
};

/** `value` is the total effect at the current level, see upgradeValues. */
type StatModifier = (stats: PlayerStats, value: number, level: number) => void;

const ADDITIVE: Partial<Record<StatUpgradeId, StatModifier>> = {
  hp_boost: (s, v) => { s.maxHp += v; },
  hp_regen: (s, v) => { s.regenRate += v; },
  shield: (s, v) => { s.blockCooldown = v; },
  damage_boost: (s, v) => { s.damageMultiplier += v; },
  fire_rate: (s, v) => { s.fireRateMultiplier *= 1 + v; },
  extra_projectile: (s, v) => { s.additionalProjectiles += v; },
  piercing: (s, v) => { s.piercingBonus = v; },
  critical_hit: (s, v) => { s.critChance += v; },
  move_speed: (s, v) => { s.speed += v; },
  xp_magnet: (s, v) => { s.magnetRadius += v; },
  vampirism: (s, v) => { s.lifeSteal += v; },
  explosion: (s, v) => { s.explosionRadius = v; },
  time_slow: (s, v) => { s.enemySlowFactor = 1 - v; s.enemySlowRadius = 250; },
  thorns: (s, v) => { s.thorns += v; },
  lucky: (s, v) => { s.luckyXpChance += v; },
  area_master: (s, v) => { s.areaMultiplier += v; },
};

/** Applied after all additive bonuses, so pick order does not matter. */
const MULTIPLICATIVE: Partial<Record<StatUpgradeId, StatModifier>> = {
  glass_cannon: (s, v, level) => {
    s.damageMultiplier *= 1 + v;
    s.maxHp = Math.round(s.maxHp * (1 - GLASS_CANNON_HP_PENALTY[level - 1]));
  },
};

/** Upgrades whose effect depends on live state and is applied outside this module. */
export const DYNAMIC_UPGRADE_IDS: readonly UpgradeId[] = [
  'double_xp', // UpgradeSystem.addXp
  'berserker', // GameScene.getDamageMultiplier
  'momentum', // GameScene.registerMomentumKill
  'guardian_angel', // GameScene.tryGuardianAngelRevive
  ...WEAPON_IDS, // AutoWeapons
  ...EVOLUTION_IDS, // AutoWeapons
];

export const STAT_UPGRADE_IDS = [
  ...Object.keys(ADDITIVE),
  ...Object.keys(MULTIPLICATIVE),
] as StatUpgradeId[];

export function computePlayerStats(
  upgrades: readonly { id: UpgradeId; currentLevel: number }[]
): PlayerStats {
  const stats: PlayerStats = { ...BASE_PLAYER_STATS };
  for (const modifiers of [ADDITIVE, MULTIPLICATIVE]) {
    for (const { id, currentLevel } of upgrades) {
      if (currentLevel > 0 && !isWeaponId(id) && !isEvolutionId(id)) modifiers[id]?.(stats, upgradeValue(id, currentLevel), currentLevel);
    }
  }
  stats.explosionRadius *= stats.areaMultiplier;
  stats.enemySlowRadius *= stats.areaMultiplier;
  return stats;
}
