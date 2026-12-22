import { describe, expect, it } from 'vitest';
import { getBotOptions } from '../../src/shared/utils/urlParams';
import { decideBotMove, type BotView } from '../../src/systems/BotPlayer';

const view = (overrides: Partial<BotView> = {}): BotView => ({
  player: { x: 640, y: 360 },
  hpRatio: 1,
  enemies: [],
  enemyProjectiles: [],
  pickups: [],
  bounds: { width: 1280, height: 720 },
  ...overrides,
});

describe('decideBotMove', () => {
  it('stays put when nothing threatens it', () => {
    expect(decideBotMove(view())).toMatchObject({ moveX: 0, moveY: 0, target: null, dash: false });
  });

  it('runs from an enemy and aims at the closest one on screen', () => {
    const near = { x: 740, y: 360 };
    const decision = decideBotMove(view({ enemies: [{ x: 900, y: 360 }, near, { x: -20, y: 360 }] }));
    expect(decision.moveX).toBeLessThan(0);
    expect(decision.target).toBe(near);
  });

  it('collects pickups, unless an enemy is close', () => {
    const pickups = [{ x: 900, y: 360 }];
    expect(decideBotMove(view({ pickups })).moveX).toBeGreaterThan(0);
    expect(decideBotMove(view({ pickups, enemies: [{ x: 720, y: 360 }] })).moveX).toBeLessThan(0);
  });

  it('is not held back by the center when a pickup lies near the edge', () => {
    const decision = decideBotMove(view({ player: { x: 1000, y: 360 }, pickups: [{ x: 1240, y: 360 }] }));
    expect(decision.moveX).toBe(1);
  });

  it('leaves a spot marked by a boss, even when it stands in its middle', () => {
    const strike = { x: 640, y: 360, radius: 130 };
    const centered = decideBotMove(view({ strikes: [strike] }));
    expect(Math.hypot(centered.moveX, centered.moveY)).toBeCloseTo(1);
    const enemies = [{ x: 540, y: 360 }];
    expect(decideBotMove(view({ player: { x: 600, y: 360 }, strikes: [strike], enemies })).moveX).toBeLessThan(0);
    expect(decideBotMove(view({ player: { x: 900, y: 360 }, strikes: [strike], bounds: { width: 1800, height: 720 } })).moveX).toBe(0);
  });

  it('keeps away from a laser', () => {
    expect(decideBotMove(view({ lasers: [{ x: 640, y: 300 }] })).moveY).toBeGreaterThan(0);
  });

  it('uses the shield only when hurt and in danger', () => {
    const enemies = [{ x: 700, y: 360 }];
    expect(decideBotMove(view({ enemies })).shield).toBe(false);
    expect(decideBotMove(view({ enemies, hpRatio: 0.3 })).shield).toBe(true);
  });
});

describe('getBotOptions', () => {
  it.each([
    ['', false, 1],
    ['?speed=4', false, 1],
    ['?bot=1', true, 1],
    ['?bot=1&speed=4', true, 4],
    ['?bot=1&speed=999', true, 10],
    ['?bot=1&speed=abc', true, 1],
  ])('%s', (search, enabled, speed) => {
    expect(getBotOptions(search)).toEqual({ enabled, speed });
  });
});
