import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ BlendModes: { ADD: 1 } }));

import { GameScreenEffects } from '../../src/effects/GameScreenEffects';

function setup() {
  const graphics: { fillRect: ReturnType<typeof vi.fn> }[] = [];
  const scene = {
    add: {
      graphics: () => {
        const g = {
          setDepth: vi.fn(), setScrollFactor: vi.fn(), setBlendMode: vi.fn(),
          setVisible: vi.fn(), clear: vi.fn(), fillStyle: vi.fn(), fillRect: vi.fn(),
        };
        graphics.push(g);
        return g;
      },
    },
    scale: { width: 1280, height: 720 },
  };
  const effects = new GameScreenEffects(scene as never);
  const vignette = graphics[0]; // created first in setupGraphics
  const drawsVignette = (): boolean => {
    vignette.fillRect.mockClear();
    effects.update(1 / 60);
    return vignette.fillRect.mock.calls.length > 0;
  };
  return { effects, drawsVignette };
}

describe('low health vignette', () => {
  it('disappears once health is restored', () => {
    const { effects, drawsVignette } = setup();
    effects.setLowHealth(true, 0.1);
    expect(drawsVignette()).toBe(true);
    effects.setLowHealth(false, 1);
    expect(drawsVignette()).toBe(false);
  });

  it('does not cancel other vignettes while health is fine', () => {
    const { effects, drawsVignette } = setup();
    Object.assign(effects, { vignetteIntensity: 0.4 });
    effects.setLowHealth(false, 1);
    expect(drawsVignette()).toBe(true);
  });
});
