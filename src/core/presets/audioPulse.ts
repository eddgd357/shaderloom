import type { PresetDefinition } from '../types';

export const AUDIO_PULSE_PRESET: PresetDefinition = {
  id: 'audio-cyber-pulse',
  name: 'Audio Cyber Pulse',
  category: 'Audio Reactive',
  description:
    'Live audio-reactive concentric shockwave rings driven by bass and mid spectrum bands, colored by a neon cosine palette with bloom.',
  graph: {
    version: 2,
    id: 'preset-audio-cyber-pulse',
    name: 'Audio Cyber Pulse',
    description:
      'Pulsing radial energy rings that respond to microphone or synthesizer audio bands.',
    nodes: [
      {
        id: 'uv_1',
        type: 'uv',
        position: { x: 0, y: 200 },
        params: {},
      },
      {
        id: 'spec_1',
        type: 'audioSpectrum',
        position: { x: 0, y: 420 },
        params: {
          gain: 1.35,
        },
      },
      {
        id: 'pulse_1',
        type: 'audioPulse',
        position: { x: 270, y: 200 },
        params: {
          ringCount: 8.5,
          speed: 2.1,
          sharpness: 5.0,
          gain: 1.3,
        },
      },
      {
        id: 'add_phase',
        type: 'mathOp',
        position: { x: 540, y: 340 },
        params: { op: 'add' },
      },
      {
        id: 'pal_1',
        type: 'cosinePalette',
        position: { x: 810, y: 220 },
        params: {
          bias: [0.42, 0.48, 0.65],
          amplitude: [0.5, 0.46, 0.35],
          frequency: [1.0, 1.0, 0.9],
          phase: [0.68, 0.32, 0.08],
          scale: 0.72,
          offset: 0.05,
        },
      },
      {
        id: 'bg_1',
        type: 'constColor',
        position: { x: 810, y: 460 },
        params: {
          color: [0.015, 0.018, 0.06],
        },
      },
      {
        id: 'mix_1',
        type: 'mixLerp',
        position: { x: 1080, y: 260 },
        params: { factor: 0.5 },
      },
      {
        id: 'bloom_1',
        type: 'bloomGlow',
        position: { x: 1350, y: 260 },
        params: {
          threshold: 0.32,
          intensity: 1.05,
          radius: 3.5,
        },
      },
      {
        id: 'out_1',
        type: 'mainOutput',
        position: { x: 1620, y: 260 },
        params: {
          toneMap: 'aces',
          exposure: 1.25,
          gamma: 1.0,
        },
      },
    ],
    edges: [
      { id: 'e1', source: 'uv_1', sourcePort: 'uv', target: 'pulse_1', targetPort: 'uv' },
      { id: 'e2', source: 'pulse_1', sourcePort: 'mask', target: 'add_phase', targetPort: 'a' },
      { id: 'e3', source: 'spec_1', sourcePort: 'mid', target: 'add_phase', targetPort: 'b' },
      { id: 'e4', source: 'add_phase', sourcePort: 'value', target: 'pal_1', targetPort: 't' },
      { id: 'e5', source: 'bg_1', sourcePort: 'color', target: 'mix_1', targetPort: 'a' },
      { id: 'e6', source: 'pal_1', sourcePort: 'color', target: 'mix_1', targetPort: 'b' },
      { id: 'e7', source: 'pulse_1', sourcePort: 'mask', target: 'mix_1', targetPort: 't' },
      { id: 'e8', source: 'mix_1', sourcePort: 'value', target: 'bloom_1', targetPort: 'color' },
      { id: 'e9', source: 'bloom_1', sourcePort: 'color', target: 'out_1', targetPort: 'color' },
    ],
  },
};
