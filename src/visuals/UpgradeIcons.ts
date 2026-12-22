/** Neon line icons of upgrades and weapons, drawn once as textures from SVG paths. */

import type * as Phaser from 'phaser';
import { WEAPON_COLORS } from '../systems/AutoWeapons';
import type { UpgradeId } from '../systems/upgradeValues';

interface IconSpec {
  /** SVG path in a 64 x 64 box. */
  path: string;
  color: number;
  /** Draw the path this many times, rotated around the center. */
  repeat?: number;
  /** Extra path drawn once. */
  center?: string;
}

const DEFENSE = 0x39ff88;
const OFFENSE = 0xff5b6e;
const UTILITY = 0xffe14d;
const SPECIAL = 0xc77dff;

const circle = (radius: number): string => `M${32 - radius} 32a${radius} ${radius} 0 1 0 ${radius * 2} 0a${radius} ${radius} 0 1 0 ${-radius * 2} 0`;

export const UPGRADE_ICONS: Readonly<Record<UpgradeId, IconSpec>> = {
  hp_boost: { color: DEFENSE, path: 'M32 54L10 31A12 12 0 0 1 32 19A12 12 0 0 1 54 31Z' },
  hp_regen: { color: DEFENSE, path: 'M25 12H39V25H52V39H39V52H25V39H12V25H25Z' },
  shield: { color: DEFENSE, path: 'M32 9L52 17V32C52 44 42 51 32 56C22 51 12 44 12 32V17Z M32 20V44 M22 30H42' },
  thorns: { color: DEFENSE, path: 'M26 16L32 5L38 16', repeat: 6, center: circle(13) },
  guardian_angel: { color: DEFENSE, path: 'M22 11a10 4 0 1 0 20 0a10 4 0 1 0-20 0 M32 24V56 M32 30C22 20 12 24 7 20C7 36 18 46 32 46 M32 30C42 20 52 24 57 20C57 36 46 46 32 46' },
  damage_boost: { color: OFFENSE, path: 'M54 10L42 13L20 37L27 44L51 22Z M13 35L29 51 M20 44L10 54' },
  fire_rate: { color: OFFENSE, path: 'M11 16L25 32L11 48 M25 16L39 32L25 48 M39 16L53 32L39 48' },
  extra_projectile: { color: OFFENSE, path: 'M32 8V38 M16 14L25 40 M48 14L39 40 M26 50a6 6 0 1 0 12 0a6 6 0 1 0-12 0' },
  piercing: { color: OFFENSE, path: 'M6 32H56 M46 22L56 32L46 42 M35 17A15 15 0 1 0 35 47' },
  critical_hit: { color: OFFENSE, path: 'M32 6V22', repeat: 4, center: circle(17) },
  berserker: { color: OFFENSE, path: 'M33 7C36 20 50 26 49 41A17 17 0 0 1 15 41C15 33 21 29 21 20C28 25 31 18 33 7Z M32 34C38 41 38 47 32 52' },
  area_master: { color: OFFENSE, path: circle(24), center: `${circle(14)}${circle(4)}` },
  move_speed: { color: UTILITY, path: 'M12 34L32 12L52 34 M12 52L32 30L52 52' },
  xp_magnet: { color: UTILITY, path: 'M12 10V34A20 20 0 0 0 52 34V10H39V34A7 7 0 0 1 25 34V10Z M12 21H25 M39 21H52' },
  double_xp: { color: UTILITY, path: 'M23 10L36 32L23 54L10 32Z M37 16L42 10L55 32L42 54L37 48' },
  lucky: { color: UTILITY, path: 'M32 30C20 24 22 8 32 15C42 8 44 24 32 30', repeat: 4 },
  momentum: { color: UTILITY, path: 'M6 20H28 M12 32H36 M6 44H28 M36 14L56 32L36 50' },
  vampirism: { color: SPECIAL, path: 'M32 8C42 22 49 31 49 40A17 17 0 0 1 15 40C15 31 22 22 32 8Z M24 40A8 8 0 0 0 32 48' },
  explosion: { color: SPECIAL, path: 'M32 6L38 20L52 12L45 26L59 32L45 38L52 52L38 44L32 58L26 44L12 52L19 38L5 32L19 26L12 12L26 20Z', center: circle(5) },
  time_slow: { color: SPECIAL, path: 'M16 9H48 M16 55H48 M20 9C20 27 44 37 44 55 M44 9C44 27 20 37 20 55' },
  glass_cannon: { color: SPECIAL, path: 'M18 12H46L57 27L32 55L7 27Z M7 27H57 M24 27L32 55L40 27L32 12Z' },
  lightning_chain: { color: WEAPON_COLORS.lightning, path: 'M37 5L15 36H30L26 59L49 26H34Z' },
  orbital_blades: { color: WEAPON_COLORS.blades, path: 'M32 5C46 8 53 17 52 28C46 19 40 16 30 16Z', repeat: 3, center: circle(6) },
  missile_swarm: { color: WEAPON_COLORS.missiles, path: 'M32 6C41 15 43 26 41 39H23C21 26 23 15 32 6Z M23 29L12 42V50L24 43 M41 29L52 42V50L40 43 M27 45L32 58L37 45' },
  freeze_ray: { color: WEAPON_COLORS.freeze, path: 'M32 32V6 M25 10L32 17L39 10', repeat: 6 },
  black_hole: { color: WEAPON_COLORS.blackHole, path: 'M32 20C46 14 57 24 54 40', repeat: 3, center: circle(8) },
  thunderstorm: { color: WEAPON_COLORS.lightning, path: 'M18 34A11 11 0 0 1 19 13A14 14 0 0 1 45 13A11 11 0 0 1 48 34 M35 22L23 41H32L28 59L43 35H34Z' },
  blade_storm: { color: WEAPON_COLORS.blades, path: 'M32 13C41 15 45 20 44 27C40 22 37 20 30 20Z M32 3A29 29 0 0 1 52 11', repeat: 3, center: circle(4) },
  warhead_swarm: { color: WEAPON_COLORS.missiles, path: 'M32 4C37 9 38 16 37 23H27C26 16 27 9 32 4Z M27 18L21 24 M37 18L43 24', repeat: 3, center: circle(5) },
  frost_cross: { color: WEAPON_COLORS.freeze, path: 'M32 23V4 M25 9L32 16L39 9 M41 23L47 17', repeat: 4, center: circle(9) },
  supernova: { color: WEAPON_COLORS.nova, path: 'M32 3L35 17L32 21L29 17Z', repeat: 8, center: circle(8) },
};

export const upgradeIconKey = (id: UpgradeId): string => `icon_${id}`;

/** Twice the size used on the cards, so the lines stay sharp when scaled up. */
const TEXTURE_SIZE = 160;
const PADDING = 20;

export function createUpgradeIcons(scene: Phaser.Scene): void {
  for (const [id, { path, color, repeat = 1, center }] of Object.entries(UPGRADE_ICONS)) {
    const key = upgradeIconKey(id as UpgradeId);
    if (scene.textures.exists(key)) continue;
    const texture = scene.textures.createCanvas(key, TEXTURE_SIZE, TEXTURE_SIZE);
    if (!texture) continue;

    const ctx = texture.context;
    const css = `#${color.toString(16).padStart(6, '0')}`;
    const scale = (TEXTURE_SIZE - PADDING * 2) / 64;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const [style, width, blur] of [[css, 4, 14], [css, 3, 5], ['#ffffff', 1.3, 0]] as const) {
      ctx.strokeStyle = style;
      ctx.lineWidth = width;
      ctx.shadowColor = css;
      ctx.shadowBlur = blur;
      for (let i = 0; i < repeat; i++) {
        ctx.setTransform(scale, 0, 0, scale, TEXTURE_SIZE / 2, TEXTURE_SIZE / 2);
        ctx.rotate((i / repeat) * Math.PI * 2);
        ctx.translate(-32, -32);
        ctx.stroke(new Path2D(path));
        if (center && i === 0) ctx.stroke(new Path2D(center));
      }
    }
    texture.refresh();
  }
}
