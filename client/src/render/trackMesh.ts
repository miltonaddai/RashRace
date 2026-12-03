import * as THREE from 'three';
import type { BuiltTrack, Frame, Gate, Sample } from '@rash-race/shared/track/builder.ts';

const COLORS = {
  asphaltA: new THREE.Color('#474d5a'),
  asphaltB: new THREE.Color('#424855'),
  curbRed: new THREE.Color('#e2463f'),
  curbWhite: new THREE.Color('#f4f1ea'),
  wall: new THREE.Color('#efe6d2'),
  wallTop: new THREE.Color('#d9ccb0'),
  under: new THREE.Color('#7b8494'),
  pillar: new THREE.Color('#9aa3b2'),
};

type ProfileEdge = { a: [number, number]; b: [number, number]; color: (seg: number) => THREE.Color };

/** Cross-section of the road, in (right, up) offsets from the centerline. */
function roadProfile(w: number, h: number): ProfileEdge[] {
  const half = w / 2;
  const curb = 0.9;
  const t = 0.5;
  const depth = 0.8;
  const asphalt = (s: number) => (s % 2 ? COLORS.asphaltA : COLORS.asphaltB);
  const curbs = (s: number) => (s % 2 ? COLORS.curbRed : COLORS.curbWhite);
  return [
    { a: [-half + curb, 0], b: [half - curb, 0], color: asphalt },
    { a: [-half, 0.02], b: [-half + curb, 0.02], color: curbs },
    { a: [half - curb, 0.02], b: [half, 0.02], color: curbs },
    { a: [-half, 0], b: [-half, h], color: () => COLORS.wall },
    { a: [-half, h], b: [-half - t, h], color: () => COLORS.wallTop },
    { a: [-half - t, h], b: [-half - t, -depth], color: () => COLORS.under },
    { a: [half, 0], b: [half, h], color: () => COLORS.wall },
    { a: [half, h], b: [half + t, h], color: () => COLORS.wallTop },
    { a: [half + t, h], b: [half + t, -depth], color: () => COLORS.under },
    { a: [-half - t, -depth], b: [half + t, -depth], color: () => COLORS.under },
  ];
}

function offset(s: Frame, x: number, y: number): THREE.Vector3 {
  return new THREE.Vector3(
    s.pos.x + s.right.x * x + s.up.x * y,
    s.pos.y + s.right.y * x + s.up.y * y,
    s.pos.z + s.right.z * x + s.up.z * y,
  );
}

/** Extrudes the road profile along each strip. Flat-shaded, vertex-colored, one draw call. */
export function createTrackMesh(track: BuiltTrack): THREE.Group {
  const group = new THREE.Group();
  const profile = roadProfile(track.def.roadWidth, track.def.wallHeight);
  const positions: number[] = [];
  const colors: number[] = [];

  const quad = (p: THREE.Vector3[], c: THREE.Color) => {
    for (const i of [0, 1, 2, 2, 1, 3]) {
      positions.push(p[i]!.x, p[i]!.y, p[i]!.z);
      colors.push(c.r, c.g, c.b);
    }
  };

  for (const strip of track.strips) {
    for (let i = 0; i < strip.length - 1; i++) {
      const s0 = strip[i]!;
      const s1 = strip[i + 1]!;
      const seg = Math.floor(s0.dist / 3);
      for (const e of profile) {
        quad([offset(s0, ...e.a), offset(s0, ...e.b), offset(s1, ...e.a), offset(s1, ...e.b)], e.color(seg));
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85, side: THREE.DoubleSide }),
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  group.add(createPillars(track));
  for (const gate of track.gates) group.add(createGate(gate));
  return group;
}

function createPillars(track: BuiltTrack): THREE.InstancedMesh {
  const groundY = track.killY - 5;
  const spots: Sample[] = [];
  for (const strip of track.strips) {
    let lastDist = -Infinity;
    for (const s of strip) {
      if (s.up.y > 0.97 && s.dist - lastDist > 24) {
        spots.push(s);
        lastDist = s.dist;
      }
    }
  }
  const geo = new THREE.CylinderGeometry(0.9, 1.3, 1, 6);
  const mat = new THREE.MeshStandardMaterial({ color: COLORS.pillar, flatShading: true, roughness: 0.9 });
  const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
  const m = new THREE.Matrix4();
  spots.forEach((s, i) => {
    const top = s.pos.y - 0.8;
    const h = top - groundY;
    m.compose(new THREE.Vector3(s.pos.x, groundY + h / 2, s.pos.z), new THREE.Quaternion(), new THREE.Vector3(1, h, 1));
    mesh.setMatrixAt(i, m);
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function checkerTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 32;
  const g = c.getContext('2d')!;
  for (let x = 0; x < 16; x++)
    for (let y = 0; y < 4; y++) {
      g.fillStyle = (x + y) % 2 ? '#111' : '#fff';
      g.fillRect(x * 8, y * 8, 8, 8);
    }
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGate(gate: Gate): THREE.Group {
  const g = new THREE.Group();
  const color = gate.kind === 'start' ? '#38c172' : gate.kind === 'finish' ? '#f4f1ea' : '#3fa9f5';
  const mat = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.6 });
  const postH = 6.5;
  const x = gate.halfWidth;
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.6, postH, 0.6), mat);
    post.position.set(side * x, postH / 2, 0);
    post.castShadow = true;
    g.add(post);
  }
  const beamMat =
    gate.kind === 'finish' ? new THREE.MeshStandardMaterial({ map: checkerTexture(), roughness: 0.6 }) : mat;
  const beam = new THREE.Mesh(new THREE.BoxGeometry(2 * x + 0.6, 1.2, 0.5), beamMat);
  beam.position.set(0, postH, 0);
  beam.castShadow = true;
  g.add(beam);

  const line = new THREE.Mesh(
    new THREE.PlaneGeometry(2 * x - 3, 0.8),
    new THREE.MeshStandardMaterial({ color, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  line.rotation.x = -Math.PI / 2;
  line.position.y = 0.03;
  line.receiveShadow = true;
  g.add(line);

  // Gate local axes: X = -right, Y = up, Z = forward (same convention as the car).
  const basis = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(-gate.right.x, -gate.right.y, -gate.right.z),
    new THREE.Vector3(gate.up.x, gate.up.y, gate.up.z),
    new THREE.Vector3(gate.forward.x, gate.forward.y, gate.forward.z),
  );
  g.quaternion.setFromRotationMatrix(basis);
  g.position.set(gate.pos.x, gate.pos.y, gate.pos.z);
  return g;
}
