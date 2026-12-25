import type { PresetDefinition } from '../types';

export const WATER_CAUSTICS_PRESET: PresetDefinition = {
  id: 'stylized-water-caustics',
  name: 'Stylized Water Caustics',
  category: 'Nature',
  description:
    'Sunlit animated turquoise ocean caustics built from double-warped Voronoi filaments, wave interference shimmer, color ramp, and bloom.',
  graph: {
    version: 2,
    id: 'preset-stylized-water-caustics',
    name: 'Stylized Water Caustics',
    description:
      'Layered refracting Voronoi light networks shimmering across a tropical seabed.',
    nodes: [
      {
        id: 'uv_1',
        type: 'uv',
        position: { x: 0, y: 260 },
        params: {},
      },
      {
        id: 'warp_1',
        type: 'domainWarp',
        position: { x: 270, y: 260 },
        params: {
          strength: 0.22,
          scale: 2.6,
          octaves: 3,
          speed: 0.35,
        },
      },
      {
        id: 'warp_2',
        type: 'domainWarp',
        position: { x: 540, y: 180 },
        params: {
          strength: 0.16,
          scale: 4.2,
          octaves: 2,
          speed: -0.28,
        },
      },
      {
        id: 'vor_1',
        type: 'voronoiNoise',
        position: { x: 810, y: 100 },
        params: {
          scale: 6.8,
          jitter: 0.95,
          speed: 0.85,
          edgeWidth: 0.19,
          seed: 1.5,
        },
      },
      {
        id: 'vor_2',
        type: 'voronoiNoise',
        position: { x: 810, y: 310 },
        params: {
          scale: 9.2,
          jitter: 0.92,
          speed: -0.65,
          edgeWidth: 0.14,
          seed: 8.2,
        },
      },
      {
        id: 'wave_1',
        type: 'wavePattern',
        position: { x: 810, y: 520 },
        params: {
          kind: 'interference',
          frequency: 6.0,
          amplitude: 0.85,
          angle: 24.0,
          speed: 1.25,
        },
      },
      {
        id: 'max_caustic',
        type: 'mathOp',
        position: { x: 1080, y: 180 },
        params: { op: 'max' },
      },
      {
        id: 'wave_remap',
        type: 'remap',
        position: { x: 1080, y: 480 },
        params: {
          inMin: 0.0,
          inMax: 1.0,
          outMin: 0.0,
          outMax: 0.24,
          clampResult: true,
        },
      },
      {
        id: 'add_water',
        type: 'mathOp',
        position: { x: 1350, y: 260 },
        params: { op: 'add' },
      },
      {
        id: 'ramp_1',
        type: 'colorRamp',
        position: { x: 1620, y: 260 },
        params: {
          interpolation: 'smooth',
          stops: [
            { position: 0.0, color: [0.015, 0.14, 0.34] },
            { position: 0.42, color: [0.03, 0.48, 0.68] },
            { position: 0.78, color: [0.18, 0.82, 0.88] },
            { position: 1.0, color: [0.92, 1.0, 0.99] },
          ],
        },
      },
      {
        id: 'bloom_1',
        type: 'bloomGlow',
        position: { x: 1890, y: 260 },
        params: {
          threshold: 0.56,
          intensity: 0.78,
          radius: 3.0,
        },
      },
      {
        id: 'out_1',
        type: 'mainOutput',
        position: { x: 2160, y: 260 },
        params: {
          toneMap: 'aces',
          exposure: 1.15,
          gamma: 1.0,
        },
      },
    ],
    edges: [
      { id: 'e1', source: 'uv_1', sourcePort: 'uv', target: 'warp_1', targetPort: 'uv' },
      { id: 'e2', source: 'warp_1', sourcePort: 'uv', target: 'warp_2', targetPort: 'uv' },
      { id: 'e3', source: 'warp_2', sourcePort: 'uv', target: 'vor_1', targetPort: 'uv' },
      { id: 'e4', source: 'warp_2', sourcePort: 'uv', target: 'vor_2', targetPort: 'uv' },
      { id: 'e5', source: 'warp_1', sourcePort: 'uv', target: 'wave_1', targetPort: 'uv' },
      { id: 'e6', source: 'vor_1', sourcePort: 'edge', target: 'max_caustic', targetPort: 'a' },
      { id: 'e7', source: 'vor_2', sourcePort: 'edge', target: 'max_caustic', targetPort: 'b' },
      { id: 'e8', source: 'wave_1', sourcePort: 'value', target: 'wave_remap', targetPort: 'x' },
      { id: 'e9', source: 'max_caustic', sourcePort: 'value', target: 'add_water', targetPort: 'a' },
      { id: 'e10', source: 'wave_remap', sourcePort: 'value', target: 'add_water', targetPort: 'b' },
      { id: 'e11', source: 'add_water', sourcePort: 'value', target: 'ramp_1', targetPort: 't' },
      { id: 'e12', source: 'ramp_1', sourcePort: 'color', target: 'bloom_1', targetPort: 'color' },
      { id: 'e13', source: 'bloom_1', sourcePort: 'color', target: 'out_1', targetPort: 'color' },
    ],
  },
};
