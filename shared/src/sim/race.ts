import type RAPIER_NS from '@dimforge/rapier3d-deterministic-compat';
import { initPhysics, RAPIER } from './physics.ts';
import { Car, type CarState } from './car.ts';
import { COUNTDOWN_TICKS, DT, GRAVITY, Input } from './constants.ts';
import { buildColliderMeshes, buildTrack, spawnAt, type BuiltTrack, type Gate } from '../track/builder.ts';
import type { TrackDef } from '../track/types.ts';
import { dot, sub, type Quat, type Vec3 } from '../math/vec3.ts';

export type RacePhase = 'countdown' | 'racing' | 'finished';

export interface RaceEvent {
  type: 'checkpoint' | 'finish' | 'respawn';
  /** Race ticks elapsed when the event happened. */
  ticks: number;
  index?: number;
}

/**
 * One car on one track in its own physics world. Fully deterministic: the same
 * track and the same input sequence always produce the same result, which is what
 * ghosts, replays and server-side verification rely on.
 */
export class RaceSim {
  readonly track: BuiltTrack;
  readonly world: RAPIER_NS.World;
  readonly car: Car;

  tick = 0;
  raceTicks = 0;
  phase: RacePhase = 'countdown';
  /** Index of the next checkpoint to hit. */
  nextCheckpoint = 0;
  splits: number[] = [];
  finishTicks: number | null = null;
  /** Inputs applied during the racing phase, one byte per tick. */
  readonly inputs: number[] = [];

  private checkpoints: Gate[];
  private finishGate: Gate | undefined;
  private respawn: { pos: Vec3; rot: Quat };
  private prevInput = 0;
  private prevPos: Vec3;

  private constructor(def: TrackDef | BuiltTrack) {
    this.track = 'strips' in def ? def : buildTrack(def);
    this.world = new RAPIER.World({ x: 0, y: GRAVITY, z: 0 });
    this.world.timestep = DT;

    for (const mesh of buildColliderMeshes(this.track)) {
      this.world.createCollider(
        RAPIER.ColliderDesc.trimesh(mesh.vertices, mesh.indices, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES)
          .setFriction(0.6),
      );
    }

    this.checkpoints = this.track.gates.filter((g) => g.kind === 'checkpoint').sort((a, b) => a.order - b.order);
    this.finishGate = this.track.gates.find((g) => g.kind === 'finish');
    this.respawn = this.track.spawn;
    this.car = new Car(this.world, this.respawn.pos, this.respawn.rot);
    this.prevPos = this.respawn.pos;
  }

  static async create(def: TrackDef | BuiltTrack): Promise<RaceSim> {
    await initPhysics();
    return new RaceSim(def);
  }

  /** Requires initPhysics() to have resolved. */
  static createSync(def: TrackDef | BuiltTrack): RaceSim {
    return new RaceSim(def);
  }

  /** Advance one fixed tick. Input is ignored outside the racing phase. */
  step(input: number): RaceEvent[] {
    const events: RaceEvent[] = [];
    const racing = this.phase === 'racing';
    const applied = racing ? input & 0xff : 0;
    if (racing) this.inputs.push(applied);

    if (racing && applied & Input.Respawn && !(this.prevInput & Input.Respawn)) {
      this.car.teleport(this.respawn.pos, this.respawn.rot);
      events.push({ type: 'respawn', ticks: this.raceTicks });
    }
    this.prevInput = applied;

    this.car.drive(this.phase === 'racing' ? applied : 0, this.phase !== 'racing');
    this.world.step();
    this.tick++;

    if (this.phase === 'countdown') {
      if (this.tick >= COUNTDOWN_TICKS) this.phase = 'racing';
      this.prevPos = this.car.body.translation();
      return events;
    }
    if (this.phase !== 'racing') return events;

    this.raceTicks++;
    const pos = this.car.body.translation();
    const cp = this.checkpoints[this.nextCheckpoint];
    if (cp && crossed(cp, this.prevPos, pos)) {
      this.splits.push(this.raceTicks);
      this.respawn = spawnAt(cp);
      events.push({ type: 'checkpoint', ticks: this.raceTicks, index: this.nextCheckpoint });
      this.nextCheckpoint++;
    } else if (!cp && this.finishGate && crossed(this.finishGate, this.prevPos, pos)) {
      this.finishTicks = this.raceTicks;
      this.phase = 'finished';
      events.push({ type: 'finish', ticks: this.raceTicks });
    } else if (pos.y < this.track.killY) {
      this.car.teleport(this.respawn.pos, this.respawn.rot);
      events.push({ type: 'respawn', ticks: this.raceTicks });
    }
    this.prevPos = this.car.body.translation();
    return events;
  }

  carState(): CarState {
    return this.car.state();
  }

  /** Bit-exact fingerprint of the physical state, for determinism checks. */
  fingerprint(): string {
    const s = this.car.state();
    const nums = [s.pos.x, s.pos.y, s.pos.z, s.rot.x, s.rot.y, s.rot.z, s.rot.w, s.vel.x, s.vel.y, s.vel.z];
    const f = new Float64Array(nums);
    return Array.from(new Uint32Array(f.buffer), (n) => n.toString(16).padStart(8, '0')).join('');
  }

  free(): void {
    this.car.free();
    this.world.free();
  }
}

function crossed(g: Gate, from: Vec3, to: Vec3): boolean {
  const a = dot(sub(from, g.pos), g.forward);
  const b = dot(sub(to, g.pos), g.forward);
  if (!(a < 0 && b >= 0)) return false;
  const rel = sub(to, g.pos);
  const side = Math.abs(dot(rel, g.right));
  const height = dot(rel, g.up);
  return side <= g.halfWidth && height >= -2 && height <= g.height;
}
