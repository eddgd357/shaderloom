import type { NodeDefinition } from '../types';

export const OUTPUT_NODES: NodeDefinition[] = [
  {
    type: 'mainOutput',
    label: 'Shader Output',
    category: 'output',
    description: 'Final frame output with tone mapping, exposure, gamma, and optional PBR material channels.',
    inputs: [
      { id: 'color', label: 'Color', type: 'vec3', defaultValue: [0.0, 0.0, 0.0] },
      { id: 'albedo', label: 'Albedo', type: 'vec3' },
      { id: 'normal', label: 'Normal', type: 'vec3' },
      { id: 'roughness', label: 'Roughness', type: 'float' },
      { id: 'height', label: 'Height', type: 'float' },
    ],
    outputs: [],
    params: [
      {
        id: 'toneMap',
        label: 'Tone Map',
        type: 'select',
        defaultValue: 'aces',
        options: [
          { label: 'None', value: 'none' },
          { label: 'ACES Filmic', value: 'aces' },
          { label: 'Reinhard', value: 'reinhard' },
        ],
      },
      { id: 'exposure', label: 'Exposure', type: 'float', defaultValue: 1.0, min: 0.1, max: 4.0, step: 0.05 },
      { id: 'gamma', label: 'Gamma', type: 'float', defaultValue: 1.0, min: 0.5, max: 3.0, step: 0.05 },
    ],
    helperKeys: ['pbrHelpers'],
  },
];
