import type { PresetDefinition } from '../types';

export const CANYON_PRESET: PresetDefinition = {
  id: 'alien-canyon',
  name: 'Alien Canyon',
  category: '3D Raymarching',
  description:
    'Endless flight through a stratified FBM sandstone canyon under a blazing amber sun with radial lens aberration and vignette.',
  graph: {
    version: 2,
    id: 'preset-alien-canyon',
    name: 'Alien Canyon',
    description:
      'Procedural 3D raymarched mountain valley wrapped in golden sunset atmosphere and exponential fog.',
    nodes: [
      {
        id: 'uv_1',
        type: 'uv',
        position: { x: 0, y: 240 },
        params: {},
      },
      {
        id: 'terrain_1',
        type: 'raymarchTerrain',
        position: { x: 270, y: 240 },
        params: {
          flySpeed: 0.85,
          ridgeHeight: 1.75,
          terrainScale: 0.28,
          fogDensity: 0.08,
          sunColor: [1.0, 0.58, 0.24],
          fogColor: [0.86, 0.36, 0.28],
        },
      },
      {
        id: 'chroma_1',
        type: 'chromaticAberration',
        position: { x: 540, y: 240 },
        params: {
          strength: 0.007,
          radialFalloff: 1.8,
        },
      },
      {
        id: 'vig_1',
        type: 'vignette',
        position: { x: 810, y: 240 },
        params: {
          strength: 0.42,
          radius: 0.84,
          softness: 0.52,
        },
      },
      {
        id: 'out_1',
        type: 'mainOutput',
        position: { x: 1080, y: 240 },
        params: {
          toneMap: 'aces',
          exposure: 1.15,
          gamma: 1.0,
        },
      },
    ],
    edges: [
      { id: 'e1', source: 'uv_1', sourcePort: 'uv', target: 'terrain_1', targetPort: 'uv' },
      { id: 'e2', source: 'terrain_1', sourcePort: 'color', target: 'chroma_1', targetPort: 'color' },
      { id: 'e3', source: 'chroma_1', sourcePort: 'color', target: 'vig_1', targetPort: 'color' },
      { id: 'e4', source: 'vig_1', sourcePort: 'color', target: 'out_1', targetPort: 'color' },
    ],
  },
};
