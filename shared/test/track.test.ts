import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildColliderMeshes, buildTrack, SUNSET_RIDGE, trackHash } from '../src/index.ts';

test('track builds with gates in order and finite geometry', () => {
  const t = buildTrack(SUNSET_RIDGE);
  assert.equal(t.gates.filter((g) => g.kind === 'start').length, 1);
  assert.equal(t.gates.filter((g) => g.kind === 'finish').length, 1);
  assert.equal(t.checkpointCount, 3);
  for (const mesh of buildColliderMeshes(t)) {
    assert.ok(mesh.vertices.every(Number.isFinite));
    assert.ok(mesh.indices.every((i) => i < mesh.vertices.length / 3));
  }
});

test('track build is reproducible', () => {
  const a = buildColliderMeshes(buildTrack(SUNSET_RIDGE));
  const b = buildColliderMeshes(buildTrack(SUNSET_RIDGE));
  assert.deepEqual(a, b);
  assert.match(trackHash(SUNSET_RIDGE), /^[0-9a-f]{8}$/);
});
