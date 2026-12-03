import './style.css';
import { buildTrack, trackHash } from '@rash-race/shared/track/builder.ts';
import { SUNSET_RIDGE } from '@rash-race/shared/track/tracks.ts';
import { COUNTDOWN_TICKS, TICK_RATE, ticksToMs } from '@rash-race/shared/sim/constants.ts';
import type { Replay } from '@rash-race/shared/replay/encoding.ts';
import { createRenderer, createWorld, followSun } from './render/scene.ts';
import { createTrackMesh } from './render/trackMesh.ts';
import { createCarModel, poseCar } from './render/carModel.ts';
import { ChaseCamera } from './render/chaseCamera.ts';
import { Keyboard } from './input/keyboard.ts';
import { Hud } from './ui/hud.ts';
import { loadBest, loadSetting, saveBest, saveSetting, type BestRun } from './storage.ts';
import { fetchLeaderboard, leaderboardEnabled, submitRun } from './net/leaderboard.ts';
import type { FromWorker, ToWorker } from './worker/protocol.ts';

type Snapshot = Extract<FromWorker, { type: 'snapshot' }>;

const TRACK = SUNSET_RIDGE;
const params = new URLSearchParams(location.search);
/** `?autopilot` or `?autopilot=55` lets the built-in driver race (demo and smoke testing). */
const autopilot = params.has('autopilot') ? Number(params.get('autopilot')) || 55 : null;
const built = buildTrack(TRACK);
const hash = trackHash(TRACK);

const canvas = document.getElementById('game') as HTMLCanvasElement;
const renderer = createRenderer(canvas);
const world = createWorld(built);
world.scene.add(createTrackMesh(built));

const car = createCarModel({ body: '#ff7a1a', accent: '#1f2a44' });
const ghostCar = createCarModel({ body: '#9fd8ff', accent: '#e8f6ff', ghost: true });
world.scene.add(car.root, ghostCar.root);
ghostCar.root.visible = false;

const chase = new ChaseCamera(window.innerWidth / window.innerHeight);
const hud = new Hud();

let best: BestRun | null = loadBest(TRACK.id, hash);
let ghostEnabled = loadSetting('ghost', 'on') === 'on';
let prev: Snapshot | null = null;
let curr: Snapshot | null = null;
let currArrival = 0;
let ready = false;
let lastReplay: Replay | null = null;

const worker = new Worker(new URL('./worker/sim.worker.ts', import.meta.url), { type: 'module' });
const send = (msg: ToWorker) => worker.postMessage(msg);

const keyboard = new Keyboard(
  (bits) => send({ type: 'input', bits }),
  (code) => {
    if (code === 'KeyR') restart();
    else if (code === 'KeyG') {
      ghostEnabled = !ghostEnabled;
      saveSetting('ghost', ghostEnabled ? 'on' : 'off');
      updateGhostLabel();
    } else if (code === 'KeyH') document.getElementById('help')!.classList.toggle('hidden');
  },
);

function updateGhostLabel(): void {
  hud.setGhost(best ? (ghostEnabled ? 'on' : 'off') : 'none');
}

function restart(): void {
  if (!ready) return;
  prev = curr = null;
  hud.hideFinish();
  hud.resetSplits();
  hud.setCheckpoints(0, built.checkpointCount);
  hud.setTime(0);
  chase.snap();
  send({ type: 'start', trackId: TRACK.id, ghost: ghostEnabled && best ? best.replay : null, autopilot });
  send({ type: 'input', bits: keyboard.bits });
}

async function onFinished(replay: Replay, splits: number[]): Promise<void> {
  lastReplay = replay;
  const timeMs = ticksToMs(replay.finishTicks);
  const previousBest = best?.timeMs ?? null;
  const isBest = previousBest === null || timeMs < previousBest;
  if (isBest) {
    best = { timeMs, splitsMs: splits.map(ticksToMs), replay };
    saveBest(TRACK.id, best);
    updateGhostLabel();
  }
  hud.setBest(best?.timeMs ?? null);
  hud.showFinish({
    timeMs,
    previousBest,
    isBest,
    status: leaderboardEnabled ? (isBest ? 'Submitting for verification…' : '') : '',
  });
  if (!leaderboardEnabled) return;
  if (isBest) {
    const result = await submitRun(nickname(), replay);
    if (lastReplay === replay) hud.setSubmitStatus(result.message);
  }
  const entries = await fetchLeaderboard(TRACK.id);
  if (lastReplay === replay) hud.setLeaderboard(entries);
}

function nickname(): string {
  const input = document.getElementById('nickname') as HTMLInputElement;
  const value = input.value.trim().slice(0, 16) || 'Driver';
  saveSetting('nickname', value);
  return value;
}

worker.onmessage = (e: MessageEvent<FromWorker>) => {
  const msg = e.data;
  switch (msg.type) {
    case 'ready':
      ready = true;
      hud.setLoading(null);
      restart();
      break;
    case 'snapshot':
      prev = curr ?? msg;
      curr = msg;
      currArrival = performance.now();
      break;
    case 'events':
      for (const ev of msg.events) {
        if (ev.type === 'checkpoint' && ev.index !== undefined) {
          hud.addSplit(ev.index, ticksToMs(ev.ticks), best?.splitsMs[ev.index]);
        }
      }
      break;
    case 'finished':
      void onFinished(msg.replay, msg.splits);
      break;
    case 'error':
      hud.setLoading(`Error: ${msg.message}`);
      break;
  }
};

const nicknameInput = document.getElementById('nickname') as HTMLInputElement;
nicknameInput.value = loadSetting('nickname', 'Driver');
document.getElementById('nickname-row')!.hidden = !leaderboardEnabled;

hud.setLoading('Loading physics…');
hud.setBest(best?.timeMs ?? null);
hud.setCheckpoints(0, built.checkpointCount);
updateGhostLabel();

function resize(): void {
  renderer.setSize(window.innerWidth, window.innerHeight);
  chase.camera.aspect = window.innerWidth / window.innerHeight;
  chase.camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

let lastFrame = performance.now();
function frame(now: number): void {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;

  if (prev && curr) {
    const span = Math.max(1, curr.tick - prev.tick) * (1000 / TICK_RATE);
    const alpha = Math.min(1, (now - currArrival) / span);
    poseCar(car, prev.car, curr.car, alpha);
    const ghostVisible = !!(prev.ghost && curr.ghost);
    ghostCar.root.visible = ghostVisible;
    if (ghostVisible) poseCar(ghostCar, prev.ghost!, curr.ghost!, alpha);

    const raceTicks = curr.phase === 'countdown' ? 0 : prev.raceTicks + (curr.raceTicks - prev.raceTicks) * alpha;
    hud.setTime(ticksToMs(raceTicks));
    hud.setSpeed(curr.car.speed);
    hud.setCheckpoints(curr.nextCheckpoint, built.checkpointCount);
    if (curr.phase === 'countdown') {
      hud.setCountdown(String(Math.ceil((COUNTDOWN_TICKS - curr.tick) / TICK_RATE)));
    } else {
      hud.setCountdown(curr.raceTicks < TICK_RATE * 0.8 && curr.phase === 'racing' ? 'GO!' : '');
    }
    chase.update(car.root, curr.car.speed, dt);
    followSun(world, car.root.position);
  } else {
    car.root.position.set(built.spawn.pos.x, built.spawn.pos.y, built.spawn.pos.z);
    car.root.quaternion.set(built.spawn.rot.x, built.spawn.rot.y, built.spawn.rot.z, built.spawn.rot.w);
    chase.update(car.root, 0, dt);
    followSun(world, car.root.position);
  }
  renderer.render(world.scene, chase.camera);
}
requestAnimationFrame(frame);

