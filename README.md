# RashRace

A low-poly browser time-trial racer: short stunt tracks with jumps, banked turns and a loop, a race clock with checkpoint splits, and ghost replays of your best run.

The whole simulation is **deterministic**. A run is stored as nothing but one input byte per physics tick, and replaying those inputs reproduces the exact same lap. That property powers the ghost car, lets a server verify leaderboard times by re-simulating them, and is the foundation for multiplayer later.

## Quick start

Requires Node.js 22+.

```bash
npm install
npm run dev            # game at http://localhost:5173
```

Optional online leaderboard (verifies every submitted run by re-simulating it):

```bash
cp .env.example .env   # sets VITE_LEADERBOARD_URL, PORT, CORS_ORIGIN
npm run dev:server     # http://localhost:8787
npm run dev            # restart the client so it picks up .env
```

Other scripts:

| Command | What it does |
| --- | --- |
| `npm run build` | Typecheck + production build of the client into `client/dist` |
| `npm run preview` | Serve the production build |
| `npm run typecheck` | Typecheck `shared`, `client` and `server` |
| `npm test` | All tests (track build, replay encoding, determinism, verification) |
| `npm run test:determinism` | Only the determinism / replay verification tests |
| `npm run start:server` | Run the leaderboard server without file watching |
| `npm run drive -w shared -- 50` | Headless lap with the built-in autopilot at a 50 m/s target, prints splits |

Add `?autopilot` (or `?autopilot=45`) to the game URL to let the built-in driver race; handy for demos and smoke tests.

## Controls

| Key | Action |
| --- | --- |
| W / ↑ | Accelerate |
| S / ↓ | Brake, then reverse |
| A D / ← → | Steer |
| Enter or Backspace | Respawn at last checkpoint |
| R | Restart run |
| G | Toggle ghost |
| H | Hide/show help |

Your best time, splits and its replay are saved in `localStorage`. The ghost is the best run, re-simulated live from its inputs.

## Project layout

```
shared/            Simulation code used by the browser worker AND the server
  src/math/        Small vector/quaternion helpers
  src/track/       Track data model, piece definitions, track builder, track list
  src/sim/         Physics init, car controller, race rules, autopilot, replay verification
  src/replay/      Compact input encoding (RLE + varint + base64)
  test/            node:test suites (determinism, verification, track build)
  scripts/         Headless dev tools
client/            Vite + TypeScript + Three.js front end
  src/worker/      Simulation Web Worker and its message protocol
  src/render/      Scene, lighting, track mesh, car model, chase camera
  src/ui/          HUD
  src/input/       Keyboard → input bitmask
  src/net/         Optional leaderboard client
server/            Plain Node http leaderboard with headless replay verification
```

## Architecture

**Fixed timestep, decoupled render.** The sim runs at 100 Hz in a Web Worker (`client/src/worker/sim.worker.ts`). The main thread only renders: it keeps the last two snapshots and interpolates position and rotation between them every animation frame, so motion is smooth at any refresh rate while physics stays fixed-step.

**Physics.** Rapier 3D (deterministic WASM build, `@dimforge/rapier3d-deterministic-compat`). The car is Rapier's raycast vehicle controller plus a few arcade tweaks in `shared/src/sim/car.ts`: speed-sensitive steering, an engine curve, and a downforce that presses the car into the track so loops and banked turns hold. All tunables live in `shared/src/sim/carConfig.ts`.

**Tracks are data.** A track (`shared/src/track/tracks.ts`) is a list of pieces: `straight`, `curve` (optional banking), `ramp`, `kicker`, `gap`, `loop`. Each piece can carry a `start`, `checkpoint` or `finish` gate. `buildTrack()` chains the pieces into oriented centerline samples, and from those the same code generates the physics trimesh (shared) and the render mesh (client). A track editor only has to produce this JSON-friendly structure. Generated vertices are snapped to a 1/1024 grid so the collision mesh is identical everywhere.

**Race rules** (`shared/src/sim/race.ts`): 3 s countdown, then inputs are recorded per tick. Checkpoints must be hit in order; the finish only counts after all of them. Falling below the track respawns you at the last checkpoint; the respawn key does the same. Respawns are driven by the input stream, so they replay identically too.

**Replays.** One byte per tick (throttle, brake, left, right, respawn bits), run-length encoded and base64'd. A typical lap is under 1 KB. Replays carry a hash of the track definition so a replay never runs against an edited track.

**Verification.** `verifyReplay()` re-simulates a replay in a fresh physics world and checks the claimed finish tick. The server uses it before accepting any leaderboard entry; the tests prove that the same inputs produce bit-identical final state across runs.

## Next steps for multiplayer

1. **Server-authoritative rooms.** Run `RaceSim` per player on the server (it already runs headless in Node). Clients send input bytes tagged with tick numbers over WebSockets; the server steps at the same 100 Hz and broadcasts compact snapshots.
2. **Client prediction + reconciliation.** Keep predicting locally in the worker. When an authoritative snapshot arrives, rewind to that tick and re-apply the unacknowledged inputs; determinism keeps corrections tiny.
3. **Other racers as ghosts first.** Time trials don't need car-to-car collisions, so the simplest version renders other players as interpolated ghosts (like the current ghost car), with no extra physics.
4. **Collisions later.** For contact racing, put all cars in one world on the server and accept that clients see others slightly in the past (entity interpolation).
5. **Shared start clock.** Use a server-sent start tick so every client's countdown ends on the same tick.
6. **Persistence.** Swap the JSON file store for a database, add accounts and rate limiting, and serve top replays as downloadable ghosts (`GET /api/replay/:trackId/:rank` is already there).

## Known limitations

- Determinism is guaranteed for the same build. Changing physics tunables or track pieces invalidates old replays (the track hash catches track edits; bump the replay version when you change the car).
- Keyboard only for now; gamepad and analog steering need a wider input encoding (e.g. one steering byte per tick).
- One track. Add more to `TRACKS` in `shared/src/track/tracks.ts`.
