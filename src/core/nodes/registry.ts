import type { GraphNode, NodeCategory, NodeDefinition } from '../types';
import { INPUT_NODES } from './inputs';
import { NOISE_NODES } from './noise';
import { SDF_NODES } from './sdf';
import { RAYMARCH_NODES } from './raymarch';
import { MATH_NODES } from './math';
import { CUSTOM_NODES } from './custom';
import { COLOR_NODES } from './color';
import { AUDIO_NODES } from './audio';
import { EFFECT_NODES } from './effects';
import { OUTPUT_NODES } from './output';

const ALL_DEFINITIONS: NodeDefinition[] = [
  ...INPUT_NODES,
  ...NOISE_NODES,
  ...SDF_NODES,
  ...RAYMARCH_NODES,
  ...MATH_NODES,
  ...CUSTOM_NODES,
  ...COLOR_NODES,
  ...AUDIO_NODES,
  ...EFFECT_NODES,
  ...OUTPUT_NODES,
];

export const NODE_REGISTRY: Record<string, NodeDefinition> = Object.fromEntries(
  ALL_DEFINITIONS.map((def) => [def.type, def])
);

export function getNodeDefinition(type: string): NodeDefinition | undefined {
  return NODE_REGISTRY[type];
}

export function listNodesByCategory(category?: NodeCategory): NodeDefinition[] {
  if (!category) {
    return [...ALL_DEFINITIONS];
  }
  return ALL_DEFINITIONS.filter((def) => def.category === category);
}

let nodeSeq = 0;

function cloneDefaultParam(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => {
      if (typeof item === 'object' && item !== null) {
        const obj = item as Record<string, unknown>;
        return Object.fromEntries(
          Object.entries(obj).map(([k, v]) => [k, Array.isArray(v) ? [...v] : v])
        );
      }
      return item;
    });
  }
  return value;
}

export function createDefaultNode(
  type: string,
  position: { x: number; y: number },
  id?: string
): GraphNode {
  const def = getNodeDefinition(type);
  if (!def) {
    throw new Error(`Unknown node type: ${type}`);
  }
  const params: Record<string, unknown> = {};
  for (const param of def.params) {
    params[param.id] = cloneDefaultParam(param.defaultValue);
  }
  nodeSeq += 1;
  return {
    id: id ?? `${type}_${nodeSeq}`,
    type,
    position: { x: position.x, y: position.y },
    params,
  };
}
