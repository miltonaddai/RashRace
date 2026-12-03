import type { TrackDef } from './types.ts';

export const SUNSET_RIDGE: TrackDef = {
  id: 'sunset-ridge',
  name: 'Sunset Ridge',
  roadWidth: 12,
  wallHeight: 1.2,
  pieces: [
    { type: 'straight', length: 15 },
    { type: 'straight', length: 20, gate: 'start' },
    { type: 'straight', length: 60 },
    { type: 'curve', radius: 32, angle: 90, dir: 'right', bank: 8 },
    { type: 'straight', length: 30, gate: 'checkpoint' },
    { type: 'ramp', length: 50, height: 8 },
    { type: 'straight', length: 30 },
    { type: 'kicker', length: 8, pitch: 12 },
    { type: 'gap', length: 16, drop: 2 },
    { type: 'straight', length: 40 },
    { type: 'ramp', length: 50, height: -7 },
    { type: 'straight', length: 20, gate: 'checkpoint' },
    { type: 'curve', radius: 42, angle: 180, dir: 'right', bank: 22 },
    { type: 'straight', length: 80 },
    { type: 'loop', radius: 15, offset: 16 },
    { type: 'straight', length: 30, gate: 'checkpoint' },
    { type: 'curve', radius: 28, angle: 90, dir: 'left', bank: 10 },
    { type: 'straight', length: 50 },
    { type: 'straight', length: 100, gate: 'finish' },
  ],
};

export const TRACKS: Record<string, TrackDef> = {
  [SUNSET_RIDGE.id]: SUNSET_RIDGE,
};
