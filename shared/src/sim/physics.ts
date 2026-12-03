import RAPIER from '@dimforge/rapier3d-deterministic-compat';

let ready: Promise<typeof RAPIER> | null = null;

/** Loads the physics WASM once. Safe to call from the browser, a worker or Node. */
export function initPhysics(): Promise<typeof RAPIER> {
  ready ??= RAPIER.init().then(() => RAPIER);
  return ready;
}

export { RAPIER };
