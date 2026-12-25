import type { PresetDefinition } from '../types';

export const CYBER_CRT_PRESET: PresetDefinition = {
  id: 'neon-cyber-crt',
  name: 'Neon Cyber CRT',
  category: 'Retro',
  description:
    'Synthwave sunset sun and glowing horizon grid fed through multi-pass chromatic aberration and a curved phosphor CRT monitor.',
  graph: {
    version: 1,
    id: 'preset-neon-cyber-crt',
    name: 'Neon Cyber CRT',
    description:
      'Outrun horizon aesthetic with RGB lens fringing, scanlines, barrel curvature, and phosphor triad grille.',
    nodes: [
      {
        id: 'uv_1',
        type: 'uv',
        position: { x: 0, y: 260 },
        params: {},
      },
      {
        id: 'sun_sdf',
        type: 'sdfCircle',
        position: { x: 270, y: 60 },
        params: {
          center: [0.5, 0.56],
          radius: 0.25,
          aspectCorrect: true,
        },
      },
      {
        id: 'sun_render',
        type: 'sdfRender',
        position: { x: 540, y: 60 },
        params: {
          fill: [1.0, 0.44, 0.14],
          strokeColor: [1.0, 0.18, 0.72],
          background: [0.04, 0.012, 0.12],
          strokeWidth: 0.014,
          glowWidth: 0.16,
          glowIntensity: 1.25,
          softness: 0.004,
          repeatRings: 0.0,
        },
      },
      {
        id: 'wave_h',
        type: 'wavePattern',
        position: { x: 270, y: 260 },
        params: {
          kind: 'sine',
          frequency: 20.0,
          amplitude: 1.0,
          angle: 90.0,
          speed: 2.6,
        },
      },
      {
        id: 'wave_d',
        type: 'wavePattern',
        position: { x: 270, y: 440 },
        params: {
          kind: 'diamond',
          frequency: 11.0,
          amplitude: 1.0,
          angle: 0.0,
          speed: 1.7,
        },
      },
      {
        id: 'split_uv',
        type: 'vecSplit',
        position: { x: 270, y: 620 },
        params: {},
      },
      {
        id: 'grid_max',
        type: 'mathOp',
        position: { x: 540, y: 320 },
        params: { op: 'max' },
      },
      {
        id: 'horizon_mask',
        type: 'smoothstepNode',
        position: { x: 540, y: 620 },
        params: {
          edge0: 0.48,
          edge1: 0.14,
        },
      },
      {
        id: 'grid_sharp',
        type: 'smoothstepNode',
        position: { x: 810, y: 300 },
        params: {
          edge0: 0.76,
          edge1: 0.99,
        },
      },
      {
        id: 'grid_mask',
        type: 'mathOp',
        position: { x: 810, y: 480 },
        params: { op: 'mul' },
      },
      {
        id: 'grid_col',
        type: 'colorRamp',
        position: { x: 1080, y: 420 },
        params: {
          interpolation: 'linear',
          stops: [
            { position: 0.0, color: [0.02, 0.01, 0.08] },
            { position: 0.45, color: [0.95, 0.12, 0.74] },
            { position: 1.0, color: [0.12, 0.96, 1.0] },
          ],
        },
      },
      {
        id: 'blend_1',
        type: 'blendMode',
        position: { x: 1080, y: 160 },
        params: {
          mode: 'screen',
          opacity: 0.95,
        },
      },
      {
        id: 'chroma_1',
        type: 'chromaticAberration',
        position: { x: 1350, y: 160 },
        params: {
          strength: 0.012,
          radialFalloff: 1.35,
        },
      },
      {
        id: 'crt_1',
        type: 'crtEffect',
        position: { x: 1620, y: 160 },
        params: {
          curvature: 0.15,
          scanlineIntensity: 0.3,
          scanlineCount: 230.0,
          grilleStrength: 0.16,
          vignette: 0.36,
          flicker: 0.03,
        },
      },
      {
        id: 'out_1',
        type: 'mainOutput',
        position: { x: 1890, y: 160 },
        params: {
          toneMap: 'aces',
          exposure: 1.25,
          gamma: 1.0,
        },
      },
    ],
    edges: [
      { id: 'e1', source: 'uv_1', sourcePort: 'uv', target: 'sun_sdf', targetPort: 'uv' },
      { id: 'e2', source: 'sun_sdf', sourcePort: 'dist', target: 'sun_render', targetPort: 'dist' },
      { id: 'e3', source: 'uv_1', sourcePort: 'uv', target: 'wave_h', targetPort: 'uv' },
      { id: 'e4', source: 'uv_1', sourcePort: 'uv', target: 'wave_d', targetPort: 'uv' },
      { id: 'e5', source: 'uv_1', sourcePort: 'uv', target: 'split_uv', targetPort: 'v' },
      { id: 'e6', source: 'wave_h', sourcePort: 'value', target: 'grid_max', targetPort: 'a' },
      { id: 'e7', source: 'wave_d', sourcePort: 'value', target: 'grid_max', targetPort: 'b' },
      { id: 'e8', source: 'split_uv', sourcePort: 'y', target: 'horizon_mask', targetPort: 'x' },
      { id: 'e9', source: 'grid_max', sourcePort: 'value', target: 'grid_sharp', targetPort: 'x' },
      { id: 'e10', source: 'grid_sharp', sourcePort: 'value', target: 'grid_mask', targetPort: 'a' },
      { id: 'e11', source: 'horizon_mask', sourcePort: 'value', target: 'grid_mask', targetPort: 'b' },
      { id: 'e12', source: 'grid_mask', sourcePort: 'value', target: 'grid_col', targetPort: 't' },
      { id: 'e13', source: 'sun_render', sourcePort: 'color', target: 'blend_1', targetPort: 'base' },
      { id: 'e14', source: 'grid_col', sourcePort: 'color', target: 'blend_1', targetPort: 'top' },
      { id: 'e15', source: 'blend_1', sourcePort: 'color', target: 'chroma_1', targetPort: 'color' },
      { id: 'e16', source: 'chroma_1', sourcePort: 'color', target: 'crt_1', targetPort: 'color' },
      { id: 'e17', source: 'crt_1', sourcePort: 'color', target: 'out_1', targetPort: 'color' },
    ],
  },
};
