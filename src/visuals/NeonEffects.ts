/** Neon textures for shots, XP and particles, drawn once in code. */

import type * as Phaser from 'phaser';

type Paint = (ctx: CanvasRenderingContext2D, width: number, height: number) => void;

function bolt(color: string): Paint {
  return (ctx, w, h) => {
    ctx.lineCap = 'round';
    ctx.shadowColor = color;
    for (const [style, width, blur] of [[color, 9, 14], ['#ffffff', 4, 4]] as const) {
      ctx.strokeStyle = style;
      ctx.lineWidth = width;
      ctx.shadowBlur = blur;
      ctx.beginPath();
      ctx.moveTo(w / 2, 18);
      ctx.lineTo(w / 2, h - 18);
      ctx.stroke();
    }
  };
}

/** Enemy shots are round, so they cannot be confused with the player's bolts. */
function orbShot(color: string): Paint {
  return (ctx, w, h) => {
    ctx.shadowColor = color;
    for (const [style, radius, blur] of [[color, 13, 16], ['#ffffff', 6, 4]] as const) {
      ctx.fillStyle = style;
      ctx.shadowBlur = blur;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  };
}

function crystal(color: string, radius: number): Paint {
  return (ctx, w, h) => {
    ctx.translate(w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(0, -radius);
    ctx.lineTo(radius * 0.7, 0);
    ctx.lineTo(0, radius);
    ctx.lineTo(-radius * 0.7, 0);
    ctx.closePath();
    ctx.shadowColor = color;
    ctx.shadowBlur = 16;
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = color;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = color;
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
  };
}

const glow: Paint = (ctx, w, h) => {
  const half = w / 2;
  const gradient = ctx.createRadialGradient(half, half, 0, half, half, half);
  gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
  gradient.addColorStop(0.3, 'rgba(255, 255, 255, 0.5)');
  gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);
};

const TEXTURES: Readonly<Record<string, readonly [width: number, height: number, paint: Paint]>> = {
  projectile_laser: [44, 90, bolt('#00d9ff')],
  projectile_crit: [44, 90, bolt('#ffb300')],
  projectile_missile: [44, 70, bolt('#ff5bd0')],
  projectile_enemy: [64, 64, orbShot('#ff2b5e')],
  xp_orb: [72, 72, crystal('#39ff88', 20)],
  xp_orb_large: [96, 96, crystal('#ffe14d', 30)],
  // Tinted, additive particles
  star: [48, 48, glow],
  fire: [64, 64, glow],
};

export function createEffectTextures(scene: Phaser.Scene): void {
  for (const [key, [width, height, paint]] of Object.entries(TEXTURES)) {
    if (scene.textures.exists(key)) continue;
    const texture = scene.textures.createCanvas(key, width, height);
    if (!texture) continue;
    paint(texture.context, width, height);
    texture.refresh();
  }
}
