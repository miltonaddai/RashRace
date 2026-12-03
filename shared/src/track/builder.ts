import {
  type Vec3, v3, add, scale, cross, dot, normalize, length, sub, quantizeVec, quatFromBasis, type Quat,
} from '../math/vec3.ts';
import type { GateKind, PieceDef, TrackDef } from './types.ts';

/** Oriented point on the track centerline. right = forward x up. */
export interface Frame {
  pos: Vec3;
  right: Vec3;
  up: Vec3;
  forward: Vec3;
}

export interface Sample extends Frame {
  /** Distance along the centerline from the start of the track. */
  dist: number;
  piece: number;
}

export interface Gate extends Frame {
  kind: GateKind;
  /** Order among checkpoints (only meaningful for kind === 'checkpoint'). */
  order: number;
  halfWidth: number;
  height: number;
}

export interface BuiltTrack {
  def: TrackDef;
  /** Continuous road sections; a gap splits the road into separate strips. */
  strips: Sample[][];
  /** Every sample in order, across strips. Useful for AI, minimaps and progress. */
  centerline: Sample[];
  gates: Gate[];
  checkpointCount: number;
  spawn: { pos: Vec3; rot: Quat };
  killY: number;
  bounds: { min: Vec3; max: Vec3 };
}

interface Local {
  /** Components along the piece's starting right, up and forward axes. */
  p: Vec3;
  f: Vec3;
  u: Vec3;
}

const DEG = Math.PI / 180;
const smooth = (t: number) => t * t * (3 - 2 * t);
const smoothD = (t: number) => 6 * t - 6 * t * t;

/** Local-space parametric curve for a piece, t in [0, 1]. Gaps return null. */
function pieceCurve(piece: PieceDef): ((t: number) => Local) | null {
  switch (piece.type) {
    case 'straight':
      return (t) => ({ p: v3(0, 0, piece.length * t), f: v3(0, 0, 1), u: v3(0, 1, 0) });
    case 'curve': {
      const d = piece.dir === 'right' ? 1 : -1;
      const total = piece.angle * DEG;
      const bank = (piece.bank ?? 0) * DEG;
      const r = piece.radius;
      return (t) => {
        const th = total * t;
        const f = v3(d * Math.sin(th), 0, Math.cos(th));
        const right = cross(v3(0, 1, 0), f);
        const phi = bank * Math.sin(Math.PI * t);
        const u = add(scale(v3(0, 1, 0), Math.cos(phi)), scale(right, d * Math.sin(phi)));
        return { p: v3(d * r * (1 - Math.cos(th)), 0, r * Math.sin(th)), f, u };
      };
    }
    case 'ramp': {
      const { length: l, height: h } = piece;
      return (t) => {
        const s = smoothD(t);
        return { p: v3(0, h * smooth(t), l * t), f: normalize(v3(0, h * s, l)), u: normalize(v3(0, l, -h * s)) };
      };
    }
    case 'kicker': {
      const a = piece.pitch * DEG;
      const r = piece.length / a;
      return (t) => {
        const phi = a * t;
        return {
          p: v3(0, r * (1 - Math.cos(phi)), r * Math.sin(phi)),
          f: v3(0, Math.sin(phi), Math.cos(phi)),
          u: v3(0, Math.cos(phi), -Math.sin(phi)),
        };
      };
    }
    case 'loop': {
      const { radius: r, offset: w } = piece;
      return (t) => {
        const th = 2 * Math.PI * t;
        const f = normalize(v3(w * smoothD(t), 2 * Math.PI * r * Math.sin(th), 2 * Math.PI * r * Math.cos(th)));
        const u0 = v3(0, Math.cos(th), -Math.sin(th));
        const u = normalize(sub(u0, scale(f, dot(u0, f))));
        return { p: v3(w * smooth(t), r * (1 - Math.cos(th)), r * Math.sin(th)), f, u };
      };
    }
    case 'gap':
      return null;
  }
}

function segmentCount(piece: PieceDef, curve: (t: number) => Local): number {
  let arc = 0;
  let prev = curve(0).p;
  for (let i = 1; i <= 64; i++) {
    const p = curve(i / 64).p;
    arc += length(sub(p, prev));
    prev = p;
  }
  const step = piece.type === 'straight' ? 4 : 1.5;
  return Math.max(1, Math.ceil(arc / step));
}

function toWorld(base: Frame, l: Local): Frame {
  const w = (c: Vec3) => add(add(scale(base.right, c.x), scale(base.up, c.y)), scale(base.forward, c.z));
  const forward = normalize(w(l.f));
  const up = normalize(w(l.u));
  return { pos: quantizeVec(add(base.pos, w(l.p))), forward, up, right: normalize(cross(forward, up)) };
}

export function buildTrack(def: TrackDef): BuiltTrack {
  let frame: Frame = { pos: v3(0, 0, 0), right: v3(-1, 0, 0), up: v3(0, 1, 0), forward: v3(0, 0, 1) };
  const strips: Sample[][] = [];
  const gates: Gate[] = [];
  let strip: Sample[] = [];
  let dist = 0;
  let checkpointOrder = 0;

  def.pieces.forEach((piece, index) => {
    if (piece.gate) {
      gates.push({
        ...frame,
        kind: piece.gate,
        order: piece.gate === 'checkpoint' ? checkpointOrder++ : -1,
        halfWidth: def.roadWidth / 2 + 1.5,
        height: 9,
      });
    }

    const curve = pieceCurve(piece);
    if (!curve) {
      if (strip.length) strips.push(strip);
      strip = [];
      const flat = normalize(v3(frame.forward.x, 0, frame.forward.z));
      const pos = quantizeVec(add(add(frame.pos, scale(flat, piece.type === 'gap' ? piece.length : 0)),
        v3(0, piece.type === 'gap' ? -piece.drop : 0, 0)));
      dist += length(sub(pos, frame.pos));
      frame = { pos, forward: flat, up: v3(0, 1, 0), right: cross(flat, v3(0, 1, 0)) };
      return;
    }

    const n = segmentCount(piece, curve);
    for (let i = strip.length ? 1 : 0; i <= n; i++) {
      const f = toWorld(frame, curve(i / n));
      const last = strip[strip.length - 1];
      if (last) dist += length(sub(f.pos, last.pos));
      strip.push({ ...f, dist, piece: index });
    }
    frame = toWorld(frame, curve(1));
  });
  if (strip.length) strips.push(strip);

  const centerline = strips.flat();
  const min = v3(Infinity, Infinity, Infinity);
  const max = v3(-Infinity, -Infinity, -Infinity);
  for (const s of centerline) {
    min.x = Math.min(min.x, s.pos.x); min.y = Math.min(min.y, s.pos.y); min.z = Math.min(min.z, s.pos.z);
    max.x = Math.max(max.x, s.pos.x); max.y = Math.max(max.y, s.pos.y); max.z = Math.max(max.z, s.pos.z);
  }

  const start = gates.find((g) => g.kind === 'start') ?? { ...centerline[0]! };
  return {
    def,
    strips,
    centerline,
    gates,
    checkpointCount: checkpointOrder,
    spawn: spawnAt(start),
    killY: min.y - 25,
    bounds: { min, max },
  };
}

/** Car spawn pose a little past a gate, lifted so the wheels settle onto the road. */
export function spawnAt(frame: Frame): { pos: Vec3; rot: Quat } {
  return {
    pos: add(add(frame.pos, scale(frame.forward, 3)), scale(frame.up, 1.0)),
    rot: quatFromBasis(frame.right, frame.up, frame.forward),
  };
}

/** Collision mesh: road surface plus inner wall faces, one mesh per strip. */
export function buildColliderMeshes(track: BuiltTrack): { vertices: Float32Array; indices: Uint32Array }[] {
  const { roadWidth: w, wallHeight: h } = track.def;
  return track.strips.map((samples) => {
    const verts: number[] = [];
    const idx: number[] = [];
    const push = (p: Vec3) => verts.push(p.x, p.y, p.z);
    for (const s of samples) {
      const l = add(s.pos, scale(s.right, -w / 2));
      const r = add(s.pos, scale(s.right, w / 2));
      push(l);
      push(r);
      push(add(l, scale(s.up, h)));
      push(add(r, scale(s.up, h)));
    }
    for (let i = 0; i < samples.length - 1; i++) {
      const a = i * 4, b = (i + 1) * 4;
      const [L, R, LT, RT] = [a, a + 1, a + 2, a + 3];
      const [Lj, Rj, LTj, RTj] = [b, b + 1, b + 2, b + 3];
      idx.push(L, R, Lj, R, Rj, Lj);
      idx.push(L, Lj, LT, LT, Lj, LTj);
      idx.push(R, RT, Rj, RT, RTj, Rj);
    }
    return { vertices: new Float32Array(verts), indices: new Uint32Array(idx) };
  });
}

/** Stable 32-bit FNV-1a hash of the track definition, used to tie replays to a track version. */
export function trackHash(def: TrackDef): string {
  const s = JSON.stringify(def);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}
