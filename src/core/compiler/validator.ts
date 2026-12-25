import type { CompileDiagnostic, GraphNode, ShaderGraph } from '../types';
import { getNodeDefinition } from '../nodes/registry';
import { canConnect } from './coercion';

export function validateGraph(graph: ShaderGraph): CompileDiagnostic[] {
  const diagnostics: CompileDiagnostic[] = [];
  const nodeMap = new Map<string, GraphNode>();

  for (const node of graph.nodes) {
    if (nodeMap.has(node.id)) {
      diagnostics.push({
        severity: 'error',
        message: `Duplicate node ID "${node.id}".`,
        nodeId: node.id,
      });
      continue;
    }
    nodeMap.set(node.id, node);

    if (!getNodeDefinition(node.type)) {
      diagnostics.push({
        severity: 'error',
        message: `Unknown node type "${node.type}".`,
        nodeId: node.id,
      });
    }
  }

  const outputNodes = graph.nodes.filter((n) => n.type === 'mainOutput');
  if (outputNodes.length === 0) {
    diagnostics.push({
      severity: 'error',
      message: 'Graph is missing a Shader Output (mainOutput) node.',
    });
  } else if (outputNodes.length > 1) {
    for (let i = 1; i < outputNodes.length; i++) {
      diagnostics.push({
        severity: 'warning',
        message: `Multiple Shader Output nodes found; using "${outputNodes[0].id}" and ignoring "${outputNodes[i].id}".`,
        nodeId: outputNodes[i].id,
      });
    }
  }

  const inputOccupied = new Map<string, string>();
  const adjacency = new Map<string, string[]>();
  for (const node of graph.nodes) {
    adjacency.set(node.id, []);
  }

  for (const edge of graph.edges) {
    const srcNode = nodeMap.get(edge.source);
    const dstNode = nodeMap.get(edge.target);

    if (!srcNode) {
      diagnostics.push({
        severity: 'error',
        message: `Edge "${edge.id}" references missing source node "${edge.source}".`,
        edgeId: edge.id,
      });
      continue;
    }
    if (!dstNode) {
      diagnostics.push({
        severity: 'error',
        message: `Edge "${edge.id}" references missing target node "${edge.target}".`,
        edgeId: edge.id,
      });
      continue;
    }
    if (edge.source === edge.target) {
      diagnostics.push({
        severity: 'error',
        message: `Self-referencing cycle detected on node "${edge.source}".`,
        nodeId: edge.source,
        edgeId: edge.id,
      });
      continue;
    }

    const srcDef = getNodeDefinition(srcNode.type);
    const dstDef = getNodeDefinition(dstNode.type);
    if (!srcDef || !dstDef) {
      continue;
    }

    const srcPort = srcDef.outputs.find((p) => p.id === edge.sourcePort);
    const dstPort = dstDef.inputs.find((p) => p.id === edge.targetPort);

    if (!srcPort) {
      diagnostics.push({
        severity: 'error',
        message: `Node "${srcNode.id}" (${srcNode.type}) has no output port "${edge.sourcePort}".`,
        nodeId: srcNode.id,
        edgeId: edge.id,
      });
      continue;
    }
    if (!dstPort) {
      diagnostics.push({
        severity: 'error',
        message: `Node "${dstNode.id}" (${dstNode.type}) has no input port "${edge.targetPort}".`,
        nodeId: dstNode.id,
        edgeId: edge.id,
      });
      continue;
    }
    if (!canConnect(srcPort.type, dstPort.type)) {
      diagnostics.push({
        severity: 'error',
        message: `Incompatible port types on edge "${edge.id}": ${srcPort.type} cannot connect to ${dstPort.type}.`,
        nodeId: dstNode.id,
        edgeId: edge.id,
      });
      continue;
    }

    const inputKey = `${edge.target}::${edge.targetPort}`;
    const existing = inputOccupied.get(inputKey);
    if (existing) {
      diagnostics.push({
        severity: 'error',
        message: `Duplicate connection targeting "${edge.target}.${edge.targetPort}" (already connected by "${existing}").`,
        nodeId: edge.target,
        edgeId: edge.id,
      });
      continue;
    }
    inputOccupied.set(inputKey, edge.id);

    const neighbors = adjacency.get(edge.source);
    if (neighbors) {
      neighbors.push(edge.target);
    }
  }

  // DFS cycle detection reporting exact node ID path.
  const color = new Map<string, 0 | 1 | 2>();
  const stack: string[] = [];
  const reportedCycles = new Set<string>();

  const dfs = (nodeId: string): void => {
    color.set(nodeId, 1);
    stack.push(nodeId);

    const neighbors = adjacency.get(nodeId) ?? [];
    for (const next of neighbors) {
      const state = color.get(next) ?? 0;
      if (state === 1) {
        const idx = stack.indexOf(next);
        const cycle = idx >= 0 ? [...stack.slice(idx), next] : [nodeId, next];
        const sig = [...cycle].sort().join('->');
        if (!reportedCycles.has(sig)) {
          reportedCycles.add(sig);
          diagnostics.push({
            severity: 'error',
            message: `Cycle detected in shader graph: ${cycle.join(' -> ')}.`,
            nodeId: next,
          });
        }
      } else if (state === 0) {
        dfs(next);
      }
    }

    stack.pop();
    color.set(nodeId, 2);
  };

  for (const node of graph.nodes) {
    if ((color.get(node.id) ?? 0) === 0) {
      dfs(node.id);
    }
  }

  return diagnostics;
}
