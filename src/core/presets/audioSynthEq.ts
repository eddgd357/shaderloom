import type { PresetDefinition } from '../types';

export const AUDIO_SYNTH_EQ_PRESET: PresetDefinition = {
  id: 'audio-synthwave-eq',
  name: 'Audio Synthwave EQ',
  category: 'Audio Reactive',
  description:
    'Mirrored neon equalizer bars and glowing waveform ribbon layered with bass-driven pulse energy, chromatic aberration, and vignette.',
  graph: {
    version: 2,
    id: 'preset-audio-synthwave-eq',
    name: 'Audio Synthwave EQ',
    description:
      'Audio-reactive synthwave frequency analyzer with radial lens fringing.',
    nodes: [
      {
        id: 'uv_1',
        type: 'uv',
        position: { x: 0, y: 240 },
        params: {},
      },
      {
        id: 'wave_eq',
        type: 'audioWave',
        position: { x: 270, y: 160 },
        params: {
          bars: 36.0,
          gain: 1.35,
          waveAmp: 0.24,
          lowColor: [0.06, 0.94, 1.0],
          highColor: [1.0, 0.16, 0.72],
        },
      },
      {
        id: 'spec_1',
        type: 'audioSpectrum',
        position: { x: 270, y: 460 },
        params: {
          gain: 1.25,
        },
      },
      {
        id: 'pulse_sub',
        type: 'audioPulse',
        position: { x: 540, y: 360 },
        params: {
          ringCount: 6.0,
          speed: 1.5,
          sharpness: 6.5,
          gain: 1.1,
        },
      },
      {
        id: 'mul_bass',
        type: 'mathOp',
        position: { x: 810, y: 420 },
        params: { op: 'mul' },
      },
      {
        id: 'aura_ramp',
        type: 'colorRamp',
        position: { x: 1080, y: 420 },
        params: {
          interpolation: 'smooth',
          stops: [
            { position: 0.0, color: [0.0, 0.0, 0.0] },
            { position: 0.45, color: [0.46, 0.05, 0.36] },
            { position: 1.0, color: [0.08, 0.76, 1.0] },
          ],
        },
      },
      {
        id: 'blend_1',
        type: 'blendMode',
        position: { x: 1080, y: 180 },
        params: {
          mode: 'add',
          opacity: 0.7,
        },
      },
      {
        id: 'chroma_1',
        type: 'chromaticAberration',
        position: { x: 1350, y: 180 },
        params: {
          strength: 0.011,
          radialFalloff: 1.45,
        },
      },
      {
        id: 'vig_1',
        type: 'vignette',
        position: { x: 1620, y: 180 },
        params: {
          strength: 0.38,
          radius: 0.85,
          softness: 0.45,
        },
      },
      {
        id: 'out_1',
        type: 'mainOutput',
        position: { x: 1890, y: 180 },
        params: {
          toneMap: 'aces',
          exposure: 1.2,
          gamma: 1.0,
        },
      },
    ],
    edges: [
      { id: 'e1', source: 'uv_1', sourcePort: 'uv', target: 'wave_eq', targetPort: 'uv' },
      { id: 'e2', source: 'uv_1', sourcePort: 'uv', target: 'pulse_sub', targetPort: 'uv' },
      { id: 'e3', source: 'pulse_sub', sourcePort: 'ring', target: 'mul_bass', targetPort: 'a' },
      { id: 'e4', source: 'spec_1', sourcePort: 'bass', target: 'mul_bass', targetPort: 'b' },
      { id: 'e5', source: 'mul_bass', sourcePort: 'value', target: 'aura_ramp', targetPort: 't' },
      { id: 'e6', source: 'wave_eq', sourcePort: 'color', target: 'blend_1', targetPort: 'base' },
      { id: 'e7', source: 'aura_ramp', sourcePort: 'color', target: 'blend_1', targetPort: 'top' },
      { id: 'e8', source: 'blend_1', sourcePort: 'color', target: 'chroma_1', targetPort: 'color' },
      { id: 'e9', source: 'chroma_1', sourcePort: 'color', target: 'vig_1', targetPort: 'color' },
      { id: 'e10', source: 'vig_1', sourcePort: 'color', target: 'out_1', targetPort: 'color' },
    ],
  },
};
