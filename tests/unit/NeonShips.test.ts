import { describe, expect, it } from 'vitest';
import { BOSS_TYPES, ENEMY_TYPES } from '../../src/systems/WaveManager';
import { MAX_HALF_WIDTH, SHIP_SPECS } from '../../src/visuals/NeonShips';

describe('SHIP_SPECS', () => {
  it('has a drawing for the player and every enemy and boss', () => {
    const needed = [...Object.values(ENEMY_TYPES), ...Object.values(BOSS_TYPES)].map((t) => t.texture);
    expect(Object.keys(SHIP_SPECS).sort()).toEqual(['player', ...needed].sort());
  });

  it.each(Object.entries(SHIP_SPECS))('%s fits its texture', (_key, spec) => {
    for (const [x, y] of [...spec.hull, ...(spec.details ?? []).flat()]) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(MAX_HALF_WIDTH);
      expect(Math.abs(y)).toBeLessThanOrEqual(1);
    }
  });
});
