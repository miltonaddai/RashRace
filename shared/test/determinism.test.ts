import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  Autopilot, RaceSim, SUNSET_RIDGE, decodeInputs, encodeInputs, simulateInputs, trackHash, verifyReplay,
  TICK_RATE, type Replay,
} from '../src/index.ts';

async function recordAutopilotLap(targetSpeed: number) {
  const sim = await RaceSim.create(SUNSET_RIDGE);
  const pilot = new Autopilot(sim.track, targetSpeed);
  while (sim.phase !== 'finished' && sim.tick < 120 * TICK_RATE) sim.step(pilot.input(sim.carState()));
  const result = { finishTicks: sim.finishTicks, inputs: [...sim.inputs], fingerprint: sim.fingerprint(), splits: [...sim.splits] };
  sim.free();
  return result;
}

test('input RLE round-trips', () => {
  const inputs = Array.from({ length: 5000 }, (_, i) => ((i * 7919) >> 6) % 32);
  assert.deepEqual([...decodeInputs(encodeInputs(inputs))], inputs);
  assert.deepEqual([...decodeInputs(encodeInputs([]))], []);
  const long = new Array(100000).fill(1);
  const encoded = encodeInputs(long);
  assert.ok(encoded.length < 16);
  assert.equal(decodeInputs(encoded).length, 100000);
});

test('recorded lap re-simulates bit-identically, twice', async () => {
  const lap = await recordAutopilotLap(60);
  assert.ok(lap.finishTicks !== null, 'autopilot should finish the track');

  const inputs = decodeInputs(encodeInputs(lap.inputs));
  const a = await simulateInputs(SUNSET_RIDGE, inputs);
  const b = await simulateInputs(SUNSET_RIDGE, inputs);

  assert.equal(a.finishTicks, lap.finishTicks);
  assert.equal(b.finishTicks, lap.finishTicks);
  assert.deepEqual(a.splits, lap.splits);
  assert.deepEqual(b.splits, lap.splits);
  assert.equal(a.fingerprint, lap.fingerprint);
  assert.equal(b.fingerprint, a.fingerprint);
});

test('replays with respawns stay deterministic', async () => {
  const lap = await recordAutopilotLap(38);
  const inputs = lap.inputs.map((v, i) => (i === 900 ? v | 16 : v));
  const a = await simulateInputs(SUNSET_RIDGE, inputs);
  const b = await simulateInputs(SUNSET_RIDGE, inputs);
  assert.equal(a.fingerprint, b.fingerprint);
  assert.equal(a.finishTicks, b.finishTicks);
});

test('verifyReplay accepts honest runs and rejects forged times', async () => {
  const lap = await recordAutopilotLap(60);
  const replay: Replay = {
    version: 1,
    trackId: SUNSET_RIDGE.id,
    trackHash: trackHash(SUNSET_RIDGE),
    tickRate: TICK_RATE,
    inputs: encodeInputs(lap.inputs),
    finishTicks: lap.finishTicks!,
  };
  const ok = await verifyReplay(SUNSET_RIDGE, replay);
  assert.equal(ok.ok, true);

  const forged = await verifyReplay(SUNSET_RIDGE, { ...replay, finishTicks: replay.finishTicks - 50 });
  assert.equal(forged.ok, false);

  const truncated = await verifyReplay(SUNSET_RIDGE, { ...replay, inputs: encodeInputs(lap.inputs.slice(0, 500)) });
  assert.equal(truncated.ok, false);

  const otherTrack = await verifyReplay(SUNSET_RIDGE, { ...replay, trackHash: '00000000' });
  assert.equal(otherTrack.ok, false);
});
