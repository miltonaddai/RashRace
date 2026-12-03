import { TICK_RATE } from '../sim/constants.ts';

export interface Replay {
  version: 1;
  trackId: string;
  /** Hash of the track definition the replay was recorded on. */
  trackHash: string;
  tickRate: number;
  /** Run-length encoded input bytes, base64. */
  inputs: string;
  /** Claimed finish in race ticks. Verifiers must re-simulate rather than trust this. */
  finishTicks: number;
}

/** RLE as (value byte, varint run length) pairs. A typical lap packs to well under 1 KB. */
export function encodeInputs(inputs: ArrayLike<number>): string {
  const out: number[] = [];
  let i = 0;
  while (i < inputs.length) {
    const value = inputs[i]! & 0xff;
    let run = 1;
    while (i + run < inputs.length && (inputs[i + run]! & 0xff) === value) run++;
    out.push(value);
    let n = run;
    while (n >= 0x80) {
      out.push((n & 0x7f) | 0x80);
      n >>>= 7;
    }
    out.push(n);
    i += run;
  }
  return toBase64(Uint8Array.from(out));
}

export function decodeInputs(encoded: string, maxTicks = 60 * 60 * TICK_RATE): Uint8Array {
  const bytes = fromBase64(encoded);
  const out: number[] = [];
  let i = 0;
  while (i < bytes.length) {
    const value = bytes[i++]!;
    let run = 0;
    let shift = 0;
    for (;;) {
      if (i >= bytes.length) throw new Error('Truncated replay');
      const b = bytes[i++]!;
      run |= (b & 0x7f) << shift;
      if (!(b & 0x80)) break;
      shift += 7;
      if (shift > 28) throw new Error('Bad run length');
    }
    if (out.length + run > maxTicks) throw new Error('Replay too long');
    for (let k = 0; k < run; k++) out.push(value);
  }
  return Uint8Array.from(out);
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function fromBase64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
