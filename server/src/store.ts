import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { Replay } from '@rash-race/shared';

export interface Entry {
  nickname: string;
  timeMs: number;
  finishTicks: number;
  at: string;
  replay: Replay;
}

type Data = Record<string, Entry[]>;

const MAX_ENTRIES = 100;

/** Tiny JSON-file store. Swap for a real database once there are concurrent writers. */
export class LeaderboardStore {
  private data: Data = {};
  private writing = Promise.resolve();

  constructor(private file: string) {}

  async load(): Promise<void> {
    try {
      this.data = JSON.parse(await readFile(this.file, 'utf8')) as Data;
    } catch {
      this.data = {};
    }
  }

  top(trackId: string, limit = 10): Omit<Entry, 'replay' | 'finishTicks'>[] {
    return (this.data[trackId] ?? []).slice(0, limit).map(({ nickname, timeMs, at }) => ({ nickname, timeMs, at }));
  }

  replayFor(trackId: string, rank: number): Replay | undefined {
    return this.data[trackId]?.[rank - 1]?.replay;
  }

  /** Keeps each nickname's best run only. Returns the 1-based rank. */
  async add(trackId: string, entry: Entry): Promise<number> {
    const list = (this.data[trackId] ??= []);
    const existing = list.findIndex((e) => e.nickname.toLowerCase() === entry.nickname.toLowerCase());
    if (existing >= 0) {
      if (list[existing]!.finishTicks <= entry.finishTicks) return existing + 1;
      list.splice(existing, 1);
    }
    list.push(entry);
    list.sort((a, b) => a.finishTicks - b.finishTicks || a.at.localeCompare(b.at));
    list.length = Math.min(list.length, MAX_ENTRIES);
    await this.save();
    return list.indexOf(entry) + 1 || list.length;
  }

  private save(): Promise<void> {
    this.writing = this.writing.then(async () => {
      await mkdir(dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      await writeFile(tmp, JSON.stringify(this.data));
      await rename(tmp, this.file);
    });
    return this.writing;
  }
}
