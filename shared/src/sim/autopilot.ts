import { Input } from './constants.ts';
import type { CarState } from './car.ts';
import type { BuiltTrack } from '../track/builder.ts';
import { dot, rotateByQuat, sub, v3, length } from '../math/vec3.ts';

/**
 * Simple centerline-following driver that outputs the same digital inputs a player
 * would. Used by tests to produce real laps; also handy for attract mode or bots.
 */
export class Autopilot {
  private index = 0;
  private wasRespawn = false;
  private stuckTicks = 0;

  constructor(private track: BuiltTrack, private targetSpeed = 40) {}

  input(car: CarState): number {
    const line = this.track.centerline;
    let best = Infinity;
    const from = Math.max(0, this.index - 20);
    const to = Math.min(line.length, this.index + 60);
    for (let i = from; i < to; i++) {
      const d = length(sub(line[i]!.pos, car.pos));
      if (d < best) {
        best = d;
        this.index = i;
      }
    }
    if (best > 25) {
      // Lost (e.g. after a respawn): search the whole line.
      for (let i = 0; i < line.length; i++) {
        const d = length(sub(line[i]!.pos, car.pos));
        if (d < best) {
          best = d;
          this.index = i;
        }
      }
    }

    const here = line[this.index]!;
    const lookahead = 6 + Math.abs(car.speed) * 0.35;
    let target = here;
    for (let i = this.index; i < line.length; i++) {
      target = line[i]!;
      if (target.dist - here.dist >= lookahead) break;
    }

    const toTarget = sub(target.pos, car.pos);
    const right = rotateByQuat(v3(-1, 0, 0), car.rot);
    const lateral = dot(toTarget, right);

    let bits = 0;
    if (lateral > 0.4) bits |= Input.Right;
    else if (lateral < -0.4) bits |= Input.Left;

    // Slow down for tight sections and big steering demands.
    const upcoming = line[Math.min(line.length - 1, this.index + 12)]!;
    const turn = 1 - dot(here.forward, upcoming.forward);
    const wanted = turn > 0.08 ? this.targetSpeed * 0.75 : this.targetSpeed;
    if (car.speed < wanted) bits |= Input.Throttle;
    else if (car.speed > wanted + 6) bits |= Input.Brake;

    this.stuckTicks = Math.abs(car.speed) < 0.5 ? this.stuckTicks + 1 : 0;
    if (this.stuckTicks > 150 && !this.wasRespawn) {
      bits |= Input.Respawn;
      this.stuckTicks = 0;
    }
    this.wasRespawn = (bits & Input.Respawn) !== 0;
    return bits;
  }
}
