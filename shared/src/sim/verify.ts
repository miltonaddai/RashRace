import { RaceSim } from './race.ts';
import { decodeInputs, type Replay } from '../replay/encoding.ts';
import { TICK_RATE } from './constants.ts';
import { trackHash } from '../track/builder.ts';
import type { TrackDef } from '../track/types.ts';

export interface SimResult {
  finished: boolean;
  finishTicks: number | null;
  splits: number[];
  fingerprint: string;
  ticks: number;
}

/** Re-simulate a full run from inputs only, in a fresh world. */
export async function simulateInputs(track: TrackDef, inputs: ArrayLike<number>): Promise<SimResult> {
  const sim = await RaceSim.create(track);
  try {
    while (sim.phase === 'countdown') sim.step(0);
    for (let i = 0; i < inputs.length && sim.phase === 'racing'; i++) sim.step(inputs[i]!);
    return {
      finished: sim.phase === 'finished',
      finishTicks: sim.finishTicks,
      splits: [...sim.splits],
      fingerprint: sim.fingerprint(),
      ticks: sim.tick,
    };
  } finally {
    sim.free();
  }
}

export type VerifyResult =
  | { ok: true; finishTicks: number; splits: number[] }
  | { ok: false; reason: string };

/** Server-side check: does this replay really finish the track in the claimed time? */
export async function verifyReplay(track: TrackDef, replay: Replay): Promise<VerifyResult> {
  if (replay.version !== 1) return { ok: false, reason: 'unsupported replay version' };
  if (replay.trackId !== track.id || replay.trackHash !== trackHash(track)) {
    return { ok: false, reason: 'replay was recorded on a different track version' };
  }
  if (replay.tickRate !== TICK_RATE) return { ok: false, reason: 'tick rate mismatch' };
  let inputs: Uint8Array;
  try {
    inputs = decodeInputs(replay.inputs);
  } catch (e) {
    return { ok: false, reason: (e as Error).message };
  }
  const result = await simulateInputs(track, inputs);
  if (!result.finished || result.finishTicks === null) return { ok: false, reason: 'replay does not finish' };
  if (result.finishTicks !== replay.finishTicks) return { ok: false, reason: 'claimed time does not match simulation' };
  return { ok: true, finishTicks: result.finishTicks, splits: result.splits };
}
