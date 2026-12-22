import { describe, expect, it } from 'vitest';
import {
  Types,
  addComponent,
  addEntity,
  createWorld,
  defineComponent,
  defineQuery,
  enterQuery,
  entityExists,
  exitQuery,
  hasComponent,
  removeEntity,
} from '@ecs/bitecs';

describe('bitECS adapter', () => {
  it('keeps the query, enter and exit semantics the systems rely on', () => {
    const Health = defineComponent({ current: Types.f32 });
    const world = createWorld();
    const query = defineQuery([Health]);
    const entered = enterQuery(query);
    const exited = exitQuery(query);
    query(world);
    entered(world);
    exited(world);

    const entity = addEntity(world);
    addComponent(world, Health, entity);
    Health.current[entity] = 50;

    expect(hasComponent(world, Health, entity)).toBe(true);
    expect([...query(world)]).toEqual([entity]);
    expect([...entered(world)]).toEqual([entity]);
    expect([...entered(world)]).toEqual([]);

    removeEntity(world, entity);
    expect(entityExists(world, entity)).toBe(false);
    expect([...query(world)]).toEqual([]);
    expect([...exited(world)]).toEqual([entity]);
  });
});
