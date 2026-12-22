/**
 * bitecs 0.4.0 declares `./dist/legacy/index.d.ts` but does not publish it.
 * Remove this file once the package ships its own types.
 */
declare module 'bitecs/legacy' {
  import type { World } from 'bitecs';

  export const Types: {
    readonly i8: 'i8';
    readonly ui8: 'ui8';
    readonly ui8c: 'ui8c';
    readonly i16: 'i16';
    readonly ui16: 'ui16';
    readonly i32: 'i32';
    readonly ui32: 'ui32';
    readonly f32: 'f32';
    readonly f64: 'f64';
    readonly eid: 'eid';
  };

  interface ArrayByType {
    i8: Int8Array;
    ui8: Uint8Array;
    ui8c: Uint8ClampedArray;
    i16: Int16Array;
    ui16: Uint16Array;
    i32: Int32Array;
    ui32: Uint32Array;
    f32: Float32Array;
    f64: Float64Array;
    eid: Uint32Array;
  }

  type SchemaType = keyof ArrayByType;
  export interface ISchema {
    [key: string]: SchemaType | readonly [SchemaType, number] | ISchema;
  }
  export type ComponentType<T extends ISchema> = {
    [K in keyof T]: T[K] extends SchemaType
      ? ArrayByType[T[K]]
      : T[K] extends readonly [infer U extends SchemaType, number]
        ? ArrayByType[U][]
        : T[K] extends ISchema
          ? ComponentType<T[K]>
          : never;
  };

  type QueryFn = (world: World) => number[];

  export function defineComponent<const T extends ISchema>(schema?: T, max?: number): ComponentType<T>;
  export function defineQuery(components: readonly unknown[]): QueryFn;
  export function enterQuery(query: QueryFn): QueryFn;
  export function exitQuery(query: QueryFn): QueryFn;
  export function addComponent(world: World, component: unknown, entity: number): void;
  export function removeComponent(world: World, component: unknown, entity: number): void;
  export function hasComponent(world: World, component: unknown, entity: number): boolean;
  export function Not(component: unknown): unknown;
  export function Changed(component: unknown): unknown;
}
