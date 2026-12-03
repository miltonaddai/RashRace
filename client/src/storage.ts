import type { Replay } from '@rash-race/shared/replay/encoding.ts';

export interface BestRun {
  timeMs: number;
  splitsMs: number[];
  replay: Replay;
}

const PREFIX = 'rash-race';

export function loadBest(trackId: string, trackHash: string): BestRun | null {
  try {
    const raw = localStorage.getItem(`${PREFIX}:best:${trackId}`);
    if (!raw) return null;
    const best = JSON.parse(raw) as BestRun;
    // A replay from an older version of the track would desync, so discard it.
    return best.replay?.trackHash === trackHash ? best : null;
  } catch {
    return null;
  }
}

export function saveBest(trackId: string, run: BestRun): void {
  localStorage.setItem(`${PREFIX}:best:${trackId}`, JSON.stringify(run));
}

export function clearBest(trackId: string): void {
  localStorage.removeItem(`${PREFIX}:best:${trackId}`);
}

export function loadSetting(key: string, fallback: string): string {
  return localStorage.getItem(`${PREFIX}:${key}`) ?? fallback;
}

export function saveSetting(key: string, value: string): void {
  localStorage.setItem(`${PREFIX}:${key}`, value);
}
