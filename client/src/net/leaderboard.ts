import type { Replay } from '@rash-race/shared/replay/encoding.ts';

export interface LeaderboardEntry {
  nickname: string;
  timeMs: number;
  at: string;
}

const BASE = (import.meta.env.VITE_LEADERBOARD_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export const leaderboardEnabled = BASE.length > 0;

export async function submitRun(nickname: string, replay: Replay): Promise<{ ok: boolean; message: string }> {
  if (!leaderboardEnabled) return { ok: false, message: 'Leaderboard disabled' };
  try {
    const res = await fetch(`${BASE}/api/runs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nickname, replay }),
    });
    const body = (await res.json()) as { ok?: boolean; error?: string; rank?: number };
    if (!res.ok || !body.ok) return { ok: false, message: body.error ?? `HTTP ${res.status}` };
    return { ok: true, message: body.rank ? `Verified, rank #${body.rank}` : 'Verified' };
  } catch {
    return { ok: false, message: 'Leaderboard unreachable' };
  }
}

export async function fetchLeaderboard(trackId: string): Promise<LeaderboardEntry[]> {
  if (!leaderboardEnabled) return [];
  try {
    const res = await fetch(`${BASE}/api/leaderboard/${encodeURIComponent(trackId)}`);
    if (!res.ok) return [];
    return ((await res.json()) as { entries: LeaderboardEntry[] }).entries;
  } catch {
    return [];
  }
}
