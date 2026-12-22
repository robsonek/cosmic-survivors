/**
 * VirtualJoystick - Touch joystick for mobile movement.
 * Always drawn in the bottom-left corner, so it never covers the arena. A touch
 * on the pad steers from its center; a touch elsewhere on the left half steers
 * from the point where the finger landed.
 * Outputs normalized moveX/moveY in range -1..1.
 */

import * as Phaser from 'phaser';

export interface JoystickOutput {
  moveX: number;
  moveY: number;
  isActive: boolean;
}

export class VirtualJoystick {
  private scene: Phaser.Scene;
  private base: Phaser.GameObjects.Graphics;
  private thumb: Phaser.GameObjects.Graphics;

  /** Center of the drawn pad. */
  private padX = 0;
  private padY = 0;
  /** Point the finger movement is measured from. */
  private originX = 0;
  private originY = 0;

  private readonly baseRadius = 50;
  private readonly thumbRadius = 21;
  private readonly padMargin = 25;
  private readonly deadZone = 0.15; // 15% of base radius

  private activePointerId: number | null = null;
  private _moveX = 0;
  private _moveY = 0;
  private _isActive = false;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;

    // Base circle (outline, semi-transparent)
    this.base = scene.add.graphics();
    this.base.setScrollFactor(0);
    this.base.setDepth(300);

    // Thumb circle (filled, more opaque)
    this.thumb = scene.add.graphics();
    this.thumb.setScrollFactor(0);
    this.thumb.setDepth(301);
    this.layout(scene.cameras.main.height);
    this.setupListeners();
  }

  get moveX(): number { return this._moveX; }
  get moveY(): number { return this._moveY; }
  get isActive(): boolean { return this._isActive; }

  private setupListeners(): void {
    this.scene.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      // Only accept touches on left half of screen
      if (pointer.x > this.scene.cameras.main.width / 2) return;
      // Only accept if no joystick is already active
      if (this.activePointerId !== null) return;

      this.activePointerId = pointer.id;
      const onPad = Math.hypot(pointer.x - this.padX, pointer.y - this.padY) <= this.baseRadius * 1.5;
      this.originX = onPad ? this.padX : pointer.x;
      this.originY = onPad ? this.padY : pointer.y;
      this._isActive = true;
      this.steer(pointer);
    });

    this.scene.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (pointer.id === this.activePointerId) this.steer(pointer);
    });

    const onPointerUp = (pointer: Phaser.Input.Pointer) => {
      if (pointer.id !== this.activePointerId) return;

      this.activePointerId = null;
      this._moveX = 0;
      this._moveY = 0;
      this._isActive = false;

      this.draw();
    };

    this.scene.input.on('pointerup', onPointerUp);
    this.scene.input.on('pointerupoutside', onPointerUp);
  }

  private steer(pointer: Phaser.Input.Pointer): void {
    const dx = pointer.x - this.originX;
    const dy = pointer.y - this.originY;
    const tilt = Math.min(1, Math.hypot(dx, dy) / this.baseRadius);
    // Remap from [deadZone..1] to [0..1]
    const strength = Math.max(0, (tilt - this.deadZone) / (1 - this.deadZone));
    const angle = Math.atan2(dy, dx);
    this._moveX = Math.cos(angle) * strength;
    this._moveY = Math.sin(angle) * strength;
    this.draw();
  }

  /** Faint while idle, brighter while in use. */
  private draw(): void {
    const alpha = this._isActive ? 1 : 0.5;
    this.base.clear().setPosition(this.padX, this.padY);
    this.base.fillStyle(0x222222, 0.5 * alpha).fillCircle(0, 0, this.baseRadius);
    this.base.lineStyle(2, 0x00ffff, 0.6 * alpha).strokeCircle(0, 0, this.baseRadius);

    this.thumb.clear().setPosition(this.padX + this._moveX * this.baseRadius, this.padY + this._moveY * this.baseRadius);
    this.thumb.fillStyle(0x00ffff, 0.6 * alpha).fillCircle(0, 0, this.thumbRadius);
    this.thumb.lineStyle(2, 0x00ffff, 0.9 * alpha).strokeCircle(0, 0, this.thumbRadius);
  }

  layout(screenHeight: number): void {
    this.padX = this.padMargin + this.baseRadius;
    this.padY = screenHeight - this.padMargin - this.baseRadius;
    this.draw();
  }

  setVisible(visible: boolean): void {
    this.base.setVisible(visible);
    this.thumb.setVisible(visible);
  }

  /** Get the movement direction angle in radians (for dash direction etc.) */
  getDirection(): number {
    return Math.atan2(this._moveY, this._moveX);
  }

  destroy(): void {
    this.base.destroy();
    this.thumb.destroy();
  }
}
