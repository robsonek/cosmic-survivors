/**
 * Single entry point for bitECS.
 *
 * bitECS 0.4 moved the component/query API used by this project to
 * `bitecs/legacy`, while world and entity functions stay in the core package.
 */
export { createWorld, resetWorld, addEntity, removeEntity, entityExists } from 'bitecs';
export type { World as IWorld } from 'bitecs';
export {
  Types,
  defineComponent,
  defineQuery,
  enterQuery,
  exitQuery,
  addComponent,
  removeComponent,
  hasComponent,
  Not,
  Changed,
} from 'bitecs/legacy';
