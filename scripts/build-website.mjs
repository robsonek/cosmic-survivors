/**
 * Fills the placeholders of website/index.html with ships, icons and numbers taken
 * from the game code, so the page cannot promise something the game does not do.
 * Usage: node scripts/build-website.mjs <output directory>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';

// Some game modules read their saved data as soon as they are loaded
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: () => null, setItem: () => {} }, configurable: true });

const outDir = process.argv[2] ?? 'dist';
const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const load = (path) => vite.ssrLoadModule(path);

const [ships, icons, values, upgrades, waves, difficulty] = await Promise.all([
  load('/src/visuals/NeonShips.ts'),
  load('/src/visuals/UpgradeIcons.ts'),
  load('/src/systems/upgradeValues.ts'),
  load('/src/systems/UpgradeSystem.ts'),
  load('/src/systems/WaveManager.ts'),
  load('/src/systems/DifficultySystem.ts'),
]);

const css = (color) => `#${color.toString(16).padStart(6, '0')}`;
const mirror = (points) => points.map(([x, y]) => [-x, y]);
const toPath = (points, close = false) => `M${points.map(([x, y]) => `${+(x * 100).toFixed(1)} ${+(y * 100).toFixed(1)}`).join('L')}${close ? 'Z' : ''}`;

/** The same outline as in the game; 100 units are half a ship. Enemies face down, as on the arena. */
function shipSvg(key, pixels, facesDown = true) {
  const { hull, details = [], cores = [], color } = ships.SHIP_SPECS[key];
  const outline = toPath([...hull, ...mirror(hull).reverse()], true);
  const inner = details.flatMap((line) => [toPath(line), toPath(mirror(line))]).join('');
  const dots = cores.flatMap(([x, y, r]) => (x === 0 ? [[0, y, r]] : [[x, y, r], [-x, y, r]]))
    .map(([x, y, r]) => `<circle cx="${x * 100}" cy="${y * 100}" r="${r * 100}"/>`).join('');
  return `<svg class="ship" style="--c:${css(color)}" width="${Math.round(pixels * 1.25)}" height="${Math.round(pixels * 1.15)}" viewBox="-125 -115 250 230" aria-hidden="true"><g${facesDown ? ' transform="rotate(180)"' : ''}><path class="glow wide" d="${outline}"/><path class="glow" d="${outline}"/><path class="hull" d="${outline}"/><path class="inner" d="${inner}"/>${dots}</g></svg>`;
}

function iconSvg(id) {
  const { path, color, repeat = 1, center = '' } = icons.UPGRADE_ICONS[id];
  const copies = Array.from({ length: repeat }, (_, i) => `<path d="${path}"${i ? ` transform="rotate(${(360 / repeat) * i} 32 32)"` : ''}/>`).join('');
  return `<svg class="icon" style="--c:${css(color)}" viewBox="0 0 64 64" aria-hidden="true">${copies}${center ? `<path d="${center}"/>` : ''}</svg>`;
}

const ENEMY_TEXT = {
  swarm: 'Tiny and quick.',
  exploder: 'Blows up when it dies or gets close.',
  charger: 'Picks a spot and dashes at it.',
  drone: 'Flies straight at you.',
  shooter: 'Keeps its distance and fires.',
  teleporter: 'Jumps close to you every 3 seconds.',
  healer: 'Repairs everything around it. Kill it first.',
  shielder: 'Its front shield stops most of the damage. Get around it.',
  splitter: 'Breaks into two or three smaller ones.',
  tank: 'Slow, and takes a lot of shots.',
};
const enemies = Object.entries(ENEMY_TEXT).map(([id, text]) => {
  const type = waves.ENEMY_TYPES[id];
  return `<li>${shipSvg(type.texture, ships.SHIP_SIZE * type.scale)}<div><h3>${type.name}</h3><p>${text}</p></div></li>`;
}).join('\n');

const allUpgrades = upgrades.getUpgradeSystem().getAllUpgrades();
const nameOf = (id) => allUpgrades.find((upgrade) => upgrade.id === id).name;

const WEAPON_TEXT = {
  lightning_chain: 'Strikes the closest enemy and jumps on to the next ones.',
  orbital_blades: 'Circle the ship and cut whatever comes near.',
  missile_swarm: 'Leave in every direction, then turn towards a target.',
  freeze_ray: 'Burns everything in its path and slows it down.',
  black_hole: 'Opens inside the crowd and drags it together. Bosses resist the pull.',
};
const range = (id, key, suffix = '', scale = 1) => {
  const levels = values.WEAPON_LEVELS[id];
  return `${Math.round(levels[0][key] * scale)} to ${Math.round(levels.at(-1)[key] * scale)}${suffix}`;
};
const WEAPON_STATS = {
  lightning_chain: [['Enemies hit', range('lightning_chain', 'targets')], ['Damage', range('lightning_chain', 'damage')]],
  orbital_blades: [['Blades', range('orbital_blades', 'count')], ['Damage', range('orbital_blades', 'damage')]],
  missile_swarm: [['Missiles', range('missile_swarm', 'count')], ['Damage', range('missile_swarm', 'damage')]],
  freeze_ray: [['Slows by', range('freeze_ray', 'slow', '%', 100)], ['Damage per second', range('freeze_ray', 'damage')]],
  black_hole: [['Radius', range('black_hole', 'radius')], ['Damage per second', range('black_hole', 'damage')]],
};
const evolutionLine = (weapon) => {
  const id = values.evolutionOf(weapon);
  return `<p class="evolution" style="--c:${css(icons.UPGRADE_ICONS[id].color)}">${iconSvg(id)}<span><strong>Evolves into ${nameOf(id)}</strong> at level ${values.WEAPON_LEVELS[weapon].length} together with ${nameOf(values.EVOLUTIONS[id].needs)}. ${values.describeUpgrade(id, 0)}.</span></p>`;
};
const weaponTabs = values.WEAPON_IDS.map((id, i) =>
  `<button role="tab" id="tab-${id}" aria-controls="panel-${id}" aria-selected="${i === 0}"${i ? ' tabindex="-1"' : ''} style="--c:${css(icons.UPGRADE_ICONS[id].color)}">${iconSvg(id)}<span>${nameOf(id)}</span></button>`).join('\n');
const weaponPanels = values.WEAPON_IDS.map((id, i) =>
  `<div role="tabpanel" id="panel-${id}" aria-labelledby="tab-${id}"${i ? ' hidden' : ''}>
<div class="frame" style="--c:${css(icons.UPGRADE_ICONS[id].color)}"><video muted loop playsinline preload="none" poster="media/${id}.jpg" width="700" height="450" aria-label="${nameOf(id)} in the game"><source src="media/${id}.mp4" type="video/mp4"></video></div>
<p>${WEAPON_TEXT[id]}</p>
<dl>${WEAPON_STATS[id].map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
${evolutionLine(id)}
</div>`).join('\n');

const passiveUpgrades = allUpgrades.filter(({ id }) => !values.isWeaponId(id) && !values.isEvolutionId(id));
const upgradeList = passiveUpgrades
  .map(({ id, name }) => `<li>${iconSvg(id)}<div><h3>${name}</h3><p>${values.describeUpgrade(id, 0)}</p></div></li>`).join('\n');

const percent = (value) => `${Math.round(value * 100)}%`;
const difficulties = Object.entries(difficulty.DIFFICULTY_CONFIGS).map(([id, { name, color, multipliers: m }]) =>
  `<tr data-mode="${id}"><th scope="row" style="color:${css(color)}">${name}</th><td data-label="Enemy health">${percent(m.enemyHpMultiplier)}</td><td data-label="Enemy damage">${percent(m.enemyDamageMultiplier)}</td><td data-label="Enemy speed">${percent(m.enemySpeedMultiplier)}</td><td data-label="XP">${percent(m.xpMultiplier)}</td><td class="go"><a href="/game/?difficulty=${id}">Play ${name}</a></td></tr>`).join('\n');

const parts = {
  enemies, weaponTabs, weaponPanels, upgradeList, difficulties,
  player: shipSvg('player', 30, false),
  upgradeCount: passiveUpgrades.length,
  nightmareMinutes: difficulty.NIGHTMARE_UNLOCK_TIME / 60,
};
const page = readFileSync('website/index.html', 'utf8').replace(/<!--=(\w+)-->/g, (_, key) => {
  if (!(key in parts)) throw new Error(`Unknown placeholder in website/index.html: ${key}`);
  return parts[key];
});
writeFileSync(`${outDir}/index.html`, page);
await vite.close();
