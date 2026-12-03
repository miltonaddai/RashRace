// Headless lap with the autopilot: `npm run drive -w shared -- 50` (arg = target speed in m/s).
import { RaceSim, SUNSET_RIDGE, Autopilot, ticksToMs } from '../src/index.ts';
const speed = Number(process.argv[2] ?? 40);
const sim = await RaceSim.create(SUNSET_RIDGE);
const ap = new Autopilot(sim.track, speed);
let last = -1;
const t0 = performance.now();
while (sim.phase !== 'finished' && sim.tick < 300 + 100*120) {
  const st = sim.carState();
  const ev = sim.step(ap.input(st));
  for (const e of ev) console.log(e.type, e.index ?? '', (ticksToMs(e.ticks)/1000).toFixed(2), 'pos', [st.pos.x,st.pos.y,st.pos.z].map(n=>n.toFixed(1)).join(','));
  if (sim.tick % 200 === 0) { const s = sim.carState(); console.log('t', sim.tick, 'pos', [s.pos.x,s.pos.y,s.pos.z].map(n=>n.toFixed(1)).join(','), 'spd', s.speed.toFixed(1), 'contacts', s.wheels.filter(w=>w.contact).length); }
}
console.log('phase', sim.phase, 'finish', sim.finishTicks, 'wall ms', (performance.now()-t0).toFixed(0));
