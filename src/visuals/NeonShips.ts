/**
 * Neon ships drawn in code.
 *
 * Every ship is an outline with a baked glow, rendered once into a canvas
 * texture. Drawing a ship later costs the same as any other sprite.
 */

import type * as Phaser from 'phaser';

type Point = readonly [x: number, y: number];

interface ShipSpec {
  color: number;
  /**
   * Right half of the hull from nose to tail, mirrored to the left.
   * Units: 1 is half the ship size, the nose points up (negative y).
   */
  hull: readonly Point[];
  /** Thinner inner lines, mirrored as well. */
  details?: readonly (readonly Point[])[];
  /** Glowing circles as [x, y, radius], mirrored when x is not 0. */
  cores?: readonly (readonly [x: number, y: number, radius: number])[];
}

/** Hull height in pixels of a ship with scale 1. */
export const SHIP_SIZE = 84;
/** Extra texture resolution, so ships stay sharp when the canvas is enlarged. */
const OVERSAMPLE = 1.5;
/** Room for the glow around the hull, relative to the ship size. */
const PADDING = 0.3;
/** Widest hull point allowed in the specs. */
export const MAX_HALF_WIDTH = 1.2;

export const SHIP_SPECS: Readonly<Record<string, ShipSpec>> = {
  player: {
    color: 0x00f0ff,
    hull: [[0, -1], [0.16, -0.45], [0.24, -0.1], [0.74, 0.27], [0.78, -0.2], [0.9, -0.2], [0.96, 0.44], [1.02, 0.78], [0.42, 0.58], [0.3, 0.82], [0, 0.62]],
    details: [[[0.24, -0.1], [0.42, 0.58]], [[0, 0.62], [0, 0.25]]],
    cores: [[0, -0.12, 0.11]],
  },
  enemy_drone: {
    color: 0xff3b6b,
    hull: [[0, -0.85], [0.35, -0.2], [0.9, 0.5], [0.38, 0.35], [0, 0.75]],
    details: [[[0, -0.35], [0.38, 0.35]]],
    cores: [[0, 0.12, 0.12]],
  },
  enemy_charger: {
    color: 0xff8a1f,
    hull: [[0, -1], [0.2, -0.15], [0.62, 0.3], [0.5, 0.9], [0.2, 0.5], [0, 0.65]],
    details: [[[0, -0.6], [0, 0.35]], [[0.2, -0.15], [0.2, 0.5]]],
  },
  enemy_tank: {
    color: 0xb4ff39,
    hull: [[0, -0.8], [0.55, -0.7], [0.95, -0.2], [0.95, 0.4], [0.55, 0.85], [0, 0.75]],
    details: [[[0, -0.45], [0.45, -0.35], [0.6, 0.1], [0.4, 0.5], [0, 0.45]], [[0.6, 0.1], [0.95, 0.1]]],
    cores: [[0, 0.02, 0.2]],
  },
  enemy_shooter: {
    color: 0x4d7dff,
    hull: [[0, -0.55], [0.3, -0.35], [0.55, -0.3], [0.62, -0.95], [0.8, -0.95], [0.88, 0.3], [0.45, 0.45], [0, 0.8]],
    details: [[[0.55, -0.3], [0.45, 0.45]]],
    cores: [[0, 0.05, 0.16]],
  },
  enemy_swarm: {
    color: 0xffe14d,
    hull: [[0, -0.95], [0.75, 0.75], [0, 0.35]],
    details: [[[0, -0.4], [0, 0.35]]],
  },
  enemy_splitter: {
    color: 0x39ff88,
    hull: [[0, -0.35], [0.3, -0.9], [0.85, -0.3], [0.9, 0.45], [0.4, 0.85], [0, 0.35]],
    details: [[[0, -0.35], [0, 0.35]], [[0.3, -0.9], [0.25, 0], [0.4, 0.85]]],
    cores: [[0.55, 0, 0.14]],
  },
  enemy_splitter_mini: {
    color: 0x39ff88,
    hull: [[0, -0.85], [0.6, -0.1], [0.45, 0.7], [0, 0.45]],
    cores: [[0, 0, 0.18]],
  },
  enemy_teleporter: {
    color: 0xb04dff,
    hull: [[0, -0.95], [0.28, -0.28], [0.95, 0], [0.28, 0.28], [0, 0.95]],
    details: [[[0, -0.5], [0.5, 0], [0, 0.5]]],
    cores: [[0, 0, 0.17]],
  },
  enemy_shielder: {
    color: 0x5cc8ff,
    hull: [[0, -0.6], [0.6, -0.75], [1.05, -0.35], [0.8, 0], [0.55, 0.65], [0.2, 0.5], [0, 0.8]],
    details: [[[0, -0.3], [0.55, -0.42], [0.8, 0]], [[0.2, 0.5], [0.2, -0.05]]],
  },
  enemy_exploder: {
    color: 0xff5a1f,
    hull: [
      [0, -0.95], [0.2, -0.5], [0.67, -0.67], [0.5, -0.2], [0.95, 0],
      [0.5, 0.2], [0.67, 0.67], [0.2, 0.5], [0, 0.95],
    ],
    cores: [[0, 0, 0.32]],
  },
  enemy_healer: {
    color: 0x7dffd4,
    hull: [[0, -0.85], [0.3, -0.85], [0.3, -0.3], [0.85, -0.3], [0.85, 0.3], [0.3, 0.3], [0.3, 0.85], [0, 0.85]],
    details: [[[0, -0.5], [0, 0.5]], [[0, 0], [0.5, 0]]],
  },
  boss_mothership: {
    color: 0xff2bd6,
    hull: [
      [0, -0.75], [0.35, -0.95], [0.45, -0.6], [0.85, -0.5], [1.15, 0],
      [0.85, 0.5], [0.45, 0.6], [0.35, 0.95], [0, 0.75],
    ],
    details: [
      [[0, -0.45], [0.4, -0.3], [0.58, 0], [0.4, 0.3], [0, 0.45]],
      [[0.58, 0], [1.15, 0]],
      [[0.4, -0.3], [0.85, -0.5]],
      [[0.4, 0.3], [0.85, 0.5]],
    ],
    cores: [[0, 0, 0.22], [0.83, 0, 0.07], [0.38, -0.7, 0.05], [0.38, 0.7, 0.05]],
  },
  boss_destroyer: {
    color: 0xff2244,
    hull: [
      [0, -0.55], [0.2, -1], [0.38, -0.45], [0.75, -0.3], [0.9, -0.85], [1.15, 0.2],
      [0.8, 0.35], [0.7, 0.9], [0.4, 0.6], [0, 0.85],
    ],
    details: [
      [[0, -0.25], [0.35, -0.05], [0.4, 0.6]],
      [[0.75, -0.3], [0.8, 0.35]],
      [[0.35, -0.05], [0.77, 0]],
      [[0, 0.4], [0, 0.85]],
    ],
    cores: [[0, 0.1, 0.16], [0.96, -0.1, 0.06], [0.58, 0.45, 0.08]],
  },
};

export interface ShipTexture {
  key: string;
  /** Size relative to SHIP_SIZE. */
  scale: number;
  /** Direction of the nose in the texture. Enemies are rotated as if they face down. */
  facesDown: boolean;
}

/** Sprite scale that shows a ship texture at its intended size. */
export const SHIP_SPRITE_SCALE = 1 / OVERSAMPLE;

/** Create the textures that do not exist yet; they survive a scene restart. */
export function createShipTextures(scene: Phaser.Scene, ships: readonly ShipTexture[]): void {
  for (const { key, scale, facesDown } of ships) {
    const spec = SHIP_SPECS[key];
    if (!spec || scene.textures.exists(key)) continue;

    const unit = (SHIP_SIZE / 2) * scale * OVERSAMPLE;
    const width = Math.ceil(unit * 2 * (MAX_HALF_WIDTH + PADDING));
    const height = Math.ceil(unit * 2 * (1 + PADDING));
    const texture = scene.textures.createCanvas(key, width, height);
    if (!texture) continue;

    const ctx = texture.context;
    ctx.translate(width / 2, height / 2);
    if (facesDown) ctx.rotate(Math.PI);
    drawShip(ctx, spec, unit);
    texture.refresh();
  }
}

export const GLOW_KEY = 'neon_glow';

/** Soft white dot for additive particles; tint gives it a color. */
export function createGlowTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(GLOW_KEY)) return;
  const size = 64;
  const texture = scene.textures.createCanvas(GLOW_KEY, size, size);
  if (!texture) return;
  const half = size / 2;
  const gradient = texture.context.createRadialGradient(half, half, 0, half, half, half);
  gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
  gradient.addColorStop(0.3, 'rgba(255, 255, 255, 0.5)');
  gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
  texture.context.fillStyle = gradient;
  texture.context.fillRect(0, 0, size, size);
  texture.refresh();
}

function drawShip(ctx: CanvasRenderingContext2D, spec: ShipSpec, unit: number): void {
  const color = toCss(spec.color, 1);
  const line = Math.max(1.5, Math.min(4, unit * 0.045));
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const hull = new Path2D();
  const outline = [...spec.hull, ...mirror(spec.hull).reverse()];
  outline.forEach(([x, y], i) => (i === 0 ? hull.moveTo(x * unit, y * unit) : hull.lineTo(x * unit, y * unit)));
  hull.closePath();

  // Dark body, so ships stay readable when they overlap
  const body = ctx.createLinearGradient(0, -unit, 0, unit);
  body.addColorStop(0, toCss(mix(spec.color, 0x05060f, 0.6), 0.95));
  body.addColorStop(1, toCss(mix(spec.color, 0x05060f, 0.88), 0.95));
  ctx.fillStyle = body;
  ctx.fill(hull);

  // Outline: wide glow, saturated line, then a hot core
  ctx.shadowColor = color;
  ctx.shadowBlur = unit * 0.3;
  ctx.strokeStyle = color;
  ctx.lineWidth = line * 1.6;
  ctx.stroke(hull);
  ctx.shadowBlur = unit * 0.12;
  ctx.stroke(hull);
  ctx.shadowBlur = 0;
  ctx.strokeStyle = toCss(mix(spec.color, 0xffffff, 0.7), 1);
  ctx.lineWidth = line * 0.6;
  ctx.stroke(hull);

  ctx.strokeStyle = toCss(spec.color, 0.75);
  ctx.lineWidth = line * 0.7;
  for (const detail of spec.details ?? []) {
    for (const side of [detail, mirror(detail)]) {
      ctx.beginPath();
      side.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x * unit, y * unit) : ctx.lineTo(x * unit, y * unit)));
      ctx.stroke();
    }
  }

  ctx.shadowColor = color;
  ctx.fillStyle = toCss(mix(spec.color, 0xffffff, 0.75), 1);
  for (const [x, y, radius] of spec.cores ?? []) {
    for (const cx of x === 0 ? [0] : [x, -x]) {
      ctx.shadowBlur = unit * 0.25;
      ctx.beginPath();
      ctx.arc(cx * unit, y * unit, radius * unit, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.shadowBlur = 0;
}

function mirror(points: readonly Point[]): Point[] {
  return points.map(([x, y]) => [-x, y] as const);
}

function mix(from: number, to: number, amount: number): number {
  const channel = (shift: number): number => {
    const a = (from >> shift) & 0xff;
    const b = (to >> shift) & 0xff;
    return Math.round(a + (b - a) * amount) << shift;
  };
  return channel(16) | channel(8) | channel(0);
}

function toCss(color: number, alpha: number): string {
  return `rgba(${(color >> 16) & 0xff}, ${(color >> 8) & 0xff}, ${color & 0xff}, ${alpha})`;
}
