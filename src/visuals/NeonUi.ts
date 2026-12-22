/** Shared neon look of the HUD: dark fill, a wide soft outline and a thin bright one. */

import type * as Phaser from 'phaser';

type Graphics = Phaser.GameObjects.Graphics;

export const PANEL_COLOR = 0x05060f;
const GLOW_WIDTHS = [[9, 0.12], [5, 0.3], [2, 1]] as const;

export function drawNeonBar(g: Graphics, x: number, y: number, width: number, height: number, ratio: number, color: number): void {
  const radius = height / 2;
  g.fillStyle(PANEL_COLOR, 0.8).fillRoundedRect(x, y, width, height, radius);
  g.lineStyle(1, color, 0.5).strokeRoundedRect(x, y, width, height, radius);
  // A rounded bar narrower than its height would be drawn inside out
  const filled = Math.max(height, width * Math.min(1, ratio));
  if (ratio <= 0) return;
  g.fillStyle(color, 0.2).fillRoundedRect(x - 3, y - 3, filled + 6, height + 6, radius + 3);
  g.fillStyle(color, 1).fillRoundedRect(x, y, filled, height, radius);
  g.fillStyle(0xffffff, 0.55).fillRoundedRect(x + radius, y + height * 0.2, Math.max(0, filled - height), height * 0.25, 0);
}

export function drawNeonCircle(g: Graphics, x: number, y: number, radius: number, color: number, alpha: number): void {
  for (const [width, strength] of GLOW_WIDTHS) g.lineStyle(width, color, strength * alpha).strokeCircle(x, y, radius);
}

/** Dark hexagon with a glowing outline, the shape used on the upgrade cards. */
export function drawNeonHexagon(g: Graphics, x: number, y: number, radius: number, color: number): void {
  const points = Array.from({ length: 6 }, (_, i) => {
    const angle = (i / 6) * Math.PI * 2 - Math.PI / 2;
    return { x: x + Math.cos(angle) * radius, y: y + Math.sin(angle) * radius };
  }) as Phaser.Math.Vector2[];
  g.fillStyle(PANEL_COLOR, 0.85).fillPoints(points, true);
  for (const [width, strength] of GLOW_WIDTHS) g.lineStyle(width, color, strength).strokePoints(points, true, true);
}

/** Panel with two cut corners, angular like the ships. */
export function neonPanelPoints(x: number, y: number, width: number, height: number, cut: number): Phaser.Math.Vector2[] {
  const [right, bottom] = [x + width, y + height];
  return [
    { x: x + cut, y }, { x: right, y }, { x: right, y: bottom - cut },
    { x: right - cut, y: bottom }, { x, y: bottom }, { x, y: y + cut },
  ] as Phaser.Math.Vector2[];
}
