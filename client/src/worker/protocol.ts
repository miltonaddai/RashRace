import type { RaceEvent, RacePhase } from '@rash-race/shared/sim/race.ts';
import type { Replay } from '@rash-race/shared/replay/encoding.ts';

export interface CarSnapshot {
  pos: [number, number, number];
  rot: [number, number, number, number];
  speed: number;
  /** Per wheel: suspension length, steering angle, spin angle. */
  wheels: [number, number, number][];
}

export type ToWorker =
  /** autopilot: target speed in m/s for the built-in driver (demo / testing), or null for the player. */
  | { type: 'start'; trackId: string; ghost: Replay | null; autopilot: number | null }
  | { type: 'input'; bits: number };

export type FromWorker =
  | { type: 'ready' }
  | {
      type: 'snapshot';
      tick: number;
      phase: RacePhase;
      raceTicks: number;
      nextCheckpoint: number;
      car: CarSnapshot;
      ghost: CarSnapshot | null;
    }
  | { type: 'events'; events: RaceEvent[] }
  | { type: 'finished'; replay: Replay; splits: number[] }
  | { type: 'error'; message: string };
