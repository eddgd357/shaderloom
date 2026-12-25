import type { PresetDefinition } from '../types';

export const VORONOI_PRESET: PresetDefinition = {
  id: 'bioluminescent-voronoi',
  name: 'Bioluminescent Voronoi',
  category: 'Procedural',
  description:
    'Organic domain-warped Voronoi crystal cells with pulsing cyan, emerald, and violet membranes enhanced by multi-pass bloom.',
  graph: {
    version: 1,
    id: 'preset-bioluminescent-voronoi',
    name: 'Bioluminescent Voronoi',
    description:
      'Glowing cellular crystal veins drifting through abyssal indigo light.',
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
          strength: 0.24,
          scale: 2.2,
          octaves: 3,
          speed: 0.25,
        },
      },
      {
        id: 'vor_1',
        type: 'voronoiNoise',
        position: { x: 540, y: 200 },
        params: {
          scale: 5.8,
          jitter: 0.92,
          speed: 0.55,
          edgeWidth: 0.13,
          seed: 2.0,
        },
      },
      {
        id: 'time_1',
        type: 'time',
        position: { x: 270, y: 460 },
        params: {
          speed: 0.16,
          offset: 0.4,
        },
      },
      {
        id: 'add_1',
        type: 'mathOp',
        position: { x: 540, y: 460 },
        params: { op: 'add' },
      },
      {
        id: 'ramp_1',
        type: 'colorRamp',
        position: { x: 810, y: 120 },
        params: {
          interpolation: 'smooth',
          stops: [
            { position: 0.0, color: [0.02, 0.06, 0.16] },
            { position: 0.45, color: [0.04, 0.2, 0.42] },
            { position: 0.8, color: [0.1, 0.52, 0.72] },
            { position: 1.0, color: [0.32, 0.18, 0.62] },
          ],
        },
      },
      {
        id: 'smooth_1',
        type: 'smoothstepNode',
        position: { x: 810, y: 310 },
        params: {
          edge0: 0.02,
          edge1: 0.92,
        },
      },
      {
        id: 'pal_1',
        type: 'cosinePalette',
        position: { x: 810, y: 480 },
        params: {
          bias: [0.34, 0.62, 0.72],
          amplitude: [0.38, 0.42, 0.42],
          frequency: [1.0, 1.0, 1.0],
          phase: [0.68, 0.44, 0.12],
          scale: 0.95,
          offset: 0.0,
        },
      },
      {
        id: 'mix_1',
        type: 'mixLerp',
        position: { x: 1080, y: 260 },
        params: { factor: 0.5 },
      },
      {
        id: 'vig_1',
        type: 'vignette',
        position: { x: 1350, y: 260 },
        params: {
          strength: 0.42,
          radius: 0.86,
          softness: 0.5,
        },
      },
      {
        id: 'bloom_1',
        type: 'bloomGlow',
        position: { x: 1620, y: 260 },
        params: {
          threshold: 0.34,
          intensity: 0.95,
          radius: 3.0,
        },
      },
      {
        id: 'out_1',
        type: 'mainOutput',
        position: { x: 1890, y: 260 },
        params: {
          toneMap: 'aces',
          exposure: 1.2,
          gamma: 1.0,
        },
      },
    ],
    edges: [
      { id: 'e1', source: 'uv_1', sourcePort: 'uv', target: 'warp_1', targetPort: 'uv' },
      { id: 'e2', source: 'warp_1', sourcePort: 'uv', target: 'vor_1', targetPort: 'uv' },
      { id: 'e3', source: 'vor_1', sourcePort: 'f1', target: 'ramp_1', targetPort: 't' },
      { id: 'e4', source: 'vor_1', sourcePort: 'edge', target: 'smooth_1', targetPort: 'x' },
      { id: 'e5', source: 'vor_1', sourcePort: 'cellId', target: 'add_1', targetPort: 'a' },
      { id: 'e6', source: 'time_1', sourcePort: 'time', target: 'add_1', targetPort: 'b' },
      { id: 'e7', source: 'add_1', sourcePort: 'value', target: 'pal_1', targetPort: 't' },
      { id: 'e8', source: 'ramp_1', sourcePort: 'color', target: 'mix_1', targetPort: 'a' },
      { id: 'e9', source: 'pal_1', sourcePort: 'color', target: 'mix_1', targetPort: 'b' },
      { id: 'e10', source: 'smooth_1', sourcePort: 'value', target: 'mix_1', targetPort: 't' },
      { id: 'e11', source: 'mix_1', sourcePort: 'value', target: 'vig_1', targetPort: 'color' },
      { id: 'e12', source: 'vig_1', sourcePort: 'color', target: 'bloom_1', targetPort: 'color' },
      { id: 'e13', source: 'bloom_1', sourcePort: 'color', target: 'out_1', targetPort: 'color' },
    ],
  },
};
