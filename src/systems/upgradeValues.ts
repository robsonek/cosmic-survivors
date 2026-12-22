/**
 * Strength of every upgrade: one entry per level, each holding the TOTAL
 * effect at that level. The number of entries is the maximum level.
 * Both the stats and the card descriptions read from here.
 */
export const UPGRADE_VALUES = {
  /** Extra max HP */
  hp_boost: [60, 120, 180],
  /** HP per second */
  hp_regen: [3, 6, 9],
  /** Seconds between automatic blocks */
  shield: [10, 7, 4],
  damage_boost: [0.6, 1.2, 1.8],
  fire_rate: [0.4, 0.8, 1.2],
  extra_projectile: [1, 2, 3],
  piercing: [Infinity],
  critical_hit: [0.15, 0.3, 0.45],
  move_speed: [60, 120, 180],
  /** Extra pickup radius */
  xp_magnet: [100, 200, 300],
  /** Fraction of dealt damage returned as HP */
  vampirism: [0.05, 0.1, 0.15],
  /** Explosion radius */
  explosion: [80, 110, 140],
  time_slow: [0.2, 0.4, 0.6],
  double_xp: [0.2, 0.4, 0.6],
  thorns: [0.4, 0.8, 1.2],
  lucky: [0.15, 0.3, 0.45],
  /** Extra damage when almost out of HP */
  berserker: [0.5, 1, 1.5],
  /** Fraction of max HP after a revive */
  guardian_angel: [0.4, 0.6, 0.8],
  /** Maximum speed bonus; one kill gives a fifth of it */
  momentum: [0.15, 0.3, 0.45],
  glass_cannon: [0.5, 1, 1.5],
  area_master: [0.4, 0.8, 1.2],
} as const satisfies Record<string, readonly number[]>;

export type UpgradeId = keyof typeof UPGRADE_VALUES;

/** Max HP lost with Glass Cannon, per level. */
export const GLASS_CANNON_HP_PENALTY = [0.25, 0.2, 0.15] as const;
/** Kills needed to reach the full Momentum bonus. */
export const MOMENTUM_KILLS_TO_MAX = 5;

/** Value at the given level, 0 when the upgrade is not acquired. */
export function upgradeValue(id: UpgradeId, level: number): number {
  const values: readonly number[] = UPGRADE_VALUES[id];
  return level > 0 ? values[Math.min(level, values.length) - 1] : 0;
}

const percent = (value: number): string => `${Math.round(value * 100)}%`;
const plain = (value: number): string => `${value}`;

/** Card text; `#` is replaced with the value, or "old → new" from level 2 up. */
const CARD_TEXT: Record<UpgradeId, { text: string; format: (value: number) => string }> = {
  hp_boost: { text: 'Max HP +#', format: plain },
  hp_regen: { text: 'Regenerate # HP per second', format: plain },
  shield: { text: 'Block 1 hit every # seconds', format: plain },
  damage_boost: { text: 'Damage +#', format: percent },
  fire_rate: { text: 'Fire rate +#', format: percent },
  extra_projectile: { text: 'Extra projectiles: #', format: plain },
  piercing: { text: 'Projectiles pass through enemies', format: plain },
  critical_hit: { text: '# chance for 2x damage', format: percent },
  move_speed: { text: 'Movement speed +#', format: plain },
  xp_magnet: { text: 'XP pickup range +#', format: plain },
  vampirism: { text: 'Heal # of damage dealt', format: percent },
  explosion: { text: 'Projectiles explode, radius #', format: plain },
  time_slow: { text: 'Slow nearby enemies by #', format: percent },
  double_xp: { text: 'Gain # more XP', format: percent },
  thorns: { text: 'Reflect # damage to attackers', format: percent },
  lucky: { text: '# chance for double XP', format: percent },
  berserker: { text: 'Up to +# damage at low HP', format: percent },
  guardian_angel: { text: 'Revive once with # HP', format: percent },
  momentum: { text: 'Speed up to +# from kills', format: percent },
  glass_cannon: { text: 'Damage +#', format: percent },
  area_master: { text: 'Area effects +#', format: percent },
};

/** What the player gets by picking this upgrade at its current level. */
export function describeUpgrade(id: UpgradeId, currentLevel: number): string {
  const { text, format } = CARD_TEXT[id];
  const next = format(upgradeValue(id, currentLevel + 1));
  const value = currentLevel > 0 ? `${format(upgradeValue(id, currentLevel))} → ${next}` : next;
  const description = text.replace('#', value);
  if (id !== 'glass_cannon') return description;
  const penalty = GLASS_CANNON_HP_PENALTY[Math.min(currentLevel, GLASS_CANNON_HP_PENALTY.length - 1)];
  return `${description}, max HP -${percent(penalty)}`;
}
