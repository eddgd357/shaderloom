import type { PresetDefinition } from '../types';

export const HALFTONE_WAVE_PRESET: PresetDefinition = {
  id: 'halftone-wave',
  name: 'Halftone Wave',
  category: 'Graphic',
  description:
    'Kinetic pop-art wave interference printed through a rotated halftone dot screen with bold retro color stops and subtle vignette.',
  graph: {
    version: 1,
    id: 'preset-halftone-wave',
    name: 'Halftone Wave',
    description:
      'Editorial silkscreen-inspired animated wave pattern using colorized halftone screening.',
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
          strength: 0.14,
          scale: 1.8,
          octaves: 2,
          speed: 0.25,
        },
      },
      {
        id: 'wave_1',
        type: 'wavePattern',
        position: { x: 540, y: 240 },
        params: {
          kind: 'interference',
          frequency: 5.2,
          amplitude: 1.0,
          angle: 14.0,
          speed: 1.85,
        },
      },
      {
        id: 'ramp_1',
        type: 'colorRamp',
        position: { x: 810, y: 240 },
        params: {
          interpolation: 'linear',
          stops: [
            { position: 0.0, color: [0.06, 0.08, 0.24] },
            { position: 0.36, color: [0.95, 0.24, 0.34] },
            { position: 0.7, color: [1.0, 0.76, 0.14] },
            { position: 1.0, color: [0.98, 0.94, 0.82] },
          ],
        },
      },
      {
        id: 'halftone_1',
        type: 'halftone',
        position: { x: 1080, y: 240 },
        params: {
          scale: 38.0,
          angle: 24.0,
          contrast: 1.08,
          colorize: true,
          inkColor: [0.05, 0.06, 0.14],
          paperColor: [0.04, 0.045, 0.1],
        },
      },
      {
        id: 'vig_1',
        type: 'vignette',
        position: { x: 1350, y: 240 },
        params: {
          strength: 0.35,
          radius: 0.86,
          softness: 0.45,
        },
      },
      {
        id: 'out_1',
        type: 'mainOutput',
        position: { x: 1620, y: 240 },
        params: {
          toneMap: 'none',
          exposure: 1.05,
          gamma: 1.0,
        },
      },
    ],
    edges: [
      { id: 'e1', source: 'uv_1', sourcePort: 'uv', target: 'warp_1', targetPort: 'uv' },
      { id: 'e2', source: 'warp_1', sourcePort: 'uv', target: 'wave_1', targetPort: 'uv' },
      { id: 'e3', source: 'wave_1', sourcePort: 'value', target: 'ramp_1', targetPort: 't' },
      { id: 'e4', source: 'ramp_1', sourcePort: 'color', target: 'halftone_1', targetPort: 'color' },
      { id: 'e5', source: 'uv_1', sourcePort: 'uv', target: 'halftone_1', targetPort: 'uv' },
      { id: 'e6', source: 'halftone_1', sourcePort: 'color', target: 'vig_1', targetPort: 'color' },
      { id: 'e7', source: 'vig_1', sourcePort: 'color', target: 'out_1', targetPort: 'color' },
    ],
  },
};
