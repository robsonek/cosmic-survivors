/**
 * Pure calculation of player stats from acquired upgrade levels.
 * Upgrade ids must match the definitions in UpgradeSystem.
 */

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

/** Applied after all additive bonuses, so pick order does not matter. */
type StatModifier = (stats: PlayerStats, level: number) => void;

const ADDITIVE: Record<string, StatModifier> = {
  hp_boost: (s, l) => { s.maxHp += 30 * l; },
  hp_regen: (s, l) => { s.regenRate += 2 * l; },
  shield: (s, l) => { s.blockCooldown = 10 - (l - 1) * 2; },
  damage_boost: (s, l) => { s.damageMultiplier += 0.4 * l; },
  // "Reduces fire cooldown by 15%" per level
  fire_rate: (s, l) => { s.fireRateMultiplier /= Math.pow(0.85, l); },
  extra_projectile: (s, l) => { s.additionalProjectiles += l; },
  piercing: (s) => { s.piercingBonus = Infinity; },
  critical_hit: (s, l) => { s.critChance += 0.1 * l; },
  move_speed: (s, l) => { s.speed += 50 * l; },
  xp_magnet: (s, l) => { s.magnetRadius += 60 * l; },
  vampirism: (s, l) => { s.lifeSteal += 0.05 * l; },
  life_steal: (s, l) => { s.lifeSteal += 0.05 * l; },
  explosion: (s, l) => { s.explosionRadius = 60 + 20 * (l - 1); },
  time_slow: (s, l) => { s.enemySlowFactor = 1 - 0.2 * l; s.enemySlowRadius = 250; },
  thorns: (s, l) => { s.thorns += 0.2 * l; },
  lucky: (s, l) => { s.luckyXpChance += 0.1 * l; },
  area_master: (s, l) => { s.areaMultiplier += 0.3 * l; },
};

const MULTIPLICATIVE: Record<string, StatModifier> = {
  glass_cannon: (s, l) => {
    s.damageMultiplier *= 1.5 + 0.25 * (l - 1);
    s.maxHp = Math.round(s.maxHp * (0.75 + 0.03 * (l - 1)));
  },
};

/** Upgrades whose effect depends on live state and is applied outside this module. */
export const DYNAMIC_UPGRADE_IDS: readonly string[] = [
  'double_xp', // UpgradeSystem.addXp
  'berserker', // GameScene.getDamageMultiplier
  'momentum', // GameScene.registerMomentumKill
  'guardian_angel', // GameScene.tryGuardianAngelRevive
];

export const STAT_UPGRADE_IDS: readonly string[] = [
  ...Object.keys(ADDITIVE),
  ...Object.keys(MULTIPLICATIVE),
];

export function computePlayerStats(
  upgrades: readonly { id: string; currentLevel: number }[]
): PlayerStats {
  const stats: PlayerStats = { ...BASE_PLAYER_STATS };
  for (const modifiers of [ADDITIVE, MULTIPLICATIVE]) {
    for (const { id, currentLevel } of upgrades) {
      if (currentLevel > 0) modifiers[id]?.(stats, currentLevel);
    }
  }
  stats.explosionRadius *= stats.areaMultiplier;
  stats.enemySlowRadius *= stats.areaMultiplier;
  return stats;
}
