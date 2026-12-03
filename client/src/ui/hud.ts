import { formatDelta, formatTime } from './format.ts';
import type { LeaderboardEntry } from '../net/leaderboard.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export class Hud {
  private time = $('hud-time');
  private speed = $('hud-speed');
  private checkpoints = $('hud-cp');
  private best = $('hud-best');
  private ghost = $('hud-ghost');
  private splits = $('hud-splits');
  private countdown = $('hud-countdown');
  private delta = $('hud-delta');
  private finish = $('finish-panel');
  private loading = $('loading');
  private deltaTimer = 0;
  private lastCountdown = '';

  setLoading(text: string | null): void {
    this.loading.textContent = text ?? '';
    this.loading.hidden = text === null;
  }

  setTime(ms: number): void {
    this.time.textContent = formatTime(ms);
  }

  setSpeed(metersPerSecond: number): void {
    this.speed.textContent = String(Math.round(Math.abs(metersPerSecond) * 3.6));
  }

  setCheckpoints(done: number, total: number): void {
    this.checkpoints.textContent = `CP ${done}/${total}`;
  }

  setBest(ms: number | null): void {
    this.best.textContent = ms === null ? 'Best --:--.---' : `Best ${formatTime(ms)}`;
  }

  setGhost(state: 'on' | 'off' | 'none'): void {
    this.ghost.textContent = state === 'none' ? 'Ghost: set a time first' : `Ghost: ${state} (G)`;
  }

  setCountdown(text: string): void {
    if (text === this.lastCountdown) return;
    this.lastCountdown = text;
    this.countdown.textContent = text;
    this.countdown.classList.remove('pop');
    void this.countdown.offsetWidth;
    if (text) this.countdown.classList.add('pop');
  }

  resetSplits(): void {
    this.splits.replaceChildren();
    this.delta.className = '';
    this.delta.textContent = '';
  }

  addSplit(index: number, ms: number, bestMs: number | undefined): void {
    const li = document.createElement('li');
    const d = bestMs === undefined ? '' : ` <span class="${ms <= bestMs ? 'faster' : 'slower'}">${formatDelta(ms - bestMs)}</span>`;
    li.innerHTML = `CP${index + 1} ${formatTime(ms)}${d}`;
    this.splits.append(li);
    this.flashDelta(ms, bestMs);
  }

  flashDelta(ms: number, bestMs: number | undefined): void {
    clearTimeout(this.deltaTimer);
    if (bestMs === undefined) {
      this.delta.textContent = formatTime(ms);
      this.delta.className = 'show';
    } else {
      this.delta.textContent = formatDelta(ms - bestMs);
      this.delta.className = `show ${ms <= bestMs ? 'faster' : 'slower'}`;
    }
    this.deltaTimer = window.setTimeout(() => (this.delta.className = ''), 1800);
  }

  showFinish(opts: { timeMs: number; previousBest: number | null; isBest: boolean; status?: string }): void {
    const { timeMs, previousBest, isBest } = opts;
    $('finish-time').textContent = formatTime(timeMs);
    $('finish-note').textContent = isBest
      ? previousBest === null
        ? 'First time set!'
        : `New best! ${formatDelta(timeMs - previousBest)}`
      : `Best ${formatTime(previousBest!)} (${formatDelta(timeMs - previousBest!)})`;
    $('finish-note').className = isBest ? 'faster' : 'slower';
    this.setSubmitStatus(opts.status ?? '');
    this.finish.hidden = false;
  }

  setSubmitStatus(text: string): void {
    $('finish-submit').textContent = text;
  }

  setLeaderboard(entries: LeaderboardEntry[] | null): void {
    const list = $('finish-board');
    list.replaceChildren();
    list.hidden = !entries || entries.length === 0;
    for (const [i, e] of (entries ?? []).entries()) {
      const li = document.createElement('li');
      li.textContent = `${i + 1}. ${e.nickname} — ${formatTime(e.timeMs)}`;
      list.append(li);
    }
  }

  hideFinish(): void {
    this.finish.hidden = true;
  }
}
