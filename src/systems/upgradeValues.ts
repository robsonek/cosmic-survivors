/** Automatic weapons, one entry per level. Damage is per hit, for the beam and the black hole per second. */
export const WEAPON_LEVELS = {
  lightning_chain: [
    { damage: 30, targets: 4, cooldown: 1.6 },
    { damage: 45, targets: 6, cooldown: 1.4 },
    { damage: 65, targets: 8, cooldown: 1.2 },
  ],
  orbital_blades: [
    { damage: 16, count: 2, radius: 95 },
    { damage: 24, count: 3, radius: 105 },
    { damage: 34, count: 4, radius: 115 },
  ],
  missile_swarm: [
    { damage: 20, count: 3, cooldown: 2.4 },
    { damage: 28, count: 4, cooldown: 2.2 },
    { damage: 38, count: 6, cooldown: 2 },
  ],
  freeze_ray: [
    { damage: 40, slow: 0.5, duration: 1, cooldown: 3 },
    { damage: 60, slow: 0.6, duration: 1.3, cooldown: 2.7 },
    { damage: 85, slow: 0.7, duration: 1.6, cooldown: 2.4 },
  ],
  black_hole: [
    { damage: 30, radius: 140, duration: 2.5, cooldown: 6 },
    { damage: 45, radius: 165, duration: 3, cooldown: 5.5 },
    { damage: 65, radius: 190, duration: 3.5, cooldown: 5 },
  ],
} as const satisfies Record<string, readonly Record<string, number>[]>;

export type WeaponId = keyof typeof WEAPON_LEVELS;
export const WEAPON_IDS = Object.keys(WEAPON_LEVELS) as WeaponId[];

export function isWeaponId(id: string): id is WeaponId {
  return id in WEAPON_LEVELS;
}

/**
 * Final forms of the weapons. A weapon at its highest level evolves when the
 * player also owns the matching upgrade, at any level.
 */
export const EVOLUTIONS = {
  thunderstorm: {
    weapon: 'lightning_chain', needs: 'critical_hit',
    stats: { damage: 75, targets: 8, cooldown: 1, bolts: 3 },
    text: '{bolts} bolts at once, each through {targets} enemies, {damage} damage',
  },
  blade_storm: {
    weapon: 'orbital_blades', needs: 'fire_rate',
    stats: { damage: 42, count: 4, radius: 115, outerCount: 6, outerRadius: 190 },
    text: 'A second ring of {outerCount} blades spins the other way, {damage} damage',
  },
  warhead_swarm: {
    weapon: 'missile_swarm', needs: 'extra_projectile',
    stats: { damage: 42, count: 9, cooldown: 1.8, blast: 90 },
    text: 'Fires {count} missiles that explode on impact, {damage} damage',
  },
  frost_cross: {
    weapon: 'freeze_ray', needs: 'area_master',
    stats: { damage: 105, slow: 0.8, duration: 2, cooldown: 2.2, beams: 4 },
    text: '{beams} beams in a cross slow enemies by {slow}, {damage} damage/s',
  },
  supernova: {
    weapon: 'black_hole', needs: 'damage_boost',
    stats: { damage: 85, radius: 200, duration: 3.5, cooldown: 4.5, burst: 350 },
    text: 'The black hole ends in an explosion, {burst} damage',
  },
} as const satisfies Record<string, { weapon: WeaponId; needs: string; stats: Record<string, number>; text: string }>;

export type EvolutionId = keyof typeof EVOLUTIONS;
export const EVOLUTION_IDS = Object.keys(EVOLUTIONS) as EvolutionId[];

export function isEvolutionId(id: string): id is EvolutionId {
  return id in EVOLUTIONS;
}

/** The evolution a weapon leads to. */
export function evolutionOf(weapon: WeaponId): EvolutionId {
  return EVOLUTION_IDS.find((id) => EVOLUTIONS[id].weapon === weapon)!;
}

/** Card text of the weapons; {name} is replaced with the value from WEAPON_LEVELS. */
const WEAPON_TEXT: Record<WeaponId, string> = {
  lightning_chain: 'Lightning jumps between {targets} enemies, {damage} damage',
  orbital_blades: '{count} blades circle the ship, {damage} damage',
  missile_swarm: 'Fires {count} homing missiles, {damage} damage',
  freeze_ray: 'Beam slows enemies by {slow}, {damage} damage/s',
  black_hole: 'Pulls enemies in, {damage} damage/s, radius {radius}',
};

/**
 * Strength of every stat upgrade: one entry per level, each holding the TOTAL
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

export type StatUpgradeId = keyof typeof UPGRADE_VALUES;
export type UpgradeId = StatUpgradeId | WeaponId | EvolutionId;

export function maxUpgradeLevel(id: UpgradeId): number {
  if (isEvolutionId(id)) return 1;
  return isWeaponId(id) ? WEAPON_LEVELS[id].length : UPGRADE_VALUES[id].length;
}

/** Max HP lost with Glass Cannon, per level. */
export const GLASS_CANNON_HP_PENALTY = [0.25, 0.2, 0.15] as const;
/** Kills needed to reach the full Momentum bonus. */
export const MOMENTUM_KILLS_TO_MAX = 5;

/** Value at the given level, 0 when the upgrade is not acquired. */
export function upgradeValue(id: StatUpgradeId, level: number): number {
  const values: readonly number[] = UPGRADE_VALUES[id];
  return level > 0 ? values[Math.min(level, values.length) - 1] : 0;
}

const percent = (value: number): string => `${Math.round(value * 100)}%`;
const plain = (value: number): string => `${value}`;

/** Card text; `#` is replaced with the value, or "old → new" from level 2 up. */
const CARD_TEXT: Record<StatUpgradeId, { text: string; format: (value: number) => string }> = {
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

function describeWeapon(id: WeaponId, currentLevel: number): string {
  const levels: readonly Record<string, number>[] = WEAPON_LEVELS[id];
  const next = levels[Math.min(currentLevel, levels.length - 1)];
  const current = currentLevel > 0 ? levels[currentLevel - 1] : next;
  return WEAPON_TEXT[id].replace(/\{(\w+)\}/g, (_, key: string) => {
    const format = key === 'slow' ? percent : plain;
    return current[key] === next[key] ? format(next[key]) : `${format(current[key])} → ${format(next[key])}`;
  });
}

function describeEvolution(id: EvolutionId): string {
  const { text, stats }: { text: string; stats: Record<string, number> } = EVOLUTIONS[id];
  return text.replace(/\{(\w+)\}/g, (_, key: string) => (key === 'slow' ? percent : plain)(stats[key]));
}

/** What the player gets by picking this upgrade at its current level. */
export function describeUpgrade(id: UpgradeId, currentLevel: number): string {
  if (isEvolutionId(id)) return describeEvolution(id);
  if (isWeaponId(id)) return describeWeapon(id, currentLevel);
  const { text, format } = CARD_TEXT[id];
  const next = format(upgradeValue(id, currentLevel + 1));
  const value = currentLevel > 0 ? `${format(upgradeValue(id, currentLevel))} → ${next}` : next;
  const description = text.replace('#', value);
  if (id !== 'glass_cannon') return description;
  const penalty = GLASS_CANNON_HP_PENALTY[Math.min(currentLevel, GLASS_CANNON_HP_PENALTY.length - 1)];
  return `${description}, max HP -${percent(penalty)}`;
}
