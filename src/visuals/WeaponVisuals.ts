/** Draws the automatic weapons. Everything shares one additive layer that is redrawn every frame. */

import type * as Phaser from 'phaser';
import {
  BEAM_LENGTH,
  LIGHTNING_VISIBLE,
  WEAPON_COLORS,
  type AutoWeapons,
  type WeaponTarget,
} from '../systems/AutoWeapons';

const ADDITIVE_BLEND = 1; // Phaser.BlendModes.ADD
const BLADE_LENGTH = 20;

interface Point {
  x: number;
  y: number;
}

/** Graphics only reads x and y, although its types ask for Vector2. */
const asVectors = (points: Point[]): Phaser.Math.Vector2[] => points as Phaser.Math.Vector2[];

export class WeaponVisuals {
  private readonly layer: Phaser.GameObjects.Graphics;
  private time = 0;

  constructor(scene: Phaser.Scene) {
    this.layer = scene.add.graphics().setDepth(9).setBlendMode(ADDITIVE_BLEND);
  }

  update<T extends WeaponTarget>(dt: number, weapons: AutoWeapons<T>, player: Point): void {
    this.time += dt;
    this.layer.clear();
    if (weapons.hole) this.drawHole(weapons.hole);
    if (weapons.beam) this.drawBeam(player, weapons.beam);
    for (const bolt of weapons.bolts) this.drawBolt(bolt.points, bolt.ttl / LIGHTNING_VISIBLE);
    weapons.blades.forEach((blade) => this.drawBlade(blade, Math.atan2(blade.y - player.y, blade.x - player.x)));
  }

  private drawBolt(points: readonly Point[], alpha: number): void {
    const path: Point[] = [points[0]];
    for (let i = 1; i < points.length; i++) {
      const [from, to] = [points[i - 1], points[i]];
      const steps = Math.max(2, Math.round(Math.hypot(to.x - from.x, to.y - from.y) / 28));
      for (let s = 1; s < steps; s++) {
        path.push({
          x: from.x + ((to.x - from.x) * s) / steps + (Math.random() - 0.5) * 22,
          y: from.y + ((to.y - from.y) * s) / steps + (Math.random() - 0.5) * 22,
        });
      }
      path.push(to);
    }
    this.layer.lineStyle(9, WEAPON_COLORS.lightning, 0.25 * alpha).strokePoints(asVectors(path));
    this.layer.lineStyle(4, WEAPON_COLORS.lightning, 0.8 * alpha).strokePoints(asVectors(path));
    this.layer.lineStyle(1.5, 0xffffff, alpha).strokePoints(asVectors(path));
  }

  private drawBeam(player: Point, beam: { angle: number; timeLeft: number }): void {
    const cos = Math.cos(beam.angle);
    const sin = Math.sin(beam.angle);
    const alpha = Math.min(1, beam.timeLeft / 0.2) * (0.85 + Math.sin(this.time * 40) * 0.15);
    for (const [width, color, strength] of [[34, WEAPON_COLORS.freeze, 0.12], [18, WEAPON_COLORS.freeze, 0.3], [5, 0xffffff, 0.8]]) {
      this.layer.lineStyle(width, color, strength * alpha).lineBetween(
        player.x + cos * 30, player.y + sin * 30,
        player.x + cos * BEAM_LENGTH, player.y + sin * BEAM_LENGTH
      );
    }
  }

  private drawHole(hole: { x: number; y: number; radius: number; timeLeft: number }): void {
    const alpha = Math.min(1, hole.timeLeft / 0.3);
    this.layer.fillStyle(WEAPON_COLORS.blackHole, 0.1 * alpha).fillCircle(hole.x, hole.y, hole.radius);
    // Rings shrink towards the center, which reads as a pull
    for (let i = 0; i < 4; i++) {
      const phase = 1 - ((this.time * 0.9 + i / 4) % 1);
      this.layer.lineStyle(3, WEAPON_COLORS.blackHole, (1 - phase) * 0.9 * alpha).strokeCircle(hole.x, hole.y, hole.radius * phase);
    }
    this.layer.lineStyle(4, 0xffffff, 0.8 * alpha).strokeCircle(hole.x, hole.y, 12);
  }

  private drawBlade(blade: Point, orbitAngle: number): void {
    const spin = orbitAngle + Math.PI / 2;
    const [cos, sin] = [Math.cos(spin), Math.sin(spin)];
    const at = (along: number, across: number) => ({
      x: blade.x + cos * along - sin * across,
      y: blade.y + sin * along + cos * across,
    });
    const shape = [at(BLADE_LENGTH, 0), at(-BLADE_LENGTH * 0.6, 9), at(-BLADE_LENGTH * 0.2, 0), at(-BLADE_LENGTH * 0.6, -9)];
    this.layer.fillStyle(WEAPON_COLORS.blades, 0.35).fillPoints(asVectors(shape), true);
    this.layer.lineStyle(7, WEAPON_COLORS.blades, 0.25).strokePoints(asVectors(shape), true, true);
    this.layer.lineStyle(2.5, WEAPON_COLORS.blades, 1).strokePoints(asVectors(shape), true, true);
  }
}
