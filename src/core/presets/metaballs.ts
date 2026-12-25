import type { PresetDefinition } from '../types';

export const METABALLS_PRESET: PresetDefinition = {
  id: 'liquid-chrome-metaballs',
  name: 'Liquid Chrome Metaballs',
  category: '3D Raymarching',
  description:
    'Smooth-blended floating liquid mercury spheres raymarched in real time with chromatic Fresnel reflections, bloom, and studio vignette.',
  graph: {
    version: 2,
    id: 'preset-liquid-chrome-metaballs',
    name: 'Liquid Chrome Metaballs',
    description:
      'Orbiting 3D chrome metaballs reflecting an iridescent studio sky through multi-pass bloom.',
    nodes: [
      {
        id: 'uv_1',
        type: 'uv',
        position: { x: 0, y: 240 },
        params: {},
      },
      {
        id: 'meta_1',
        type: 'raymarchMetaballs',
        position: { x: 270, y: 240 },
        params: {
          speed: 0.72,
          smoothness: 0.5,
          chromeTint: [0.84, 0.92, 1.0],
          iridescence: 0.95,
          spread: 0.92,
        },
      },
      {
        id: 'bloom_1',
        type: 'bloomGlow',
        position: { x: 540, y: 240 },
        params: {
          threshold: 0.52,
          intensity: 0.72,
          radius: 3.2,
        },
      },
      {
        id: 'vig_1',
        type: 'vignette',
        position: { x: 810, y: 240 },
        params: {
          strength: 0.44,
          radius: 0.88,
          softness: 0.48,
        },
      },
      {
        id: 'out_1',
        type: 'mainOutput',
        position: { x: 1080, y: 240 },
        params: {
          toneMap: 'aces',
          exposure: 1.18,
          gamma: 1.0,
        },
      },
    ],
    edges: [
      { id: 'e1', source: 'uv_1', sourcePort: 'uv', target: 'meta_1', targetPort: 'uv' },
      { id: 'e2', source: 'meta_1', sourcePort: 'color', target: 'bloom_1', targetPort: 'color' },
      { id: 'e3', source: 'bloom_1', sourcePort: 'color', target: 'vig_1', targetPort: 'color' },
      { id: 'e4', source: 'vig_1', sourcePort: 'color', target: 'out_1', targetPort: 'color' },
    ],
  },
};
