import type { Vec3 } from '../math/vec3.ts';

/** Tunables for the arcade handling model. */
export const CAR = {
  halfExtents: { x: 0.9, y: 0.3, z: 1.9 },
  density: 220,
  wheelRadius: 0.4,
  suspensionRest: 0.35,
  suspensionStiffness: 60,
  suspensionCompression: 4.4,
  suspensionRelaxation: 6,
  frictionSlip: 3.5,
  sideFrictionStiffness: 1.1,
  engineForce: 4800,
  reverseForce: 1200,
  brakeForce: 22,
  topSpeed: 75,
  maxSteer: 0.55,
  steerRate: 3.2,
  /** Extra acceleration pressing the car into the track while grounded (m/s^2): base + per m/s. */
  stickBase: 10,
  stickPerSpeed: 0.35,
  stickGraceTicks: 25,
  linearDamping: 0.05,
  angularDamping: 0.9,
} as const;

export const WHEELS: { pos: Vec3; front: boolean }[] = [
  { pos: { x: 0.85, y: -0.1, z: 1.25 }, front: true },
  { pos: { x: -0.85, y: -0.1, z: 1.25 }, front: true },
  { pos: { x: 0.85, y: -0.1, z: -1.25 }, front: false },
  { pos: { x: -0.85, y: -0.1, z: -1.25 }, front: false },
];
