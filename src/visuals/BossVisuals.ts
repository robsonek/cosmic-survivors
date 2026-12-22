/** Draws boss attacks and their warnings, plus the boss health bar at the top of the screen. */

import type * as Phaser from 'phaser';
import { LASER_HALF_WIDTH, LASER_LENGTH, STRIKE_FUSE, type BossFight, type Strike } from '../systems/BossFight';
import { drawNeonBar, drawNeonCircle } from './NeonUi';

const ADDITIVE_BLEND = 1; // Phaser.BlendModes.ADD
export const STRIKE_COLOR = 0xff3b30;
const LASER_COLOR = 0xff2244;
const ENRAGED_COLOR = 0xff3b30;

export interface DrawnBoss {
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  hitRadius: number;
  name: string;
  color: number;
  fight: BossFight;
}

export class BossVisuals {
  private readonly layer: Phaser.GameObjects.Graphics;
  private readonly bar: Phaser.GameObjects.Graphics;
  private readonly nameText: Phaser.GameObjects.Text;
  private time = 0;

  constructor(private readonly scene: Phaser.Scene, private readonly isCompact: boolean) {
    // Below the ship, so the player never disappears under a warning
    this.layer = scene.add.graphics().setDepth(7).setBlendMode(ADDITIVE_BLEND);
    this.bar = scene.add.graphics().setDepth(100);
    this.nameText = scene.add.text(0, isCompact ? 3 : 8, '', {
      fontFamily: 'monospace',
      fontSize: isCompact ? '11px' : '15px',
      fontStyle: 'bold',
    }).setOrigin(0.5, 0).setDepth(100);
  }

  update(dt: number, bosses: readonly DrawnBoss[]): void {
    this.time += dt;
    this.layer.clear();
    for (const boss of bosses) {
      for (const strike of boss.fight.strikes) this.drawStrike(strike);
      if (boss.fight.isLaserVisible) this.drawLaser(boss);
      this.drawCharge(boss);
    }
    this.drawBar(bosses[0]);
  }

  private drawBar(boss: DrawnBoss | undefined): void {
    this.bar.clear();
    this.nameText.setVisible(!!boss);
    if (!boss) return;
    const screenWidth = this.scene.cameras.main.width;
    const width = Math.min(380, screenWidth * 0.3);
    const color = boss.fight.isEnraged ? ENRAGED_COLOR : boss.color;
    const label = boss.fight.isEnraged ? `${boss.name} - ENRAGED` : boss.name;
    if (this.nameText.text !== label) this.nameText.setText(label);
    this.nameText.setX(screenWidth / 2).setColor(`#${color.toString(16).padStart(6, '0')}`);
    drawNeonBar(this.bar, (screenWidth - width) / 2, this.isCompact ? 18 : 30, width, this.isCompact ? 6 : 9, boss.hp / boss.maxHp, color);
  }

  /** Rings closing in on the boss while it gathers energy. */
  private drawCharge(boss: DrawnBoss): void {
    const { fight } = boss;
    if (fight.isEnraged) {
      drawNeonCircle(this.layer, boss.x, boss.y, boss.hitRadius + 8 + Math.sin(this.time * 9) * 4, ENRAGED_COLOR, 0.45);
    }
    if (fight.stage !== 'charge') return;
    const progress = fight.chargeProgress;
    for (let i = 0; i < 3; i++) {
      const phase = (progress * 1.5 + i / 3) % 1;
      drawNeonCircle(this.layer, boss.x, boss.y, boss.hitRadius * (2 - phase), boss.color, phase * 0.7);
    }
    this.layer.fillStyle(boss.color, 0.25 * progress).fillCircle(boss.x, boss.y, boss.hitRadius * 0.8 * progress);
    this.layer.fillStyle(0xffffff, 0.6 * progress).fillCircle(boss.x, boss.y, boss.hitRadius * 0.3 * progress);
  }

  private drawLaser(boss: DrawnBoss): void {
    const { fight } = boss;
    const [cos, sin] = [Math.cos(fight.laserAngle), Math.sin(fight.laserAngle)];
    const from = { x: boss.x + cos * boss.hitRadius * 0.7, y: boss.y + sin * boss.hitRadius * 0.7 };
    const to = { x: boss.x + cos * LASER_LENGTH, y: boss.y + sin * LASER_LENGTH };
    const line = (width: number, color: number, alpha: number): void => {
      this.layer.lineStyle(width, color, alpha).lineBetween(from.x, from.y, to.x, to.y);
    };

    if (!fight.isLaserOn) {
      const blink = 0.55 + Math.sin(this.time * 22) * 0.25;
      line(8, LASER_COLOR, 0.15);
      line(2, LASER_COLOR, blink);
      this.drawSweepArrows(boss, blink);
      return;
    }
    const pulse = 1 + Math.sin(this.time * 40) * 0.12;
    line(LASER_HALF_WIDTH * 5, LASER_COLOR, 0.07);
    line(LASER_HALF_WIDTH * 3.4, LASER_COLOR, 0.14);
    line(LASER_HALF_WIDTH * 2 * pulse, LASER_COLOR, 0.65);
    line(LASER_HALF_WIDTH * 0.8 * pulse, 0xffffff, 0.95);
    this.layer.fillStyle(LASER_COLOR, 0.35).fillCircle(from.x, from.y, 30 * pulse);
    this.layer.fillStyle(0xffffff, 0.9).fillCircle(from.x, from.y, 13 * pulse);
  }

  /** Chevrons beside the aiming line show which way the beam is going to turn. */
  private drawSweepArrows(boss: DrawnBoss, alpha: number): void {
    const { laserAngle, laserDirection } = boss.fight;
    const [cos, sin] = [Math.cos(laserAngle), Math.sin(laserAngle)];
    const at = (along: number, across: number): { x: number; y: number } => ({
      x: boss.x + cos * along - sin * across * laserDirection,
      y: boss.y + sin * along + cos * across * laserDirection,
    });
    for (let along = boss.hitRadius + 70; along < 900; along += 110) {
      const slide = 12 + ((this.time * 40) % 22);
      const points = [at(along - 9, slide), at(along, slide + 10), at(along + 9, slide)] as Phaser.Math.Vector2[];
      this.layer.lineStyle(2.5, LASER_COLOR, alpha).strokePoints(points);
    }
  }

  /** The inner disc grows and fills the circle exactly when it explodes. */
  private drawStrike(strike: Strike): void {
    const progress = 1 - strike.timeLeft / STRIKE_FUSE;
    this.layer.fillStyle(STRIKE_COLOR, 0.1).fillCircle(strike.x, strike.y, strike.radius);
    this.layer.fillStyle(STRIKE_COLOR, 0.12 + 0.22 * progress).fillCircle(strike.x, strike.y, strike.radius * progress);
    drawNeonCircle(this.layer, strike.x, strike.y, strike.radius, STRIKE_COLOR, 0.6 + 0.4 * progress);
    this.layer.lineStyle(2, STRIKE_COLOR, 0.8);
    for (let i = 0; i < 4; i++) {
      const angle = (i * Math.PI) / 2 + progress * 0.8;
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      this.layer.lineBetween(
        strike.x + cos * strike.radius * 0.8, strike.y + sin * strike.radius * 0.8,
        strike.x + cos * (strike.radius + 10), strike.y + sin * (strike.radius + 10)
      );
    }
  }
}
