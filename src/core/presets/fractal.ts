import type { PresetDefinition } from '../types';

export const FRACTAL_PRESET: PresetDefinition = {
  id: 'menger-neon-fractal',
  name: 'Menger Neon Fractal',
  category: '3D Raymarching',
  description:
    'Folded recursive 3D Menger sponge sculpture glowing with orbit-trap spectral palettes, HSV color grading, and multi-pass bloom.',
  graph: {
    version: 2,
    id: 'preset-menger-neon-fractal',
    name: 'Menger Neon Fractal',
    description:
      'Real-time raymarched architectural fractal with shifting folds and luminous volumetric aura.',
    nodes: [
      {
        id: 'uv_1',
        type: 'uv',
        position: { x: 0, y: 240 },
        params: {},
      },
      {
        id: 'frac_1',
        type: 'raymarchFractal',
        position: { x: 270, y: 240 },
        params: {
          orbitSpeed: 0.3,
          foldScale: 3.0,
          morph: 0.38,
          glowIntensity: 1.05,
          colorShift: 0.12,
        },
      },
      {
        id: 'hsv_1',
        type: 'hsvAdjust',
        position: { x: 540, y: 240 },
        params: {
          hueShift: 0.04,
          saturation: 1.24,
          value: 1.12,
        },
      },
      {
        id: 'bloom_1',
        type: 'bloomGlow',
        position: { x: 810, y: 240 },
        params: {
          threshold: 0.42,
          intensity: 0.92,
          radius: 3.4,
        },
      },
      {
        id: 'out_1',
        type: 'mainOutput',
        position: { x: 1080, y: 240 },
        params: {
          toneMap: 'aces',
          exposure: 1.2,
          gamma: 1.0,
        },
      },
    ],
    edges: [
      { id: 'e1', source: 'uv_1', sourcePort: 'uv', target: 'frac_1', targetPort: 'uv' },
      { id: 'e2', source: 'frac_1', sourcePort: 'color', target: 'hsv_1', targetPort: 'color' },
      { id: 'e3', source: 'hsv_1', sourcePort: 'color', target: 'bloom_1', targetPort: 'color' },
      { id: 'e4', source: 'bloom_1', sourcePort: 'color', target: 'out_1', targetPort: 'color' },
    ],
  },
};
