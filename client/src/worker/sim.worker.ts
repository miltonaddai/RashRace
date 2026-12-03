/// <reference lib="webworker" />
import { initPhysics } from '@rash-race/shared/sim/physics.ts';
import { RaceSim } from '@rash-race/shared/sim/race.ts';
import type { CarState } from '@rash-race/shared/sim/car.ts';
import { DT } from '@rash-race/shared/sim/constants.ts';
import { TRACKS } from '@rash-race/shared/track/tracks.ts';
import { buildTrack, trackHash } from '@rash-race/shared/track/builder.ts';
import { decodeInputs, encodeInputs, type Replay } from '@rash-race/shared/replay/encoding.ts';
import { TICK_RATE } from '@rash-race/shared/sim/constants.ts';
import { Autopilot } from '@rash-race/shared/sim/autopilot.ts';
import type { CarSnapshot, FromWorker, ToWorker } from './protocol.ts';

declare const self: DedicatedWorkerGlobalScope;

const MAX_STEPS_PER_FRAME = 25;

let player: RaceSim | null = null;
let ghost: RaceSim | null = null;
let ghostInputs: Uint8Array | null = null;
let input = 0;
let accumulator = 0;
let last = 0;
let timer: ReturnType<typeof setInterval> | null = null;
let finishedSent = false;
let pilot: Autopilot | null = null;

const post = (msg: FromWorker) => self.postMessage(msg);

function snapshot(s: CarState): CarSnapshot {
  return {
    pos: [s.pos.x, s.pos.y, s.pos.z],
    rot: [s.rot.x, s.rot.y, s.rot.z, s.rot.w],
    speed: s.speed,
    wheels: s.wheels.map((w) => [w.suspension, w.steer, w.spin]),
  };
}

function start(trackId: string, ghostReplay: Replay | null, autopilot: number | null): void {
  player?.free();
  ghost?.free();
  player = ghost = null;
  ghostInputs = null;
  const def = TRACKS[trackId];
  if (!def) {
    post({ type: 'error', message: `Unknown track ${trackId}` });
    return;
  }
  // Each sim gets a fresh world built the same way; that is what makes replays reproducible.
  const built = buildTrack(def);
  player = RaceSim.createSync(built);
  pilot = autopilot ? new Autopilot(built, autopilot) : null;
  if (ghostReplay && ghostReplay.trackHash === trackHash(def) && ghostReplay.tickRate === TICK_RATE) {
    ghost = RaceSim.createSync(built);
    ghostInputs = decodeInputs(ghostReplay.inputs);
  }
  finishedSent = false;
  accumulator = 0;
  last = performance.now();
  timer ??= setInterval(loop, 4);
}

function loop(): void {
  if (!player) return;
  const now = performance.now();
  accumulator += (now - last) / 1000;
  last = now;

  let steps = 0;
  while (accumulator >= DT && steps < MAX_STEPS_PER_FRAME) {
    accumulator -= DT;
    steps++;
    const events = player.step(pilot ? pilot.input(player.carState()) : input);
    if (events.length) post({ type: 'events', events });
    if (ghost && ghostInputs) {
      const i = ghost.inputs.length;
      ghost.step(ghost.phase === 'racing' ? (ghostInputs[i] ?? 0) : 0);
    }
  }
  if (steps === MAX_STEPS_PER_FRAME) accumulator = 0;
  if (!steps) return;

  post({
    type: 'snapshot',
    tick: player.tick,
    phase: player.phase,
    raceTicks: player.raceTicks,
    nextCheckpoint: player.nextCheckpoint,
    car: snapshot(player.carState()),
    ghost: ghost && ghost.phase !== 'finished' ? snapshot(ghost.carState()) : null,
  });

  if (player.phase === 'finished' && !finishedSent && player.finishTicks !== null) {
    finishedSent = true;
    const def = player.track.def;
    post({
      type: 'finished',
      splits: [...player.splits],
      replay: {
        version: 1,
        trackId: def.id,
        trackHash: trackHash(def),
        tickRate: TICK_RATE,
        inputs: encodeInputs(player.inputs),
        finishTicks: player.finishTicks,
      },
    });
  }
}

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const msg = e.data;
  if (msg.type === 'input') input = msg.bits;
  else if (msg.type === 'start') start(msg.trackId, msg.ghost, msg.autopilot);
};

initPhysics()
  .then(() => post({ type: 'ready' }))
  .catch((err: unknown) => post({ type: 'error', message: String(err) }));
