import * as THREE from 'three';

const OFFSET_BACK = 7.5;
const OFFSET_UP = 2.6;
const LOOK_AHEAD = 4;

/** Spring-damped chase camera that rolls with the car through loops and banks. */
export class ChaseCamera {
  readonly camera: THREE.PerspectiveCamera;
  private pos = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);
  private initialized = false;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(70, aspect, 0.1, 2500);
  }

  snap(): void {
    this.initialized = false;
  }

  update(target: THREE.Object3D, speed: number, dt: number): void {
    const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(target.quaternion);
    const carUp = new THREE.Vector3(0, 1, 0).applyQuaternion(target.quaternion);
    // Blend toward world up when the car is upright so bumps don't shake the horizon.
    const blendedUp = carUp.clone().lerp(new THREE.Vector3(0, 1, 0), Math.max(0, carUp.y) * 0.6).normalize();

    const back = OFFSET_BACK + Math.min(Math.abs(speed) * 0.04, 2.5);
    const desired = target.position.clone().addScaledVector(forward, -back).addScaledVector(blendedUp, OFFSET_UP);

    if (!this.initialized) {
      this.pos.copy(desired);
      this.up.copy(blendedUp);
      this.initialized = true;
    }
    const k = 1 - Math.exp(-dt * 10);
    this.pos.lerp(desired, k);
    this.up.lerp(blendedUp, 1 - Math.exp(-dt * 6)).normalize();

    this.camera.position.copy(this.pos);
    this.camera.up.copy(this.up);
    this.camera.lookAt(target.position.clone().addScaledVector(forward, LOOK_AHEAD).addScaledVector(blendedUp, 0.8));
    const fov = 70 + Math.min(Math.abs(speed) * 0.25, 14);
    if (Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov += (fov - this.camera.fov) * k;
      this.camera.updateProjectionMatrix();
    }
  }
}
