import { describe, expect, it } from 'vitest';
import {
  createCubeMesh,
  createPlaneMesh,
  createSphereMesh,
  createTorusMesh,
  getMeshGeometry,
  type MeshData,
} from '@/renderer/MeshGeometry';

function assertValidMesh(mesh: MeshData, label: string): void {
  expect(mesh.positions.length, `${label} positions non-empty`).toBeGreaterThan(0);
  expect(mesh.indices.length, `${label} indices non-empty`).toBeGreaterThan(0);
  expect(mesh.positions.length % 3, `${label} positions stride 3`).toBe(0);

  const vertexCount = mesh.positions.length / 3;
  expect(mesh.normals.length, `${label} normals length`).toBe(vertexCount * 3);
  expect(mesh.tangents.length, `${label} tangents length`).toBe(vertexCount * 3);
  expect(mesh.uvs.length, `${label} uvs length`).toBe(vertexCount * 2);
  expect(mesh.indices.length % 3, `${label} indices divisible by 3`).toBe(0);

  for (let i = 0; i < mesh.indices.length; i++) {
    expect(mesh.indices[i], `${label} index[${i}] < vertexCount`).toBeLessThan(vertexCount);
  }

  for (let v = 0; v < vertexCount; v++) {
    const p3 = v * 3;
    const px = mesh.positions[p3];
    const py = mesh.positions[p3 + 1];
    const pz = mesh.positions[p3 + 2];
    expect(Number.isFinite(px), `${label} pos.x finite @ ${v}`).toBe(true);
    expect(Number.isFinite(py), `${label} pos.y finite @ ${v}`).toBe(true);
    expect(Number.isFinite(pz), `${label} pos.z finite @ ${v}`).toBe(true);

    const nx = mesh.normals[p3];
    const ny = mesh.normals[p3 + 1];
    const nz = mesh.normals[p3 + 2];
    expect(Number.isFinite(nx), `${label} norm.x finite @ ${v}`).toBe(true);
    expect(Number.isFinite(ny), `${label} norm.y finite @ ${v}`).toBe(true);
    expect(Number.isFinite(nz), `${label} norm.z finite @ ${v}`).toBe(true);

    const tx = mesh.tangents[p3];
    const ty = mesh.tangents[p3 + 1];
    const tz = mesh.tangents[p3 + 2];
    expect(Number.isFinite(tx), `${label} tan.x finite @ ${v}`).toBe(true);
    expect(Number.isFinite(ty), `${label} tan.y finite @ ${v}`).toBe(true);
    expect(Number.isFinite(tz), `${label} tan.z finite @ ${v}`).toBe(true);

    const nLen = Math.hypot(nx, ny, nz);
    const tLen = Math.hypot(tx, ty, tz);
    expect(Math.abs(nLen - 1), `${label} normal unit length @ ${v}`).toBeLessThan(1e-3);
    expect(Math.abs(tLen - 1), `${label} tangent unit length @ ${v}`).toBeLessThan(1e-3);

    const dot = nx * tx + ny * ty + nz * tz;
    expect(Math.abs(dot), `${label} normal-tangent orthogonality @ ${v}`).toBeLessThan(1e-2);

    const p2 = v * 2;
    const u = mesh.uvs[p2];
    const w = mesh.uvs[p2 + 1];
    expect(Number.isFinite(u), `${label} u finite @ ${v}`).toBe(true);
    expect(Number.isFinite(w), `${label} v finite @ ${v}`).toBe(true);
    expect(u, `${label} u >= 0 @ ${v}`).toBeGreaterThanOrEqual(0);
    expect(u, `${label} u <= 1 @ ${v}`).toBeLessThanOrEqual(1);
    expect(w, `${label} v >= 0 @ ${v}`).toBeGreaterThanOrEqual(0);
    expect(w, `${label} v <= 1 @ ${v}`).toBeLessThanOrEqual(1);
  }
}

describe('Procedural 3D mesh geometry', () => {
  it('generates valid sphere, cube, torus, and plane meshes directly', () => {
    assertValidMesh(createSphereMesh(), 'createSphereMesh');
    assertValidMesh(createCubeMesh(), 'createCubeMesh');
    assertValidMesh(createTorusMesh(), 'createTorusMesh');
    assertValidMesh(createPlaneMesh(), 'createPlaneMesh');
  });

  it('generates valid meshes via getMeshGeometry for every 3D preview mode', () => {
    const cases = [
      ['sphere', createSphereMesh()],
      ['cube', createCubeMesh()],
      ['torus', createTorusMesh()],
      ['plane', createPlaneMesh()],
    ] as const;

    for (const [mode, direct] of cases) {
      const mesh = getMeshGeometry(mode);
      assertValidMesh(mesh, `getMeshGeometry('${mode}')`);
      expect(mesh.positions.length).toBe(direct.positions.length);
      expect(mesh.indices.length).toBe(direct.indices.length);
    }
  });

  it('clamps low segment/subdivision arguments to valid non-degenerate topology', () => {
    assertValidMesh(createSphereMesh(1, 0), 'createSphereMesh(1, 0)');
    assertValidMesh(createCubeMesh(0), 'createCubeMesh(0)');
    assertValidMesh(createTorusMesh(1, 1, 0.7, 0.25), 'createTorusMesh(1, 1)');
    assertValidMesh(createPlaneMesh(0), 'createPlaneMesh(0)');
  });
});
