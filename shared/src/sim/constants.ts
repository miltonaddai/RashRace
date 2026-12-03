export const TICK_RATE = 100;
export const DT = 1 / TICK_RATE;
export const COUNTDOWN_TICKS = 3 * TICK_RATE;
export const GRAVITY = -14;

export const Input = {
  Throttle: 1 << 0,
  Brake: 1 << 1,
  Left: 1 << 2,
  Right: 1 << 3,
  Respawn: 1 << 4,
} as const;

export const ticksToMs = (ticks: number) => Math.round((ticks * 1000) / TICK_RATE);
