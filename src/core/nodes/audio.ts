import type { NodeDefinition } from '../types';

export const AUDIO_NODES: NodeDefinition[] = [
  {
    type: 'audioSpectrum',
    label: 'Audio Spectrum',
    category: 'audio',
    description:
      'Exposes live WebAudio bass, mid, treble, and overall energy bands scaled by gain.',
    inputs: [],
    outputs: [
      { id: 'bass', label: 'Bass', type: 'float' },
      { id: 'mid', label: 'Mid', type: 'float' },
      { id: 'treble', label: 'Treble', type: 'float' },
      { id: 'level', label: 'Level', type: 'float' },
    ],
    params: [
      { id: 'gain', label: 'Gain', type: 'float', defaultValue: 1.25, min: 0.0, max: 4.0, step: 0.05 },
    ],
    emitCode: (ctx) => {
      ctx.markUsesAudio?.();
      const gain = ctx.uniformName('gain');
      const bass = ctx.varName('bass');
      const mid = ctx.varName('mid');
      const treble = ctx.varName('treble');
      const level = ctx.varName('level');
      const code = [
        `float ${bass} = clamp(uAudioBass * ${gain}, 0.0, 2.5);`,
        `float ${mid} = clamp(uAudioMid * ${gain}, 0.0, 2.5);`,
        `float ${treble} = clamp(uAudioTreble * ${gain}, 0.0, 2.5);`,
        `float ${level} = clamp(uAudioLevel * ${gain}, 0.0, 2.5);`,
      ].join('\n');
      return { code, outputs: { bass, mid, treble, level } };
    },
  },
  {
    type: 'audioPulse',
    label: 'Audio Pulse Rings',
    category: 'audio',
    description:
      'Transforms live bass and mid energy into glowing concentric shockwave rings radiating from the center.',
    inputs: [{ id: 'uv', label: 'UV', type: 'vec2' }],
    outputs: [
      { id: 'mask', label: 'Pulse Mask', type: 'float' },
      { id: 'ring', label: 'Ring Edge', type: 'float' },
    ],
    params: [
      { id: 'ringCount', label: 'Ring Count', type: 'float', defaultValue: 8.0, min: 1.0, max: 24.0, step: 0.5 },
      { id: 'speed', label: 'Pulse Speed', type: 'float', defaultValue: 1.8, min: -6.0, max: 6.0, step: 0.1 },
      { id: 'sharpness', label: 'Sharpness', type: 'float', defaultValue: 5.5, min: 1.0, max: 18.0, step: 0.5 },
      { id: 'gain', label: 'Gain', type: 'float', defaultValue: 1.35, min: 0.0, max: 4.0, step: 0.05 },
    ],
    helperKeys: ['constants'],
    emitCode: (ctx) => {
      ctx.markUsesAudio?.();
      const uv = ctx.inputConnected.uv ? ctx.inputs.uv : 'vUv';
      const ringCount = ctx.uniformName('ringCount');
      const speed = ctx.uniformName('speed');
      const sharpness = ctx.uniformName('sharpness');
      const gain = ctx.uniformName('gain');

      const p = ctx.varName('p');
      const r = ctx.varName('r');
      const ang = ctx.varName('ang');
      const wobble = ctx.varName('wobble');
      const wave = ctx.varName('wave');
      const ring = ctx.varName('ring');
      const core = ctx.varName('core');
      const mask = ctx.varName('mask');

      const code = [
        `vec2 ${p} = ((${uv}) - vec2(0.5)) * vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);`,
        `float ${r} = length(${p});`,
        `float ${ang} = (abs(${p}.x) + abs(${p}.y) > 0.00001) ? atan(${p}.y, ${p}.x) : 0.0;`,
        `float ${wobble} = sin(${ang} * 8.0 + uTime * 2.2) * (0.015 + uAudioTreble * 0.045) + sin(${ang} * 4.0 - uTime * 1.4) * (uAudioMid * 0.025);`,
        `float ${wave} = 0.5 + 0.5 * sin((${r} + ${wobble}) * ${ringCount} * SL_TAU - uTime * ${speed} - uAudioBass * 2.8);`,
        `float ${ring} = pow(clamp(${wave}, 0.0, 1.0), max(${sharpness}, 0.5)) * exp(-${r} * 1.35) * (0.42 + uAudioBass * 1.35 + uAudioMid * 0.65) * ${gain};`,
        `float ${core} = exp(-${r} * (4.8 - min(uAudioBass, 1.0) * 1.6)) * (0.38 + uAudioLevel * 1.45) * ${gain};`,
        `float ${mask} = clamp(${ring} + ${core} * 0.85, 0.0, 2.0);`,
        `${ring} = clamp(${ring}, 0.0, 2.0);`,
      ].join('\n');

      return { code, outputs: { mask, ring } };
    },
  },
  {
    type: 'audioWave',
    label: 'Audio Waveform EQ',
    category: 'audio',
    description:
      'Renders a glowing synthwave audio waveform ribbon and mirrored equalizer bars driven by live frequency bands.',
    inputs: [{ id: 'uv', label: 'UV', type: 'vec2' }],
    outputs: [
      { id: 'color', label: 'Color', type: 'vec3' },
      { id: 'mask', label: 'Mask', type: 'float' },
    ],
    params: [
      { id: 'bars', label: 'Bar Count', type: 'float', defaultValue: 32.0, min: 8.0, max: 96.0, step: 1.0 },
      { id: 'gain', label: 'Gain', type: 'float', defaultValue: 1.3, min: 0.0, max: 4.0, step: 0.05 },
      { id: 'waveAmp', label: 'Wave Amp', type: 'float', defaultValue: 0.22, min: 0.0, max: 0.5, step: 0.01 },
      { id: 'lowColor', label: 'Low Color', type: 'color', defaultValue: [0.06, 0.94, 1.0] },
      { id: 'highColor', label: 'High Color', type: 'color', defaultValue: [1.0, 0.16, 0.72] },
    ],
    helperKeys: ['constants', 'hash'],
    emitCode: (ctx) => {
      ctx.markUsesAudio?.();
      const uv = ctx.inputConnected.uv ? ctx.inputs.uv : 'vUv';
      const bars = ctx.uniformName('bars');
      const gain = ctx.uniformName('gain');
      const waveAmp = ctx.uniformName('waveAmp');
      const lowCol = ctx.uniformName('lowColor');
      const highCol = ctx.uniformName('highColor');

      const v = (s: string) => ctx.varName(s);
      const uvp = v('uvp');
      const barCount = v('barCount');
      const bx = v('bx');
      const cell = v('cell');
      const cellU = v('cellU');
      const tSpec = v('tSpec');
      const band = v('band');
      const jitter = v('jitter');
      const barH = v('barH');
      const distY = v('distY');
      const barGap = v('barGap');
      const barMask = v('barMask');
      const waveY = v('waveY');
      const waveGlow = v('waveGlow');
      const gradCol = v('gradCol');
      const bg = v('bg');
      const mask = v('mask');
      const color = v('color');

      const code = [
        `vec2 ${uvp} = clamp(${uv}, vec2(0.0), vec2(1.0));`,
        `float ${barCount} = max(floor(${bars} + 0.5), 4.0);`,
        `float ${bx} = ${uvp}.x * ${barCount};`,
        `float ${cell} = floor(${bx});`,
        `float ${cellU} = fract(${bx});`,
        `float ${tSpec} = (${cell} + 0.5) / ${barCount};`,
        `float ${band} = mix(mix(uAudioBass, uAudioMid, smoothstep(0.0, 0.5, ${tSpec})), uAudioTreble, smoothstep(0.45, 1.0, ${tSpec}));`,
        `float ${jitter} = 0.62 + 0.38 * sin(uTime * (3.5 + sl_hash11(${cell} * 3.17) * 5.0) + ${cell} * 1.9);`,
        `float ${barH} = clamp((0.06 + ${band} * 0.42 * ${jitter}) * ${gain}, 0.02, 0.48);`,
        `float ${distY} = abs(${uvp}.y - 0.5);`,
        `float ${barGap} = smoothstep(0.14, 0.24, ${cellU}) * smoothstep(0.14, 0.24, 1.0 - ${cellU});`,
        `float ${barMask} = (1.0 - smoothstep(${barH} - 0.015, ${barH} + 0.008, ${distY})) * ${barGap};`,
        `float ${barMask}_seg = 0.72 + 0.28 * step(0.28, fract(${distY} * 34.0));`,
        `${barMask} *= ${barMask}_seg;`,
        `float ${waveY} = 0.5 + (sin(${uvp}.x * 16.0 - uTime * 3.4) * (0.28 + uAudioBass * 0.72) + sin(${uvp}.x * 36.0 + uTime * 5.1) * (0.14 + uAudioMid * 0.55) + sin(${uvp}.x * 72.0 - uTime * 7.8) * (0.06 + uAudioTreble * 0.45)) * ${waveAmp} * ${gain};`,
        `float ${waveGlow} = exp(-abs(${uvp}.y - ${waveY}) * 46.0) * (0.85 + uAudioLevel * 0.95);`,
        `vec3 ${gradCol} = mix(${lowCol}, ${highCol}, clamp(${distY} * 2.4 + ${tSpec} * 0.35, 0.0, 1.0));`,
        `vec3 ${bg} = mix(vec3(0.02, 0.025, 0.065), vec3(0.06, 0.02, 0.12), ${uvp}.y) + ${lowCol} * exp(-${distY} * 14.0) * (0.08 + uAudioLevel * 0.18);`,
        `float ${mask} = clamp(${barMask} + ${waveGlow}, 0.0, 1.5);`,
        `vec3 ${color} = ${bg} + ${gradCol} * ${barMask} * (0.85 + ${band} * 0.65) + mix(${lowCol}, vec3(1.0), 0.55) * ${waveGlow};`,
      ].join('\n');

      return { code, outputs: { color, mask } };
    },
  },
];
