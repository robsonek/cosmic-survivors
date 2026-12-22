/** Draws the automatic weapons. Everything shares one additive layer that is redrawn every frame. */

import type * as Phaser from 'phaser';
import {
  BEAM_FADE,
  BEAM_LENGTH,
  LIGHTNING_VISIBLE,
  NOVA_VISIBLE,
  WEAPON_COLORS,
  beamAngles,
  type AutoWeapons,
  type WeaponTarget,
} from '../systems/AutoWeapons';

const ADDITIVE_BLEND = 1; // Phaser.BlendModes.ADD
const BLADE_LENGTH = 20;
/** Distance from the center of the ship to its nose. */
const BEAM_START = 34;
const BEAM_SEGMENTS = 60;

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
    for (const nova of weapons.novas) this.drawNova(nova);
    if (weapons.beam) {
      for (const angle of beamAngles(weapons.beam)) this.drawBeam(player, angle, weapons.beam.timeLeft);
    }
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

  private drawBeam(player: Point, angle: number, timeLeft: number): void {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const at = (along: number, across = 0): Point => ({
      x: player.x + cos * along - sin * across,
      y: player.y + sin * along + cos * across,
    });
    const alpha = Math.min(1, timeLeft / BEAM_FADE);
    const step = (BEAM_LENGTH - BEAM_START) / BEAM_SEGMENTS;

    // Short pieces, so the beam can shimmer along its length and fade out at the end
    for (let i = 0; i < BEAM_SEGMENTS; i++) {
      const from = BEAM_START + i * step;
      const fade = alpha * Math.min(1, (BEAM_SEGMENTS - i) / (BEAM_SEGMENTS * 0.35));
      const pulse = 1 + Math.sin(from * 0.04 - this.time * 28) * 0.22;
      const [a, b] = [at(from), at(from + step)];
      // Only the core pulses; steps in the wide glow would look jagged
      for (const [width, color, strength] of [[42, 0x3aa8ff, 0.04], [32, 0x3aa8ff, 0.06], [23, 0x3aa8ff, 0.1], [15, 0x3aa8ff, 0.2], [8 * pulse, WEAPON_COLORS.freeze, 0.5], [3.5 * pulse, 0xffffff, 0.95]]) {
        this.layer.lineStyle(width, color, strength * fade).lineBetween(a.x, a.y, b.x, b.y);
      }
      // Two strands of energy wound around the core
      for (const side of [1, -1]) {
        const wave = (along: number): number => Math.sin(along * 0.045 - this.time * 16) * 13 * side;
        const [c, d] = [at(from, wave(from)), at(from + step, wave(from + step))];
        this.layer.lineStyle(2, WEAPON_COLORS.freeze, 0.75 * fade).lineBetween(c.x, c.y, d.x, d.y);
      }
    }

    // Ice crystals carried by the beam
    for (let i = 0; i < 9; i++) {
      const progress = (this.time * 1.4 + i / 9) % 1;
      const { x, y } = at(BEAM_START + progress * (BEAM_LENGTH - BEAM_START), Math.sin(i * 2.4) * 20);
      const size = (1 - progress) * 6 + 1;
      this.layer.lineStyle(1.5, 0xffffff, (1 - progress) * 0.9 * alpha)
        .lineBetween(x - size, y, x + size, y)
        .lineBetween(x, y - size, x, y + size);
    }

    const muzzle = at(BEAM_START);
    const flare = 1 + Math.sin(this.time * 45) * 0.15;
    this.layer.fillStyle(WEAPON_COLORS.freeze, 0.2 * alpha).fillCircle(muzzle.x, muzzle.y, 22 * flare);
    this.layer.fillStyle(WEAPON_COLORS.freeze, 0.5 * alpha).fillCircle(muzzle.x, muzzle.y, 13 * flare);
    this.layer.fillStyle(0xffffff, 0.9 * alpha).fillCircle(muzzle.x, muzzle.y, 6 * flare);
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

  /** A shock wave that runs outwards and leaves rays behind. */
  private drawNova(nova: Point & { radius: number; ttl: number }): void {
    const left = nova.ttl / NOVA_VISIBLE;
    const reach = nova.radius * (1 - left ** 3);
    const color = WEAPON_COLORS.nova;
    this.layer.fillStyle(color, 0.28 * left).fillCircle(nova.x, nova.y, reach);
    this.layer.fillStyle(0xffffff, 0.8 * left ** 2).fillCircle(nova.x, nova.y, reach * 0.35 * left);
    for (const [width, alpha] of [[18, 0.15], [9, 0.4], [3, 1]]) {
      this.layer.lineStyle(width, color, alpha * left).strokeCircle(nova.x, nova.y, reach);
    }
    for (let i = 0; i < 14; i++) {
      const angle = (i / 14) * Math.PI * 2 + (i % 2) * 0.12;
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      const from = reach * (i % 2 ? 0.45 : 0.6);
      this.layer.lineStyle(3, 0xffffff, 0.7 * left).lineBetween(nova.x + cos * from, nova.y + sin * from, nova.x + cos * reach * 0.95, nova.y + sin * reach * 0.95);
    }
  }

  private drawBlade(blade: Point & { outer: boolean }, orbitAngle: number): void {
    // The outer ring turns the other way, so its blades point the other way too
    const spin = orbitAngle + (blade.outer ? -Math.PI / 2 : Math.PI / 2);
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
