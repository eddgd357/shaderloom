import type { PresetDefinition } from '../types';

export const VOLCANIC_LAVA_PRESET: PresetDefinition = {
  id: 'volcanic-lava',
  name: 'Volcanic Lava',
  category: 'Nature',
  description:
    'Cooling basalt crust fractured by flowing incandescent magma veins sculpted with domain-warped FBM, Voronoi edges, a fiery ramp, and bloom.',
  graph: {
    version: 1,
    id: 'preset-volcanic-lava',
    name: 'Volcanic Lava',
    description:
      'Molten tectonic fissures surging beneath dark volcanic plates.',
    nodes: [
      {
        id: 'uv_1',
        type: 'uv',
        position: { x: 0, y: 240 },
        params: {},
      },
      {
        id: 'warp_1',
        type: 'domainWarp',
        position: { x: 270, y: 240 },
        params: {
          strength: 0.44,
          scale: 2.8,
          octaves: 4,
          speed: 0.28,
        },
      },
      {
        id: 'vor_1',
        type: 'voronoiNoise',
        position: { x: 540, y: 120 },
        params: {
          scale: 4.5,
          jitter: 0.95,
          speed: 0.18,
          edgeWidth: 0.2,
          seed: 11.0,
        },
      },
      {
        id: 'fbm_1',
        type: 'fbmNoise',
        position: { x: 540, y: 340 },
        params: {
          basis: 'ridged',
          scale: 4.6,
          octaves: 5,
          lacunarity: 2.1,
          gain: 0.52,
          speed: 0.22,
          seed: 4.0,
        },
      },
      {
        id: 'smooth_1',
        type: 'smoothstepNode',
        position: { x: 810, y: 340 },
        params: {
          edge0: 0.44,
          edge1: 0.92,
        },
      },
      {
        id: 'max_heat',
        type: 'mathOp',
        position: { x: 1080, y: 220 },
        params: { op: 'max' },
      },
      {
        id: 'ramp_1',
        type: 'colorRamp',
        position: { x: 1350, y: 220 },
        params: {
          interpolation: 'smooth',
          stops: [
            { position: 0.0, color: [0.03, 0.025, 0.032] },
            { position: 0.28, color: [0.18, 0.035, 0.015] },
            { position: 0.56, color: [0.82, 0.16, 0.02] },
            { position: 0.8, color: [1.0, 0.52, 0.05] },
            { position: 1.0, color: [1.0, 0.96, 0.72] },
          ],
        },
      },
      {
        id: 'bloom_1',
        type: 'bloomGlow',
        position: { x: 1620, y: 220 },
        params: {
          threshold: 0.42,
          intensity: 1.05,
          radius: 3.2,
        },
      },
      {
        id: 'out_1',
        type: 'mainOutput',
        position: { x: 1890, y: 220 },
        params: {
          toneMap: 'aces',
          exposure: 1.25,
          gamma: 1.0,
        },
      },
    ],
    edges: [
      { id: 'e1', source: 'uv_1', sourcePort: 'uv', target: 'warp_1', targetPort: 'uv' },
      { id: 'e2', source: 'warp_1', sourcePort: 'uv', target: 'vor_1', targetPort: 'uv' },
      { id: 'e3', source: 'warp_1', sourcePort: 'uv', target: 'fbm_1', targetPort: 'uv' },
      { id: 'e4', source: 'fbm_1', sourcePort: 'value', target: 'smooth_1', targetPort: 'x' },
      { id: 'e5', source: 'vor_1', sourcePort: 'edge', target: 'max_heat', targetPort: 'a' },
      { id: 'e6', source: 'smooth_1', sourcePort: 'value', target: 'max_heat', targetPort: 'b' },
      { id: 'e7', source: 'max_heat', sourcePort: 'value', target: 'ramp_1', targetPort: 't' },
      { id: 'e8', source: 'ramp_1', sourcePort: 'color', target: 'bloom_1', targetPort: 'color' },
      { id: 'e9', source: 'bloom_1', sourcePort: 'color', target: 'out_1', targetPort: 'color' },
    ],
  },
};
