import type RAPIER_NS from '@dimforge/rapier3d-deterministic-compat';
import { RAPIER } from './physics.ts';
import { DT, Input } from './constants.ts';
import { CAR, WHEELS } from './carConfig.ts';
import type { Quat, Vec3 } from '../math/vec3.ts';

export { CAR, WHEELS };

type World = RAPIER_NS.World;
type RigidBody = RAPIER_NS.RigidBody;
type Vehicle = RAPIER_NS.DynamicRayCastVehicleController;

export interface WheelState {
  /** Current suspension length along local -Y from the wheel's connection point. */
  suspension: number;
  steer: number;
  spin: number;
  contact: boolean;
}

export interface CarState {
  pos: Vec3;
  rot: Quat;
  vel: Vec3;
  /** Signed forward speed in m/s. */
  speed: number;
  wheels: WheelState[];
}

export class Car {
  readonly body: RigidBody;
  readonly vehicle: Vehicle;
  private steer = 0;
  private airTicks = 0;

  constructor(private world: World, pos: Vec3, rot: Quat) {
    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(pos.x, pos.y, pos.z)
      .setRotation(rot)
      .setLinearDamping(CAR.linearDamping)
      .setAngularDamping(CAR.angularDamping)
      .setCcdEnabled(true)
      .setCanSleep(false);
    this.body = world.createRigidBody(desc);
    const h = CAR.halfExtents;
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(h.x, h.y, h.z).setDensity(CAR.density).setFriction(0.3).setRestitution(0.05),
      this.body,
    );

    this.vehicle = world.createVehicleController(this.body);
    this.vehicle.indexUpAxis = 1;
    this.vehicle.setIndexForwardAxis = 2;
    WHEELS.forEach((w, i) => {
      this.vehicle.addWheel(w.pos, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, CAR.suspensionRest, CAR.wheelRadius);
      this.vehicle.setWheelSuspensionStiffness(i, CAR.suspensionStiffness);
      this.vehicle.setWheelSuspensionCompression(i, CAR.suspensionCompression);
      this.vehicle.setWheelSuspensionRelaxation(i, CAR.suspensionRelaxation);
      this.vehicle.setWheelMaxSuspensionTravel(i, 0.3);
      this.vehicle.setWheelMaxSuspensionForce(i, 1e6);
      this.vehicle.setWheelFrictionSlip(i, CAR.frictionSlip);
      this.vehicle.setWheelSideFrictionStiffness(i, CAR.sideFrictionStiffness);
    });
  }

  /** Apply one tick of driver input. Call before world.step(). */
  drive(input: number, hold = false): void {
    const speed = this.vehicle.currentVehicleSpeed();
    const throttle = (input & Input.Throttle) !== 0;
    const brake = (input & Input.Brake) !== 0;
    const steerDir = ((input & Input.Left) !== 0 ? 1 : 0) - ((input & Input.Right) !== 0 ? 1 : 0);

    const maxSteer = CAR.maxSteer / (1 + Math.abs(speed) / 22);
    const target = steerDir * maxSteer;
    const delta = target - this.steer;
    const maxDelta = CAR.steerRate * DT;
    this.steer += Math.max(-maxDelta, Math.min(maxDelta, delta));

    let engine = 0;
    let brakeForce = 0;
    if (throttle && !brake) {
      engine = speed < -1 ? 0 : CAR.engineForce * Math.max(0, 1 - speed / CAR.topSpeed);
      if (speed < -1) brakeForce = CAR.brakeForce;
    } else if (brake && !throttle) {
      if (speed > 1) brakeForce = CAR.brakeForce;
      else engine = -CAR.reverseForce * Math.max(0, 1 + speed / 12);
    } else if (!throttle && !brake) {
      brakeForce = 0.6;
    }
    if (hold) {
      engine = 0;
      brakeForce = CAR.brakeForce;
    }

    for (let i = 0; i < WHEELS.length; i++) {
      const front = WHEELS[i]!.front;
      this.vehicle.setWheelSteering(i, front ? this.steer : 0);
      this.vehicle.setWheelEngineForce(i, front ? 0 : engine);
      this.vehicle.setWheelBrake(i, brakeForce);
    }

    this.vehicle.updateVehicle(DT);

    let contacts = 0;
    for (let i = 0; i < WHEELS.length; i++) if (this.vehicle.wheelIsInContact(i)) contacts++;
    const up = rotY(this.body.rotation());
    // Keep pressing into walls and loop ceilings briefly after losing contact so loops forgive small speed deficits.
    if (contacts > 0) this.airTicks = 0;
    else this.airTicks++;
    const grace = up.y < 0.7 ? CAR.stickGraceTicks : 0;
    if (contacts > 0 || this.airTicks <= grace) {
      const accel = CAR.stickBase + CAR.stickPerSpeed * Math.abs(speed);
      const j = -this.body.mass() * accel * DT;
      this.body.applyImpulse({ x: up.x * j, y: up.y * j, z: up.z * j }, true);
    }
  }

  teleport(pos: Vec3, rot: Quat): void {
    this.body.setTranslation(pos, true);
    this.body.setRotation(rot, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.steer = 0;
    this.airTicks = 0;
  }

  state(): CarState {
    const t = this.body.translation();
    const r = this.body.rotation();
    const v = this.body.linvel();
    const wheels: WheelState[] = WHEELS.map((_, i) => ({
      suspension: this.vehicle.wheelSuspensionLength(i) ?? CAR.suspensionRest,
      steer: this.vehicle.wheelSteering(i) ?? 0,
      spin: this.vehicle.wheelRotation(i) ?? 0,
      contact: this.vehicle.wheelIsInContact(i),
    }));
    return {
      pos: { x: t.x, y: t.y, z: t.z },
      rot: { x: r.x, y: r.y, z: r.z, w: r.w },
      vel: { x: v.x, y: v.y, z: v.z },
      speed: this.vehicle.currentVehicleSpeed(),
      wheels,
    };
  }

  free(): void {
    this.world.removeVehicleController(this.vehicle);
  }
}

/** Local +Y axis of a rotation. */
function rotY(q: Quat): Vec3 {
  return {
    x: 2 * (q.x * q.y - q.w * q.z),
    y: 1 - 2 * (q.x * q.x + q.z * q.z),
    z: 2 * (q.y * q.z + q.w * q.x),
  };
}
