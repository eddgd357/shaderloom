import type { PreviewMode } from '../core/types';

export interface MeshData {
  positions: Float32Array;
  normals: Float32Array;
  tangents: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
}

function normalizeVec3(x: number, y: number, z: number): [number, number, number] {
  const len = Math.hypot(x, y, z);
  if (len <= 1e-8) {
    return [0, 0, 1];
  }
  const inv = 1 / len;
  return [x * inv, y * inv, z * inv];
}

function orthogonalizeTangent(
  nx: number,
  ny: number,
  nz: number,
  tx: number,
  ty: number,
  tz: number
): [number, number, number] {
  const dot = nx * tx + ny * ty + nz * tz;
  const rx = tx - nx * dot;
  const ry = ty - ny * dot;
  const rz = tz - nz * dot;
  const len = Math.hypot(rx, ry, rz);
  if (len > 1e-6) {
    const inv = 1 / len;
    return [rx * inv, ry * inv, rz * inv];
  }
  // Degenerate fallback orthogonal to normal.
  const refX = Math.abs(ny) < 0.9 ? 0 : 1;
  const refY = Math.abs(ny) < 0.9 ? 1 : 0;
  const refZ = 0;
  const cx = refY * nz - refZ * ny;
  const cy = refZ * nx - refX * nz;
  const cz = refX * ny - refY * nx;
  return normalizeVec3(cx, cy, cz);
}

/**
 * Generates an indexed UV sphere with analytical unit normals and pole-safe unit tangents.
 */
export function createSphereMesh(segU = 64, segV = 48): MeshData {
  const cols = Math.max(3, Math.floor(segU));
  const rows = Math.max(2, Math.floor(segV));
  const stride = cols + 1;
  const vertexCount = stride * (rows + 1);
  const radius = 0.88;

  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const tangents = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const indices = new Uint32Array(cols * rows * 6);

  let vIdx = 0;
  for (let row = 0; row <= rows; row++) {
    const v = row / rows;
    const theta = (v - 0.5) * Math.PI;
    const cosTheta = Math.cos(theta);
    const sinTheta = Math.sin(theta);

    for (let col = 0; col <= cols; col++) {
      const u = col / cols;
      const phi = u * Math.PI * 2;
      const sinPhi = Math.sin(phi);
      const cosPhi = Math.cos(phi);

      const [nx, ny, nz] = normalizeVec3(
        cosTheta * sinPhi,
        sinTheta,
        cosTheta * cosPhi
      );
      const [tx, ty, tz] = orthogonalizeTangent(nx, ny, nz, cosPhi, 0, -sinPhi);

      const p3 = vIdx * 3;
      positions[p3] = nx * radius;
      positions[p3 + 1] = ny * radius;
      positions[p3 + 2] = nz * radius;

      normals[p3] = nx;
      normals[p3 + 1] = ny;
      normals[p3 + 2] = nz;

      tangents[p3] = tx;
      tangents[p3 + 1] = ty;
      tangents[p3 + 2] = tz;

      const p2 = vIdx * 2;
      uvs[p2] = u;
      uvs[p2 + 1] = v;

      vIdx += 1;
    }
  }

  let iIdx = 0;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const i0 = row * stride + col;
      const i1 = i0 + 1;
      const i2 = i0 + stride;
      const i3 = i2 + 1;

      indices[iIdx++] = i0;
      indices[iIdx++] = i1;
      indices[iIdx++] = i3;
      indices[iIdx++] = i0;
      indices[iIdx++] = i3;
      indices[iIdx++] = i2;
    }
  }

  return { positions, normals, tangents, uvs, indices };
}

interface CubeFaceFrame {
  normal: [number, number, number];
  right: [number, number, number];
  up: [number, number, number];
}

const CUBE_FACES: ReadonlyArray<CubeFaceFrame> = [
  { normal: [0, 0, 1], right: [1, 0, 0], up: [0, 1, 0] },   // +Z front
  { normal: [0, 0, -1], right: [-1, 0, 0], up: [0, 1, 0] }, // -Z back
  { normal: [1, 0, 0], right: [0, 0, -1], up: [0, 1, 0] },  // +X right
  { normal: [-1, 0, 0], right: [0, 0, 1], up: [0, 1, 0] },  // -X left
  { normal: [0, 1, 0], right: [1, 0, 0], up: [0, 0, -1] },  // +Y top
  { normal: [0, -1, 0], right: [1, 0, 0], up: [0, 0, 1] },  // -Y bottom
];

/**
 * Generates an indexed subdivided cube projected onto an exact rounded-box surface
 * with smooth continuous corner bevels and clean per-face tangent-space UVs.
 */
export function createCubeMesh(subdiv = 24): MeshData {
  const segs = Math.max(2, Math.floor(subdiv));
  const stride = segs + 1;
  const vertsPerFace = stride * stride;
  const trisPerFace = segs * segs * 6;
  const faceCount = CUBE_FACES.length;

  const positions = new Float32Array(faceCount * vertsPerFace * 3);
  const normals = new Float32Array(faceCount * vertsPerFace * 3);
  const tangents = new Float32Array(faceCount * vertsPerFace * 3);
  const uvs = new Float32Array(faceCount * vertsPerFace * 2);
  const indices = new Uint32Array(faceCount * trisPerFace);

  const halfExtent = 0.68;
  const bevelRadius = 0.14;
  const innerExtent = halfExtent - bevelRadius;

  let vOffset = 0;
  let iOffset = 0;

  for (const face of CUBE_FACES) {
    const baseVertex = vOffset;
    const [fnx, fny, fnz] = face.normal;
    const [frx, fry, frz] = face.right;
    const [fux, fuy, fuz] = face.up;

    for (let row = 0; row <= segs; row++) {
      const v = row / segs;
      const t = (v * 2 - 1) * halfExtent;

      for (let col = 0; col <= segs; col++) {
        const u = col / segs;
        const s = (u * 2 - 1) * halfExtent;

        const qx = fnx * halfExtent + frx * s + fux * t;
        const qy = fny * halfExtent + fry * s + fuy * t;
        const qz = fnz * halfExtent + frz * s + fuz * t;

        // Clamp onto the inner core box to project onto the exact rounded-box surface.
        const cx = Math.max(-innerExtent, Math.min(innerExtent, qx));
        const cy = Math.max(-innerExtent, Math.min(innerExtent, qy));
        const cz = Math.max(-innerExtent, Math.min(innerExtent, qz));

        const [nx, ny, nz] = normalizeVec3(qx - cx, qy - cy, qz - cz);
        const [tx, ty, tz] = orthogonalizeTangent(nx, ny, nz, frx, fry, frz);

        const p3 = vOffset * 3;
        positions[p3] = cx + nx * bevelRadius;
        positions[p3 + 1] = cy + ny * bevelRadius;
        positions[p3 + 2] = cz + nz * bevelRadius;

        normals[p3] = nx;
        normals[p3 + 1] = ny;
        normals[p3 + 2] = nz;

        tangents[p3] = tx;
        tangents[p3 + 1] = ty;
        tangents[p3 + 2] = tz;

        const p2 = vOffset * 2;
        uvs[p2] = u;
        uvs[p2 + 1] = v;

        vOffset += 1;
      }
    }

    for (let row = 0; row < segs; row++) {
      for (let col = 0; col < segs; col++) {
        const i0 = baseVertex + row * stride + col;
        const i1 = i0 + 1;
        const i2 = i0 + stride;
        const i3 = i2 + 1;

        indices[iOffset++] = i0;
        indices[iOffset++] = i1;
        indices[iOffset++] = i3;
        indices[iOffset++] = i0;
        indices[iOffset++] = i3;
        indices[iOffset++] = i2;
      }
    }
  }

  return { positions, normals, tangents, uvs, indices };
}

/**
 * Generates an indexed torus centered on the XZ plane with exact outward normals and tangents.
 */
export function createTorusMesh(
  segU = 72,
  segV = 40,
  majorRadius = 0.72,
  minorRadius = 0.28
): MeshData {
  const cols = Math.max(3, Math.floor(segU));
  const rows = Math.max(3, Math.floor(segV));
  const stride = cols + 1;
  const vertexCount = stride * (rows + 1);

  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const tangents = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const indices = new Uint32Array(cols * rows * 6);

  let vIdx = 0;
  for (let row = 0; row <= rows; row++) {
    const v = row / rows;
    const theta = v * Math.PI * 2;
    const cosTheta = Math.cos(theta);
    const sinTheta = Math.sin(theta);

    for (let col = 0; col <= cols; col++) {
      const u = col / cols;
      const phi = u * Math.PI * 2;
      const sinPhi = Math.sin(phi);
      const cosPhi = Math.cos(phi);

      const radialLen = majorRadius + minorRadius * cosTheta;
      const [nx, ny, nz] = normalizeVec3(
        sinPhi * cosTheta,
        sinTheta,
        cosPhi * cosTheta
      );
      const [tx, ty, tz] = orthogonalizeTangent(nx, ny, nz, cosPhi, 0, -sinPhi);

      const p3 = vIdx * 3;
      positions[p3] = sinPhi * radialLen;
      positions[p3 + 1] = minorRadius * sinTheta;
      positions[p3 + 2] = cosPhi * radialLen;

      normals[p3] = nx;
      normals[p3 + 1] = ny;
      normals[p3 + 2] = nz;

      tangents[p3] = tx;
      tangents[p3 + 1] = ty;
      tangents[p3 + 2] = tz;

      const p2 = vIdx * 2;
      uvs[p2] = u;
      uvs[p2 + 1] = v;

      vIdx += 1;
    }
  }

  let iIdx = 0;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const i0 = row * stride + col;
      const i1 = i0 + 1;
      const i2 = i0 + stride;
      const i3 = i2 + 1;

      indices[iIdx++] = i0;
      indices[iIdx++] = i1;
      indices[iIdx++] = i3;
      indices[iIdx++] = i0;
      indices[iIdx++] = i3;
      indices[iIdx++] = i2;
    }
  }

  return { positions, normals, tangents, uvs, indices };
}

/**
 * Generates a subdivided display plane tilted slightly toward an elevated studio camera.
 */
export function createPlaneMesh(subdiv = 48): MeshData {
  const segs = Math.max(1, Math.floor(subdiv));
  const stride = segs + 1;
  const vertexCount = stride * stride;

  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const tangents = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const indices = new Uint32Array(segs * segs * 6);

  const halfSize = 0.84;
  const tiltRad = 0.30;
  const cosTilt = Math.cos(tiltRad);
  const sinTilt = Math.sin(tiltRad);

  // Right-handed basis: cross(right, up) = normal facing viewer (+Z) and slightly upward (+Y).
  const [tx, ty, tz] = [1, 0, 0];
  const [bx, by, bz] = [0, cosTilt, -sinTilt];
  const [nx, ny, nz] = normalizeVec3(0, sinTilt, cosTilt);

  let vIdx = 0;
  for (let row = 0; row <= segs; row++) {
    const v = row / segs;
    const sY = (v * 2 - 1) * halfSize;

    for (let col = 0; col <= segs; col++) {
      const u = col / segs;
      const sX = (u * 2 - 1) * halfSize;

      const p3 = vIdx * 3;
      positions[p3] = tx * sX + bx * sY;
      positions[p3 + 1] = ty * sX + by * sY;
      positions[p3 + 2] = tz * sX + bz * sY;

      normals[p3] = nx;
      normals[p3 + 1] = ny;
      normals[p3 + 2] = nz;

      tangents[p3] = tx;
      tangents[p3 + 1] = ty;
      tangents[p3 + 2] = tz;

      const p2 = vIdx * 2;
      uvs[p2] = u;
      uvs[p2 + 1] = v;

      vIdx += 1;
    }
  }

  let iIdx = 0;
  for (let row = 0; row < segs; row++) {
    for (let col = 0; col < segs; col++) {
      const i0 = row * stride + col;
      const i1 = i0 + 1;
      const i2 = i0 + stride;
      const i3 = i2 + 1;

      indices[iIdx++] = i0;
      indices[iIdx++] = i1;
      indices[iIdx++] = i3;
      indices[iIdx++] = i0;
      indices[iIdx++] = i3;
      indices[iIdx++] = i2;
    }
  }

  return { positions, normals, tangents, uvs, indices };
}

export function getMeshGeometry(mode: Exclude<PreviewMode, '2d'>): MeshData {
  switch (mode) {
    case 'sphere':
      return createSphereMesh();
    case 'cube':
      return createCubeMesh();
    case 'torus':
      return createTorusMesh();
    case 'plane':
      return createPlaneMesh();
  }
}
