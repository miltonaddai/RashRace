import * as THREE from 'three';
import type { BuiltTrack } from '@rash-race/shared/track/builder.ts';

const SKY = '#f6b38a';

export function createRenderer(canvas: HTMLCanvasElement): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  return renderer;
}

export interface World {
  scene: THREE.Scene;
  sun: THREE.DirectionalLight;
}

export function createWorld(track: BuiltTrack): World {
  const scene = new THREE.Scene();
  scene.background = createSkyTexture();
  scene.fog = new THREE.Fog(SKY, 120, 650);

  scene.add(new THREE.HemisphereLight('#ffe2c4', '#5a6b4a', 0.9));
  const sun = new THREE.DirectionalLight('#ffd2a1', 2.2);
  sun.position.set(-60, 90, 40);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const s = sun.shadow.camera;
  s.left = -60; s.right = 60; s.top = 60; s.bottom = -60; s.near = 1; s.far = 300;
  sun.shadow.bias = -0.0005;
  scene.add(sun, sun.target);

  const groundY = track.killY - 5;
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(1400, 48),
    new THREE.MeshStandardMaterial({ color: '#7fa05a', flatShading: true, roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = groundY;
  ground.receiveShadow = true;
  scene.add(ground);
  scene.add(createScenery(track, groundY));
  return { scene, sun };
}

/** Keep the shadow frustum centered on the car so a small shadow map stays sharp. */
export function followSun(world: World, target: THREE.Vector3): void {
  world.sun.target.position.copy(target);
  world.sun.position.set(target.x - 60, target.y + 90, target.z + 40);
}

function createSkyTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#5b6fb8');
  grad.addColorStop(0.55, '#e99a8a');
  grad.addColorStop(1, SKY);
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Seeded so the scenery is identical on every load. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function createScenery(track: BuiltTrack, groundY: number): THREE.Group {
  const group = new THREE.Group();
  const rand = rng(1337);
  const { min, max } = track.bounds;
  const cx = (min.x + max.x) / 2;
  const cz = (min.z + max.z) / 2;
  const span = Math.max(max.x - min.x, max.z - min.z) / 2 + 80;

  const trunkGeo = new THREE.CylinderGeometry(0.4, 0.6, 3, 5);
  const crownGeo = new THREE.ConeGeometry(3, 8, 6);
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#7a5a3c', flatShading: true });
  const crownMat = new THREE.MeshStandardMaterial({ color: '#3f7a4a', flatShading: true });
  const count = 260;
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, count);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  for (let i = 0; i < count; i++) {
    const x = cx + (rand() * 2 - 1) * span;
    const z = cz + (rand() * 2 - 1) * span;
    const s = 0.7 + rand() * 0.9;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * Math.PI);
    m.compose(new THREE.Vector3(x, groundY + 1.5 * s, z), q, new THREE.Vector3(s, s, s));
    trunks.setMatrixAt(i, m);
    m.compose(new THREE.Vector3(x, groundY + 6.5 * s, z), q, new THREE.Vector3(s, s, s));
    crowns.setMatrixAt(i, m);
  }
  trunks.castShadow = crowns.castShadow = true;
  group.add(trunks, crowns);

  const mountainMat = new THREE.MeshStandardMaterial({ color: '#8c7a8f', flatShading: true, roughness: 1 });
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + rand() * 0.2;
    const r = span + 350 + rand() * 200;
    const h = 120 + rand() * 160;
    const mtn = new THREE.Mesh(new THREE.ConeGeometry(110 + rand() * 80, h, 5 + Math.floor(rand() * 3)), mountainMat);
    mtn.position.set(cx + Math.cos(a) * r, groundY + h / 2 - 5, cz + Math.sin(a) * r);
    mtn.rotation.y = rand() * Math.PI;
    group.add(mtn);
  }
  return group;
}
