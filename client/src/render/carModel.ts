import * as THREE from 'three';
import { CAR, WHEELS } from '@rash-race/shared/sim/carConfig.ts';
import type { CarSnapshot } from '../worker/protocol.ts';

export interface CarModel {
  root: THREE.Group;
  wheels: THREE.Object3D[];
}

/** Low-poly car. Local axes match the physics body: +Z forward, +Y up. */
export function createCarModel(opts: { body: string; accent: string; ghost?: boolean }): CarModel {
  const ghost = opts.ghost ?? false;
  const mat = (color: string) =>
    new THREE.MeshStandardMaterial({
      color,
      flatShading: true,
      roughness: 0.55,
      metalness: 0.1,
      transparent: ghost,
      opacity: ghost ? 0.35 : 1,
      depthWrite: !ghost,
    });
  const bodyMat = mat(opts.body);
  const accentMat = mat(opts.accent);
  const glassMat = mat('#1d2633');
  const tireMat = mat('#1b1b1f');

  const root = new THREE.Group();
  const h = CAR.halfExtents;

  const body = new THREE.Mesh(new THREE.BoxGeometry(h.x * 2, h.y * 2, h.z * 2), bodyMat);
  root.add(body);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(h.x * 1.9, h.y * 0.9, 0.9), bodyMat);
  nose.position.set(0, -h.y * 0.25, h.z + 0.35);
  nose.rotation.x = 0.25;
  root.add(nose);

  const cabin = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.9, 0.55, 4, 1), glassMat);
  cabin.rotation.y = Math.PI / 4;
  cabin.scale.set(1, 1, 1.6);
  cabin.position.set(0, h.y + 0.27, -0.2);
  root.add(cabin);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.02, h.z * 2 + 0.01), accentMat);
  stripe.position.y = h.y + 0.01;
  root.add(stripe);

  const wing = new THREE.Mesh(new THREE.BoxGeometry(h.x * 2.1, 0.08, 0.5), accentMat);
  wing.position.set(0, h.y + 0.45, -h.z + 0.25);
  root.add(wing);
  for (const side of [-1, 1]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.45, 0.25), accentMat);
    strut.position.set(side * 0.55, h.y + 0.22, -h.z + 0.25);
    root.add(strut);
  }

  const wheels: THREE.Object3D[] = WHEELS.map((w) => {
    const pivot = new THREE.Group();
    pivot.position.set(w.pos.x, w.pos.y - CAR.suspensionRest, w.pos.z);
    const spin = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(CAR.wheelRadius, CAR.wheelRadius, 0.36, 10), tireMat);
    tire.rotation.z = Math.PI / 2;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.38, 6), accentMat);
    hub.rotation.z = Math.PI / 2;
    spin.add(tire, hub);
    pivot.add(spin);
    root.add(pivot);
    return pivot;
  });

  root.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = !ghost;
      o.receiveShadow = !ghost;
    }
  });
  if (ghost) root.renderOrder = 10;
  return { root, wheels };
}

const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();

/** Places a car model between two snapshots (alpha in [0, 1]). */
export function poseCar(model: CarModel, a: CarSnapshot, b: CarSnapshot, alpha: number): void {
  model.root.position.set(
    a.pos[0] + (b.pos[0] - a.pos[0]) * alpha,
    a.pos[1] + (b.pos[1] - a.pos[1]) * alpha,
    a.pos[2] + (b.pos[2] - a.pos[2]) * alpha,
  );
  qa.set(...a.rot);
  qb.set(...b.rot);
  model.root.quaternion.slerpQuaternions(qa, qb, alpha);

  model.wheels.forEach((pivot, i) => {
    const wa = a.wheels[i]!;
    const wb = b.wheels[i]!;
    const susp = wa[0] + (wb[0] - wa[0]) * alpha;
    const w = WHEELS[i]!;
    pivot.position.set(w.pos.x, w.pos.y - susp, w.pos.z);
    pivot.rotation.y = wa[1] + (wb[1] - wa[1]) * alpha;
    pivot.children[0]!.rotation.x = wb[2];
  });
}
