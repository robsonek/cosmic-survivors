/**
 * Deep space background: nebula, three star layers and a faint grid.
 *
 * Everything is drawn once into textures. Each layer drifts down and shifts
 * against the player's position, and closer layers move more.
 */

import type * as Phaser from 'phaser';

const NEBULA_KEY = 'neon_nebula';
const GRID_KEY = 'neon_grid';
const TILE = 512;
const GRID_CELL = 64;
/** The nebula is blurry anyway, so a small texture is enough. */
const NEBULA_WIDTH = 384;
const NEBULA_HEIGHT = 216;
/** The nebula is larger than the screen, leaving room to shift it. */
const NEBULA_OVERSCAN = 1.12;

interface LayerSpec {
  key: string;
  count: number;
  minRadius: number;
  maxRadius: number;
  alpha: number;
  /** Drift in pixels per second. */
  drift: number;
  /** Shift per pixel of player movement. */
  parallax: number;
}

const STAR_LAYERS: readonly LayerSpec[] = [
  { key: 'neon_stars_far', count: 110, minRadius: 0.4, maxRadius: 0.8, alpha: 0.5, drift: 5, parallax: 0.03 },
  { key: 'neon_stars_mid', count: 45, minRadius: 0.7, maxRadius: 1.2, alpha: 0.7, drift: 13, parallax: 0.08 },
  { key: 'neon_stars_near', count: 12, minRadius: 1.1, maxRadius: 1.8, alpha: 0.9, drift: 30, parallax: 0.16 },
];
const GRID_DRIFT = 20;
const GRID_PARALLAX = 0.12;
const STAR_COLORS = ['#ffffff', '#ffffff', '#bfe9ff', '#8fd8ff', '#ffc4ee', '#d3c2ff'];

export class NeonBackground {
  private readonly nebula: Phaser.GameObjects.Image;
  private readonly layers: { sprite: Phaser.GameObjects.TileSprite; drift: number; parallax: number }[] = [];
  private width: number;
  private height: number;
  private time = 0;

  constructor(scene: Phaser.Scene, width: number, height: number) {
    createTextures(scene);
    this.width = width;
    this.height = height;

    this.nebula = scene.add.image(0, 0, NEBULA_KEY).setScrollFactor(0).setDepth(-20);
    const addLayer = (key: string, drift: number, parallax: number): void => {
      const sprite = scene.add.tileSprite(0, 0, width, height, key).setOrigin(0).setScrollFactor(0).setDepth(-15);
      this.layers.push({ sprite, drift, parallax });
    };
    for (const { key, drift, parallax } of STAR_LAYERS) addLayer(key, drift, parallax);
    addLayer(GRID_KEY, GRID_DRIFT, GRID_PARALLAX);
    this.resize(width, height);
  }

  update(dt: number, playerX: number, playerY: number): void {
    this.time += dt;
    const offsetX = playerX - this.width / 2;
    const offsetY = playerY - this.height / 2;

    this.nebula.setPosition(
      this.width / 2 - (offsetX / this.width) * this.width * (NEBULA_OVERSCAN - 1) * 0.8,
      this.height / 2 - (offsetY / this.height) * this.height * (NEBULA_OVERSCAN - 1) * 0.8
    );
    for (const { sprite, drift, parallax } of this.layers) {
      sprite.setTilePosition(offsetX * parallax, offsetY * parallax - this.time * drift);
    }
  }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.nebula
      .setPosition(width / 2, height / 2)
      .setDisplaySize(width * NEBULA_OVERSCAN, height * NEBULA_OVERSCAN);
    for (const { sprite } of this.layers) sprite.setSize(width, height);
  }
}

function createTextures(scene: Phaser.Scene): void {
  const draw = (key: string, w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void): void => {
    if (scene.textures.exists(key)) return;
    const texture = scene.textures.createCanvas(key, w, h);
    if (!texture) return;
    paint(texture.context);
    texture.refresh();
  };

  draw(NEBULA_KEY, NEBULA_WIDTH, NEBULA_HEIGHT, paintNebula);
  STAR_LAYERS.forEach((layer, i) => draw(layer.key, TILE, TILE, (ctx) => paintStars(ctx, layer, i + 1)));
  draw(GRID_KEY, GRID_CELL, GRID_CELL, paintGrid);
}

function paintStars(ctx: CanvasRenderingContext2D, layer: LayerSpec, seed: number): void {
  const random = seededRandom(seed);
  // Keep stars and their glow off the edges, otherwise the tile seam shows
  const margin = 10;
  for (let i = 0; i < layer.count; i++) {
    const x = margin + random() * (TILE - 2 * margin);
    const y = margin + random() * (TILE - 2 * margin);
    const radius = layer.minRadius + random() * (layer.maxRadius - layer.minRadius);
    const color = STAR_COLORS[Math.floor(random() * STAR_COLORS.length)];
    ctx.globalAlpha = layer.alpha * (0.5 + random() * 0.5);
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = radius * 4;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintGrid(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = 'rgba(70, 120, 255, 0.10)';
  ctx.fillRect(0, 0, GRID_CELL, 1);
  ctx.fillRect(0, 1, 1, GRID_CELL - 1);
}

function paintNebula(ctx: CanvasRenderingContext2D): void {
  const image = ctx.createImageData(NEBULA_WIDTH, NEBULA_HEIGHT);
  const violet = createNoise(11);
  const teal = createNoise(29);
  const random = seededRandom(5);

  for (let y = 0; y < NEBULA_HEIGHT; y++) {
    for (let x = 0; x < NEBULA_WIDTH; x++) {
      const u = x / 90;
      const v = y / 90;
      const a = cloud(violet, u, v);
      const b = cloud(teal, u + 7, v + 3);
      // Dithering hides color steps in the dark gradients
      const dither = random() * 2 - 1;
      const i = (y * NEBULA_WIDTH + x) * 4;
      image.data[i] = 5 + a * 62 + b * 4 + dither;
      image.data[i + 1] = 6 + a * 11 + b * 46 + dither;
      image.data[i + 2] = 18 + a * 74 + b * 62 + dither;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
}

/** Layered noise with the low values cut off, which leaves empty space between clouds. */
function cloud(noise: (x: number, y: number) => number, x: number, y: number): number {
  let sum = 0;
  let amplitude = 0.5;
  for (let octave = 0; octave < 5; octave++) {
    sum += noise(x, y) * amplitude;
    x *= 2;
    y *= 2;
    amplitude /= 2;
  }
  const value = Math.max(0, (sum - 0.42) / 0.5);
  return Math.min(1, value * value * 2.4);
}

/** Smooth value noise in the range 0-1. */
function createNoise(seed: number): (x: number, y: number) => number {
  const random = seededRandom(seed);
  const values = Float32Array.from({ length: 4096 }, random);
  const at = (x: number, y: number): number => values[((y & 63) << 6) | (x & 63)];
  const smooth = (t: number): number => t * t * (3 - 2 * t);

  return (x, y) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const tx = smooth(x - xi);
    const ty = smooth(y - yi);
    const top = at(xi, yi) * (1 - tx) + at(xi + 1, yi) * tx;
    const bottom = at(xi, yi + 1) * (1 - tx) + at(xi + 1, yi + 1) * tx;
    return top * (1 - ty) + bottom * ty;
  };
}

/** mulberry32: the same seed always gives the same sky. */
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
