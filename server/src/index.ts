import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import { TRACKS, initPhysics, ticksToMs, verifyReplay, type Replay } from '@rash-race/shared';
import { LeaderboardStore } from './store.ts';

const PORT = Number(process.env.PORT ?? 8787);
const CORS_ORIGIN = process.env.CORS_ORIGIN ?? 'http://localhost:5173';
const DATA_FILE = process.env.DATA_FILE ?? fileURLToPath(new URL('../data/leaderboard.json', import.meta.url));
const MAX_BODY = 64 * 1024;
const NICKNAME = /^[A-Za-z0-9 _.-]{1,16}$/;

const store = new LeaderboardStore(DATA_FILE);

// Verification runs the full physics sim; serialize it so a burst of submissions can't pin every core.
let queue: Promise<unknown> = Promise.resolve();
const serial = <T>(fn: () => Promise<T>): Promise<T> => {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
};

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    'content-type': 'application/json',
    'access-control-allow-origin': CORS_ORIGIN,
    'access-control-allow-headers': 'content-type',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
  });
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) throw new Error('Body too large');
    chunks.push(chunk as Buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function isReplay(r: unknown): r is Replay {
  const x = r as Replay;
  return (
    !!x && x.version === 1 && typeof x.trackId === 'string' && typeof x.trackHash === 'string' &&
    typeof x.tickRate === 'number' && typeof x.inputs === 'string' && Number.isInteger(x.finishTicks)
  );
}

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (req.method === 'OPTIONS') return send(res, 204, {});

  if (req.method === 'GET' && url.pathname === '/api/health') return send(res, 200, { ok: true });

  const board = url.pathname.match(/^\/api\/leaderboard\/([\w-]+)$/);
  if (req.method === 'GET' && board) {
    return send(res, 200, { entries: store.top(board[1]!, 10) });
  }

  const replayRoute = url.pathname.match(/^\/api\/replay\/([\w-]+)\/(\d+)$/);
  if (req.method === 'GET' && replayRoute) {
    const replay = store.replayFor(replayRoute[1]!, Number(replayRoute[2]));
    return replay ? send(res, 200, { replay }) : send(res, 404, { error: 'not found' });
  }

  if (req.method === 'POST' && url.pathname === '/api/runs') {
    let body: { nickname?: unknown; replay?: unknown };
    try {
      body = (await readJson(req)) as typeof body;
    } catch (e) {
      return send(res, 400, { ok: false, error: (e as Error).message });
    }
    const nickname = typeof body.nickname === 'string' ? body.nickname.trim() : '';
    if (!NICKNAME.test(nickname)) return send(res, 400, { ok: false, error: 'invalid nickname' });
    if (!isReplay(body.replay)) return send(res, 400, { ok: false, error: 'invalid replay' });
    const replay = body.replay;
    const track = TRACKS[replay.trackId];
    if (!track) return send(res, 404, { ok: false, error: 'unknown track' });

    const result = await serial(() => verifyReplay(track, replay));
    if (!result.ok) return send(res, 422, { ok: false, error: result.reason });

    const timeMs = ticksToMs(result.finishTicks);
    const rank = await store.add(track.id, {
      nickname,
      timeMs,
      finishTicks: result.finishTicks,
      at: new Date().toISOString(),
      replay,
    });
    return send(res, 200, { ok: true, timeMs, rank });
  }

  send(res, 404, { error: 'not found' });
}

await initPhysics();
await store.load();
createServer((req, res) => {
  handle(req, res).catch((err: unknown) => {
    console.error(err);
    if (!res.headersSent) send(res, 500, { ok: false, error: 'internal error' });
  });
}).listen(PORT, () => console.log(`Leaderboard server listening on :${PORT}`));
