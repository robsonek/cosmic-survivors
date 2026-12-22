/**
 * Short messages (combo, streak, power-up) shown one at a time below the
 * middle of the screen. Wave announcements use the area above it.
 */

import type * as Phaser from 'phaser';

interface Toast {
  title: string;
  subtitle: string;
  color: number;
}

const MAX_QUEUED = 2;
const VISIBLE_MS = 1000;
/** Shown shorter when more messages wait. */
const VISIBLE_BUSY_MS = 550;

export class Toasts {
  private readonly queue: Toast[] = [];
  private current: Phaser.GameObjects.Container | null = null;

  constructor(private readonly scene: Phaser.Scene) {}

  /** Minor messages are dropped when something else is already on screen. */
  show(title: string, subtitle: string, color: number, minor = false): void {
    if (minor && this.current) return;
    this.queue.push({ title, subtitle, color });
    // Old news is worth less than the latest message
    if (this.queue.length > MAX_QUEUED) this.queue.shift();
    if (!this.current) this.next();
  }

  private next(): void {
    const toast = this.queue.shift();
    if (!toast) return;

    const { width, height } = this.scene.scale;
    const css = `#${toast.color.toString(16).padStart(6, '0')}`;
    const style = { fontFamily: 'monospace', stroke: '#05060f', strokeThickness: 5, align: 'center' };
    const title = this.scene.add.text(0, 0, toast.title, { ...style, fontSize: '30px', color: css }).setOrigin(0.5);
    title.setShadow(0, 0, css, 8, false, true);
    const subtitle = this.scene.add.text(0, 28, toast.subtitle, { ...style, fontSize: '16px', color: '#ffffff' }).setOrigin(0.5);

    const container = this.scene.add.container(width / 2, height * 0.7, [title, subtitle]).setDepth(200).setAlpha(0).setScale(0.7);
    this.current = container;
    this.scene.tweens.add({ targets: container, alpha: 1, scale: 1, duration: 150, ease: 'Back.easeOut' });
    this.scene.time.delayedCall(this.queue.length > 0 ? VISIBLE_BUSY_MS : VISIBLE_MS, () => {
      this.scene.tweens.add({
        targets: container,
        alpha: 0,
        y: '-=20',
        duration: 180,
        onComplete: () => {
          container.destroy();
          this.current = null;
          this.next();
        },
      });
    });
  }
}
