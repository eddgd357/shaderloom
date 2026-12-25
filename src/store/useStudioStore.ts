import { create } from 'zustand';
import type {
  AudioBands,
  CompileDiagnostic,
  CompileResult,
  CompileTarget,
  EnvironmentPreset,
  GraphEdge,
  GraphNode,
  NodeGroup,
  PbrChannel,
  PreviewMode,
  ShaderGraph,
  TelemetryStats,
} from '@/core/types';
import { getNodeDefinition, createDefaultNode } from '@/core/nodes/registry';
import { canConnect } from '@/core/compiler/coercion';
import { compileGraph } from '@/core/compiler/glslCompiler';
import {
  type HistoryState,
  createHistory,
  pushHistory,
  undoHistory,
  redoHistory,
  canUndo,
  canRedo,
} from '@/core/history';
import {
  serializeGraph,
  encodeGraphToHash,
  decodeGraphFromHash,
} from '@/core/serialization';
import { DEFAULT_PRESET_ID, getPresetById, PRESETS } from '@/core/presets';

export type ToastKind = 'info' | 'success' | 'warning' | 'error';

export interface ToastItem {
  id: string;
  message: string;
  kind: ToastKind;
}

export interface ViewportState {
  x: number;
  y: number;
  zoom: number;
}

export type AspectMode = 'fill' | '1:1' | '16:9';
export type InspectorTab = 'params' | 'code' | 'diagnostics';

const NODE_WIDTH = 228;
const NODE_EST_HEIGHT = 156;
const GROUP_COLORS = ['#38bdf8', '#a78bfa', '#34d399', '#fbbf24', '#fb7185', '#22d3ee'];
const EMPTY_AUDIO_BANDS: AudioBands = {
  bass: 0,
  mid: 0,
  treble: 0,
  level: 0,
  bins: new Array(12).fill(0),
};

let toastCounter = 0;
let edgeCounter = 0;
let lastParamEditKey = '';
let lastParamEditTime = 0;

function makeId(prefix: string): string {
  edgeCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${edgeCounter.toString(36)}`;
}

function cloneGraph(graph: ShaderGraph): ShaderGraph {
  return {
    ...graph,
    nodes: graph.nodes.map((n) => ({
      ...n,
      position: { x: n.position.x, y: n.position.y },
      params: structuredClone(n.params),
    })),
    edges: graph.edges.map((e) => ({ ...e })),
    groups: graph.groups ? graph.groups.map((g) => ({ ...g })) : undefined,
  };
}

function computeCompile(graph: ShaderGraph, target: CompileTarget): CompileResult {
  return compileGraph(graph, target);
}

function computeFitViewport(
  graph: ShaderGraph,
  canvasWidth: number,
  canvasHeight: number
): ViewportState {
  if (graph.nodes.length === 0 || canvasWidth <= 0 || canvasHeight <= 0) {
    return { x: canvasWidth * 0.5, y: canvasHeight * 0.5, zoom: 1 };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const node of graph.nodes) {
    minX = Math.min(minX, node.position.x);
    minY = Math.min(minY, node.position.y);
    maxX = Math.max(maxX, node.position.x + NODE_WIDTH);
    maxY = Math.max(maxY, node.position.y + NODE_EST_HEIGHT);
  }

  const padding = 72;
  const contentW = Math.max(100, maxX - minX);
  const contentH = Math.max(100, maxY - minY);
  const zoomX = (canvasWidth - padding * 2) / contentW;
  const zoomY = (canvasHeight - padding * 2) / contentH;
  const zoom = Math.max(0.25, Math.min(1.25, Math.min(zoomX, zoomY)));

  const centerX = (minX + maxX) * 0.5;
  const centerY = (minY + maxY) * 0.5;

  return {
    x: canvasWidth * 0.5 - centerX * zoom,
    y: canvasHeight * 0.5 - centerY * zoom,
    zoom,
  };
}

function computeAutoLayout(graph: ShaderGraph): ShaderGraph {
  const nodeMap = new Map<string, GraphNode>();
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();
  const reverseAdj = new Map<string, string[]>();

  for (const n of graph.nodes) {
    nodeMap.set(n.id, n);
    inDegree.set(n.id, 0);
    adj.set(n.id, []);
    reverseAdj.set(n.id, []);
  }

  for (const e of graph.edges) {
    if (!nodeMap.has(e.source) || !nodeMap.has(e.target)) continue;
    adj.get(e.source)!.push(e.target);
    reverseAdj.get(e.target)!.push(e.source);
    inDegree.set(e.target, (inDegree.get(e.target) ?? 0) + 1);
  }

  // Kahn topological layering (longest path from sources)
  const level = new Map<string, number>();
  const queue: string[] = [];
  for (const n of graph.nodes) {
    level.set(n.id, 0);
    if ((inDegree.get(n.id) ?? 0) === 0) {
      queue.push(n.id);
    }
  }

  const visited = new Set<string>();
  while (queue.length > 0) {
    const id = queue.shift()!;
    visited.add(id);
    const curLevel = level.get(id) ?? 0;
    for (const next of adj.get(id) ?? []) {
      const nextLvl = Math.max(level.get(next) ?? 0, curLevel + 1);
      level.set(next, nextLvl);
      const deg = (inDegree.get(next) ?? 1) - 1;
      inDegree.set(next, deg);
      if (deg === 0) {
        queue.push(next);
      }
    }
  }

  // Any remaining nodes (in cycles) stay at max+1
  for (const n of graph.nodes) {
    if (!visited.has(n.id)) {
      const maxParent = (reverseAdj.get(n.id) ?? []).reduce(
        (acc, p) => Math.max(acc, level.get(p) ?? 0),
        0
      );
      level.set(n.id, maxParent + 1);
    }
  }

  // Push output nodes to the rightmost column
  let maxLevel = 0;
  for (const lvl of level.values()) {
    if (lvl > maxLevel) maxLevel = lvl;
  }
  for (const n of graph.nodes) {
    const def = getNodeDefinition(n.type);
    if (def?.category === 'output') {
      level.set(n.id, Math.max(level.get(n.id) ?? 0, maxLevel));
    }
  }

  const columns = new Map<number, GraphNode[]>();
  for (const n of graph.nodes) {
    const col = level.get(n.id) ?? 0;
    if (!columns.has(col)) columns.set(col, []);
    columns.get(col)!.push(n);
  }

  const sortedCols = Array.from(columns.keys()).sort((a, b) => a - b);
  const colGap = 310;
  const rowGap = 200;
  const positioned = new Map<string, { x: number; y: number }>();

  for (let cIdx = 0; cIdx < sortedCols.length; cIdx += 1) {
    const colNodes = columns.get(sortedCols[cIdx])!;
    // Sort nodes within column by average vertical center of upstream nodes for fewer crossings
    colNodes.sort((a, b) => {
      const avgY = (id: string) => {
        const parents = reverseAdj.get(id) ?? [];
        const ys = parents
          .map((p) => positioned.get(p)?.y)
          .filter((v): v is number => v !== undefined);
        if (ys.length === 0) return nodeMap.get(id)?.position.y ?? 0;
        return ys.reduce((s, v) => s + v, 0) / ys.length;
      };
      return avgY(a.id) - avgY(b.id);
    });

    const totalH = (colNodes.length - 1) * rowGap;
    const startY = 120 - totalH * 0.5;
    colNodes.forEach((n, rIdx) => {
      positioned.set(n.id, {
        x: 100 + cIdx * colGap,
        y: Math.round(startY + rIdx * rowGap),
      });
    });
  }

  return {
    ...graph,
    nodes: graph.nodes.map((n) => ({
      ...n,
      position: positioned.get(n.id) ?? n.position,
    })),
  };
}

function getInitialBoot(): { graph: ShaderGraph; presetId: string | null } {
  try {
    if (typeof window !== 'undefined' && window.location.hash) {
      const decoded = decodeGraphFromHash(window.location.hash);
      if (decoded) {
        return { graph: cloneGraph(decoded), presetId: null };
      }
    }
  } catch {
    // Ignore malformed hash and fall back to default preset
  }

  const preset = getPresetById(DEFAULT_PRESET_ID) ?? PRESETS[0];
  if (preset) {
    return { graph: cloneGraph(preset.graph), presetId: preset.id };
  }

  const fallbackOut = createDefaultNode('mainOutput', { x: 420, y: 120 });
  return {
    graph: {
      version: 1,
      id: 'untitled',
      name: 'Untitled Shader',
      nodes: [fallbackOut],
      edges: [],
    },
    presetId: null,
  };
}

const initialBoot = getInitialBoot();
const initialCompile = computeCompile(initialBoot.graph, 'webgl2');

export interface StudioState {
  graph: ShaderGraph;
  history: HistoryState<ShaderGraph>;
  selectedNodeIds: string[];
  selectedEdgeId: string | null;
  viewport: ViewportState;
  compileResult: CompileResult;
  shadertoySource: string;
  runtimeDiagnostics: CompileDiagnostic[];
  telemetry: TelemetryStats;
  activeChannel: PbrChannel;
  activePresetId: string | null;
  isPlaying: boolean;
  aspectMode: AspectMode;
  inspectorTab: InspectorTab;
  codeTarget: CompileTarget;
  paletteOpen: boolean;
  palettePos: { x: number; y: number } | null;
  exportOpen: boolean;
  shortcutsOpen: boolean;
  toasts: ToastItem[];
  pendingFocusNodeId: string | null;
  uploadedImages: Record<string, { name: string; dataUrl: string }>;
  contextLost: boolean;
  canvasSize: { width: number; height: number };

  // v2.0 Studio state
  previewMode: PreviewMode;
  environment: EnvironmentPreset;
  autoRotate: boolean;
  displacementScale: number;
  audioMode: 'off' | 'synth' | 'mic';
  audioBands: AudioBands;
  thumbnailsEnabled: boolean;
  nodeThumbnails: Record<string, string>;
  galleryOpen: boolean;

  // Actions
  loadPreset: (id: string) => void;
  importGraph: (graph: ShaderGraph, label?: string) => void;
  addNode: (type: string, position?: { x: number; y: number }) => string | null;
  deleteSelected: () => void;
  duplicateSelected: () => void;
  moveNodes: (
    updates: Array<{ id: string; position: { x: number; y: number } }>,
    commitHistory: boolean
  ) => void;
  selectNodes: (ids: string[], additive?: boolean) => void;
  selectEdge: (id: string | null) => void;
  connectPorts: (
    source: string,
    sourcePort: string,
    target: string,
    targetPort: string
  ) => boolean;
  deleteEdge: (id: string) => void;
  updateNodeParam: (nodeId: string, paramId: string, value: unknown) => void;
  renameNode: (nodeId: string, label: string) => void;
  undo: () => void;
  redo: () => void;
  canUndoNow: () => boolean;
  canRedoNow: () => boolean;
  setViewport: (v: ViewportState) => void;
  setCanvasSize: (width: number, height: number) => void;
  fitView: (canvasWidth?: number, canvasHeight?: number) => void;
  autoLayout: () => void;
  focusNode: (nodeId: string) => void;
  clearPendingFocus: () => void;
  setActiveChannel: (ch: PbrChannel) => void;
  setPlaying: (p: boolean) => void;
  setAspectMode: (m: AspectMode) => void;
  setInspectorTab: (t: InspectorTab) => void;
  setCodeTarget: (t: CompileTarget) => void;
  openPalette: (pos?: { x: number; y: number } | null) => void;
  closePalette: () => void;
  setExportOpen: (o: boolean) => void;
  setShortcutsOpen: (o: boolean) => void;
  shareLink: () => Promise<void>;
  setRuntimeDiagnostics: (d: CompileDiagnostic[]) => void;
  setTelemetry: (t: TelemetryStats) => void;
  setContextLost: (l: boolean) => void;
  addToast: (message: string, kind?: ToastKind) => void;
  removeToast: (id: string) => void;
  registerImage: (nodeId: string, name: string, dataUrl: string) => void;
  clearImage: (nodeId: string) => void;
  refreshShadertoySource: () => string;
  getSerializedGraph: () => string;

  // v2.0 Studio actions
  setPreviewMode: (m: PreviewMode) => void;
  setEnvironment: (e: EnvironmentPreset) => void;
  setAutoRotate: (b: boolean) => void;
  setDisplacementScale: (n: number) => void;
  setAudioMode: (m: 'off' | 'synth' | 'mic') => void;
  setAudioBands: (b: AudioBands) => void;
  setThumbnailsEnabled: (b: boolean) => void;
  setNodeThumbnails: (map: Record<string, string>) => void;
  setGalleryOpen: (o: boolean) => void;
  createGroupFromSelection: () => void;
  updateGroup: (id: string, patch: Partial<Omit<NodeGroup, 'id'>>) => void;
  deleteGroup: (id: string) => void;
  moveGroup: (
    id: string,
    dx: number,
    dy: number,
    containedNodeIds?: string[],
    commitHistory?: boolean
  ) => void;
}

export const useStudioStore = create<StudioState>((set, get) => ({
  graph: initialBoot.graph,
  history: createHistory<ShaderGraph>(initialBoot.graph),
  selectedNodeIds: initialBoot.graph.nodes.length > 0 ? [initialBoot.graph.nodes[initialBoot.graph.nodes.length - 1].id] : [],
  selectedEdgeId: null,
  viewport: { x: 80, y: 180, zoom: 0.9 },
  compileResult: initialCompile,
  shadertoySource: '',
  runtimeDiagnostics: [],
  telemetry: { fps: 0, frameMs: 0, width: 0, height: 0 },
  activeChannel: 'final',
  activePresetId: initialBoot.presetId,
  isPlaying: true,
  aspectMode: 'fill',
  inspectorTab: 'params',
  codeTarget: 'webgl2',
  paletteOpen: false,
  palettePos: null,
  exportOpen: false,
  shortcutsOpen: false,
  toasts: [],
  pendingFocusNodeId: null,
  uploadedImages: {},
  contextLost: false,
  canvasSize: { width: 840, height: 740 },
  previewMode: '2d',
  environment: 'studio',
  autoRotate: true,
  displacementScale: 0.08,
  audioMode: 'off',
  audioBands: EMPTY_AUDIO_BANDS,
  thumbnailsEnabled: true,
  nodeThumbnails: {},
  galleryOpen: false,

  loadPreset: (id) => {
    const preset = getPresetById(id);
    if (!preset) {
      get().addToast(`Preset "${id}" was not found.`, 'error');
      return;
    }
    const nextGraph = cloneGraph(preset.graph);
    const compileResult = computeCompile(nextGraph, 'webgl2');
    const { canvasSize, codeTarget } = get();
    const nextShadertoy =
      codeTarget === 'shadertoy' ? computeCompile(nextGraph, 'shadertoy').combinedSource : '';
    const viewport = computeFitViewport(nextGraph, canvasSize.width, canvasSize.height);

    lastParamEditKey = '';
    set({
      graph: nextGraph,
      history: createHistory<ShaderGraph>(nextGraph),
      compileResult,
      shadertoySource: nextShadertoy,
      runtimeDiagnostics: [],
      selectedNodeIds: [],
      selectedEdgeId: null,
      activePresetId: preset.id,
      activeChannel: 'final',
      viewport,
      uploadedImages: {},
      nodeThumbnails: {},
    });
    get().addToast(`Loaded preset: ${preset.name}`, 'info');
  },

  importGraph: (rawGraph, label) => {
    const nextGraph = cloneGraph(rawGraph);
    const compileResult = computeCompile(nextGraph, 'webgl2');
    const { canvasSize, codeTarget } = get();
    const nextShadertoy =
      codeTarget === 'shadertoy' ? computeCompile(nextGraph, 'shadertoy').combinedSource : '';
    const viewport = computeFitViewport(nextGraph, canvasSize.width, canvasSize.height);

    lastParamEditKey = '';
    set({
      graph: nextGraph,
      history: createHistory<ShaderGraph>(nextGraph),
      compileResult,
      shadertoySource: nextShadertoy,
      runtimeDiagnostics: [],
      selectedNodeIds: [],
      selectedEdgeId: null,
      activePresetId: null,
      activeChannel: 'final',
      viewport,
      nodeThumbnails: {},
    });
    get().addToast(`Imported graph: ${label ?? nextGraph.name}`, 'success');
  },

  addNode: (type, position) => {
    const def = getNodeDefinition(type);
    if (!def) {
      get().addToast(`Unknown node type: ${type}`, 'error');
      return null;
    }
    const { graph, viewport, canvasSize, history, codeTarget } = get();
    const targetPos = position ?? {
      x: Math.round((canvasSize.width * 0.5 - viewport.x) / viewport.zoom - NODE_WIDTH * 0.5),
      y: Math.round((canvasSize.height * 0.5 - viewport.y) / viewport.zoom - NODE_EST_HEIGHT * 0.5),
    };

    const node = createDefaultNode(type, targetPos);
    const nextGraph: ShaderGraph = {
      ...graph,
      nodes: [...graph.nodes, node],
    };
    const compileResult = computeCompile(nextGraph, 'webgl2');
    const nextShadertoy =
      codeTarget === 'shadertoy' ? computeCompile(nextGraph, 'shadertoy').combinedSource : '';

    lastParamEditKey = '';
    set({
      graph: nextGraph,
      history: pushHistory(history, nextGraph),
      compileResult,
      shadertoySource: nextShadertoy,
      selectedNodeIds: [node.id],
      selectedEdgeId: null,
      activePresetId: null,
    });
    return node.id;
  },

  deleteSelected: () => {
    const { graph, selectedNodeIds, selectedEdgeId, history, codeTarget } = get();
    if (selectedNodeIds.length === 0 && !selectedEdgeId) return;

    const removeSet = new Set(selectedNodeIds);
    const nextNodes = graph.nodes.filter((n) => !removeSet.has(n.id));
    const nextEdges = graph.edges.filter(
      (e) =>
        e.id !== selectedEdgeId &&
        !removeSet.has(e.source) &&
        !removeSet.has(e.target)
    );

    if (nextNodes.length === graph.nodes.length && nextEdges.length === graph.edges.length) {
      return;
    }

    const nextGraph: ShaderGraph = {
      ...graph,
      nodes: nextNodes,
      edges: nextEdges,
    };
    const compileResult = computeCompile(nextGraph, 'webgl2');
    const nextShadertoy =
      codeTarget === 'shadertoy' ? computeCompile(nextGraph, 'shadertoy').combinedSource : '';

    const activeChannel = get().activeChannel;
    const keepChannel =
      activeChannel === 'final' || compileResult.pbrOutputs[activeChannel] !== undefined
        ? activeChannel
        : 'final';

    lastParamEditKey = '';
    set({
      graph: nextGraph,
      history: pushHistory(history, nextGraph),
      compileResult,
      shadertoySource: nextShadertoy,
      selectedNodeIds: [],
      selectedEdgeId: null,
      activeChannel: keepChannel,
      activePresetId: null,
    });
  },

  duplicateSelected: () => {
    const { graph, selectedNodeIds, history, codeTarget } = get();
    if (selectedNodeIds.length === 0) return;

    const selectedSet = new Set(selectedNodeIds);
    const idMap = new Map<string, string>();
    const newNodes: GraphNode[] = [];

    for (const node of graph.nodes) {
      if (!selectedSet.has(node.id)) continue;
      const newId = makeId(node.type);
      idMap.set(node.id, newId);
      newNodes.push({
        ...node,
        id: newId,
        position: { x: node.position.x + 36, y: node.position.y + 36 },
        params: structuredClone(node.params),
      });
    }

    const newEdges: GraphEdge[] = [];
    for (const edge of graph.edges) {
      const mappedSource = idMap.get(edge.source);
      const mappedTarget = idMap.get(edge.target);
      if (mappedSource && mappedTarget) {
        newEdges.push({
          id: makeId('edge'),
          source: mappedSource,
          sourcePort: edge.sourcePort,
          target: mappedTarget,
          targetPort: edge.targetPort,
        });
      }
    }

    const nextGraph: ShaderGraph = {
      ...graph,
      nodes: [...graph.nodes, ...newNodes],
      edges: [...graph.edges, ...newEdges],
    };
    const compileResult = computeCompile(nextGraph, 'webgl2');
    const nextShadertoy =
      codeTarget === 'shadertoy' ? computeCompile(nextGraph, 'shadertoy').combinedSource : '';

    lastParamEditKey = '';
    set({
      graph: nextGraph,
      history: pushHistory(history, nextGraph),
      compileResult,
      shadertoySource: nextShadertoy,
      selectedNodeIds: newNodes.map((n) => n.id),
      selectedEdgeId: null,
      activePresetId: null,
    });
    get().addToast(
      `Duplicated ${newNodes.length} node${newNodes.length === 1 ? '' : 's'}`,
      'info'
    );
  },

  moveNodes: (updates, commitHistory) => {
    const { graph, history } = get();
    if (updates.length === 0) {
      if (commitHistory) {
        set({ history: pushHistory(history, graph) });
      }
      return;
    }
    const updateMap = new Map(updates.map((u) => [u.id, u.position]));
    const nextNodes = graph.nodes.map((n) => {
      const pos = updateMap.get(n.id);
      return pos ? { ...n, position: { x: pos.x, y: pos.y } } : n;
    });
    const nextGraph: ShaderGraph = { ...graph, nodes: nextNodes };
    set({
      graph: nextGraph,
      history: commitHistory ? pushHistory(history, nextGraph) : history,
    });
  },

  selectNodes: (ids, additive = false) => {
    if (!additive) {
      set({ selectedNodeIds: ids, selectedEdgeId: null });
      return;
    }
    const current = new Set(get().selectedNodeIds);
    for (const id of ids) {
      if (current.has(id)) {
        current.delete(id);
      } else {
        current.add(id);
      }
    }
    set({ selectedNodeIds: Array.from(current), selectedEdgeId: null });
  },

  selectEdge: (id) => {
    set({
      selectedEdgeId: id,
      selectedNodeIds: id ? [] : get().selectedNodeIds,
    });
  },

  connectPorts: (source, sourcePort, target, targetPort) => {
    const { graph, history, codeTarget } = get();
    if (source === target) {
      get().addToast('Cannot connect a node to itself.', 'warning');
      return false;
    }

    const srcNode = graph.nodes.find((n) => n.id === source);
    const dstNode = graph.nodes.find((n) => n.id === target);
    if (!srcNode || !dstNode) return false;

    const srcDef = getNodeDefinition(srcNode.type);
    const dstDef = getNodeDefinition(dstNode.type);
    const srcPortSpec = srcDef?.outputs.find((p) => p.id === sourcePort);
    const dstPortSpec = dstDef?.inputs.find((p) => p.id === targetPort);

    if (!srcPortSpec || !dstPortSpec) {
      get().addToast('Invalid port connection.', 'error');
      return false;
    }

    if (!canConnect(srcPortSpec.type, dstPortSpec.type)) {
      get().addToast(
        `Incompatible connection: ${srcPortSpec.type} cannot connect to ${dstPortSpec.type}.`,
        'warning'
      );
      return false;
    }

    // Check if an identical edge already exists
    const duplicate = graph.edges.some(
      (e) =>
        e.source === source &&
        e.sourcePort === sourcePort &&
        e.target === target &&
        e.targetPort === targetPort
    );
    if (duplicate) return true;

    // Replace existing wire on target port
    const filteredEdges = graph.edges.filter(
      (e) => !(e.target === target && e.targetPort === targetPort)
    );
    const newEdge: GraphEdge = {
      id: makeId('edge'),
      source,
      sourcePort,
      target,
      targetPort,
    };

    const nextGraph: ShaderGraph = {
      ...graph,
      edges: [...filteredEdges, newEdge],
    };
    const compileResult = computeCompile(nextGraph, 'webgl2');
    const nextShadertoy =
      codeTarget === 'shadertoy' ? computeCompile(nextGraph, 'shadertoy').combinedSource : '';

    lastParamEditKey = '';
    set({
      graph: nextGraph,
      history: pushHistory(history, nextGraph),
      compileResult,
      shadertoySource: nextShadertoy,
      selectedEdgeId: newEdge.id,
      activePresetId: null,
    });
    return true;
  },

  deleteEdge: (id) => {
    const { graph, history, codeTarget, selectedEdgeId } = get();
    const nextEdges = graph.edges.filter((e) => e.id !== id);
    if (nextEdges.length === graph.edges.length) return;

    const nextGraph: ShaderGraph = {
      ...graph,
      edges: nextEdges,
    };
    const compileResult = computeCompile(nextGraph, 'webgl2');
    const nextShadertoy =
      codeTarget === 'shadertoy' ? computeCompile(nextGraph, 'shadertoy').combinedSource : '';

    const activeChannel = get().activeChannel;
    const keepChannel =
      activeChannel === 'final' || compileResult.pbrOutputs[activeChannel] !== undefined
        ? activeChannel
        : 'final';

    lastParamEditKey = '';
    set({
      graph: nextGraph,
      history: pushHistory(history, nextGraph),
      compileResult,
      shadertoySource: nextShadertoy,
      selectedEdgeId: selectedEdgeId === id ? null : selectedEdgeId,
      activeChannel: keepChannel,
      activePresetId: null,
    });
  },

  updateNodeParam: (nodeId, paramId, value) => {
    const { graph, history, codeTarget } = get();
    const nextNodes = graph.nodes.map((n) =>
      n.id === nodeId
        ? {
            ...n,
            params: {
              ...n.params,
              [paramId]: value,
            },
          }
        : n
    );
    const nextGraph: ShaderGraph = { ...graph, nodes: nextNodes };
    const compileResult = computeCompile(nextGraph, 'webgl2');
    const nextShadertoy =
      codeTarget === 'shadertoy' ? computeCompile(nextGraph, 'shadertoy').combinedSource : '';

    const now = Date.now();
    const editKey = `${nodeId}:${paramId}`;
    const shouldPush = editKey !== lastParamEditKey || now - lastParamEditTime > 450;
    lastParamEditKey = editKey;
    lastParamEditTime = now;

    set({
      graph: nextGraph,
      history: shouldPush ? pushHistory(history, nextGraph) : history,
      compileResult,
      shadertoySource: nextShadertoy,
      activePresetId: null,
    });
  },

  renameNode: (nodeId, label) => {
    const { graph, history } = get();
    const trimmed = label.trim();
    const nextNodes = graph.nodes.map((n) =>
      n.id === nodeId ? { ...n, label: trimmed || undefined } : n
    );
    const nextGraph: ShaderGraph = { ...graph, nodes: nextNodes };
    set({
      graph: nextGraph,
      history: pushHistory(history, nextGraph),
    });
  },

  undo: () => {
    const { history, codeTarget } = get();
    if (!canUndo(history)) return;
    const nextHistory = undoHistory(history);
    const nextGraph = cloneGraph(nextHistory.present);
    const compileResult = computeCompile(nextGraph, 'webgl2');
    const nextShadertoy =
      codeTarget === 'shadertoy' ? computeCompile(nextGraph, 'shadertoy').combinedSource : '';

    lastParamEditKey = '';
    set({
      graph: nextGraph,
      history: nextHistory,
      compileResult,
      shadertoySource: nextShadertoy,
      selectedEdgeId: null,
      activePresetId: null,
    });
    get().addToast('Undid last change', 'info');
  },

  redo: () => {
    const { history, codeTarget } = get();
    if (!canRedo(history)) return;
    const nextHistory = redoHistory(history);
    const nextGraph = cloneGraph(nextHistory.present);
    const compileResult = computeCompile(nextGraph, 'webgl2');
    const nextShadertoy =
      codeTarget === 'shadertoy' ? computeCompile(nextGraph, 'shadertoy').combinedSource : '';

    lastParamEditKey = '';
    set({
      graph: nextGraph,
      history: nextHistory,
      compileResult,
      shadertoySource: nextShadertoy,
      selectedEdgeId: null,
      activePresetId: null,
    });
    get().addToast('Redid change', 'info');
  },

  canUndoNow: () => canUndo(get().history),
  canRedoNow: () => canRedo(get().history),

  setViewport: (viewport) => set({ viewport }),

  setCanvasSize: (width, height) => {
    set({ canvasSize: { width, height } });
  },

  fitView: (canvasWidth, canvasHeight) => {
    const { graph, canvasSize } = get();
    const w = canvasWidth ?? canvasSize.width;
    const h = canvasHeight ?? canvasSize.height;
    set({ viewport: computeFitViewport(graph, w, h) });
  },

  autoLayout: () => {
    const { graph, history, canvasSize } = get();
    const nextGraph = computeAutoLayout(graph);
    const viewport = computeFitViewport(nextGraph, canvasSize.width, canvasSize.height);
    lastParamEditKey = '';
    set({
      graph: nextGraph,
      history: pushHistory(history, nextGraph),
      viewport,
    });
    get().addToast('Graph layout organized', 'info');
  },

  focusNode: (nodeId) => {
    const { graph, canvasSize } = get();
    const node = graph.nodes.find((n) => n.id === nodeId);
    if (!node) return;
    const zoom = 1;
    const centerX = node.position.x + NODE_WIDTH * 0.5;
    const centerY = node.position.y + NODE_EST_HEIGHT * 0.5;
    set({
      selectedNodeIds: [nodeId],
      selectedEdgeId: null,
      pendingFocusNodeId: nodeId,
      viewport: {
        x: canvasSize.width * 0.5 - centerX * zoom,
        y: canvasSize.height * 0.5 - centerY * zoom,
        zoom,
      },
    });
  },

  clearPendingFocus: () => set({ pendingFocusNodeId: null }),

  setActiveChannel: (activeChannel) => {
    const { compileResult } = get();
    if (
      activeChannel !== 'final' &&
      compileResult.pbrOutputs[activeChannel] === undefined
    ) {
      return;
    }
    set({ activeChannel });
  },

  setPlaying: (isPlaying) => set({ isPlaying }),
  setAspectMode: (aspectMode) => set({ aspectMode }),
  setInspectorTab: (inspectorTab) => {
    const { codeTarget, graph, shadertoySource } = get();
    if (inspectorTab === 'code' && codeTarget === 'shadertoy' && !shadertoySource) {
      set({
        inspectorTab,
        shadertoySource: computeCompile(graph, 'shadertoy').combinedSource,
      });
      return;
    }
    set({ inspectorTab });
  },

  setCodeTarget: (codeTarget) => {
    const { graph } = get();
    if (codeTarget === 'shadertoy') {
      set({
        codeTarget,
        shadertoySource: computeCompile(graph, 'shadertoy').combinedSource,
      });
      return;
    }
    set({ codeTarget });
  },

  openPalette: (pos = null) => set({ paletteOpen: true, palettePos: pos }),
  closePalette: () => set({ paletteOpen: false, palettePos: null }),
  setExportOpen: (exportOpen) => set({ exportOpen }),
  setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),

  shareLink: async () => {
    const { graph, addToast } = get();
    try {
      const hash = encodeGraphToHash(graph);
      if (typeof window !== 'undefined') {
        const cleanHash = hash.startsWith('#') ? hash : `#${hash}`;
        window.history.replaceState(null, '', cleanHash);
        const url = window.location.href;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(url);
          addToast('Shareable link copied to clipboard.', 'success');
        } else {
          addToast('URL updated — copy it from your browser address bar.', 'info');
        }
      }
    } catch {
      addToast('Failed to generate share link.', 'error');
    }
  },

  setRuntimeDiagnostics: (runtimeDiagnostics) => set({ runtimeDiagnostics }),
  setTelemetry: (telemetry) => set({ telemetry }),
  setContextLost: (contextLost) => set({ contextLost }),

  addToast: (message, kind = 'info') => {
    toastCounter += 1;
    const id = `toast_${Date.now()}_${toastCounter}`;
    set((state) => ({
      toasts: [...state.toasts.slice(-3), { id, message, kind }],
    }));
    window.setTimeout(() => {
      get().removeToast(id);
    }, 3400);
  },

  removeToast: (id) => {
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    }));
  },

  registerImage: (nodeId, name, dataUrl) => {
    set((state) => ({
      uploadedImages: {
        ...state.uploadedImages,
        [nodeId]: { name, dataUrl },
      },
    }));
    get().updateNodeParam(nodeId, 'image', name);
    get().addToast(`Loaded image texture: ${name}`, 'success');
  },

  clearImage: (nodeId) => {
    set((state) => {
      const next = { ...state.uploadedImages };
      delete next[nodeId];
      return { uploadedImages: next };
    });
    get().updateNodeParam(nodeId, 'image', '');
  },

  refreshShadertoySource: () => {
    const source = computeCompile(get().graph, 'shadertoy').combinedSource;
    set({ shadertoySource: source });
    return source;
  },

  getSerializedGraph: () => serializeGraph(get().graph),

  setPreviewMode: (previewMode) => {
    const { activeChannel } = get();
    if (previewMode !== '2d' && activeChannel !== 'final') {
      set({ previewMode, activeChannel: 'final' });
      return;
    }
    set({ previewMode });
  },

  setEnvironment: (environment) => set({ environment }),
  setAutoRotate: (autoRotate) => set({ autoRotate }),
  setDisplacementScale: (displacementScale) =>
    set({ displacementScale: Math.max(0, Math.min(0.4, displacementScale)) }),
  setAudioMode: (audioMode) =>
    set(
      audioMode === 'off'
        ? { audioMode, audioBands: EMPTY_AUDIO_BANDS }
        : { audioMode }
    ),
  setAudioBands: (audioBands) => set({ audioBands }),
  setThumbnailsEnabled: (thumbnailsEnabled) => set({ thumbnailsEnabled }),
  setNodeThumbnails: (nodeThumbnails) => set({ nodeThumbnails }),
  setGalleryOpen: (galleryOpen) => set({ galleryOpen }),

  createGroupFromSelection: () => {
    const { graph, selectedNodeIds, history, thumbnailsEnabled } = get();
    if (selectedNodeIds.length < 2) {
      get().addToast('Select 2 or more nodes to create a group.', 'warning');
      return;
    }
    const selectedSet = new Set(selectedNodeIds);
    const selectedNodes = graph.nodes.filter((n) => selectedSet.has(n.id));
    if (selectedNodes.length < 2) {
      get().addToast('Select 2 or more nodes to create a group.', 'warning');
      return;
    }

    const estHeight = thumbnailsEnabled ? 226 : NODE_EST_HEIGHT;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of selectedNodes) {
      minX = Math.min(minX, n.position.x);
      minY = Math.min(minY, n.position.y);
      maxX = Math.max(maxX, n.position.x + NODE_WIDTH);
      maxY = Math.max(maxY, n.position.y + estHeight);
    }

    const existing = graph.groups ?? [];
    const padX = 28;
    const padTop = 46;
    const padBottom = 26;
    const group: NodeGroup = {
      id: makeId('group'),
      label: `Group ${existing.length + 1}`,
      color: GROUP_COLORS[existing.length % GROUP_COLORS.length],
      x: Math.round(minX - padX),
      y: Math.round(minY - padTop),
      width: Math.round(maxX - minX + padX * 2),
      height: Math.round(maxY - minY + padTop + padBottom),
    };

    const nextGraph: ShaderGraph = {
      ...graph,
      groups: [...existing, group],
    };
    set({
      graph: nextGraph,
      history: pushHistory(history, nextGraph),
      activePresetId: null,
    });
    get().addToast(`Created ${group.label}`, 'success');
  },

  updateGroup: (id, patch) => {
    const { graph, history } = get();
    const existing = graph.groups ?? [];
    if (!existing.some((g) => g.id === id)) return;
    const nextGroups = existing.map((g) => (g.id === id ? { ...g, ...patch } : g));
    const nextGraph: ShaderGraph = { ...graph, groups: nextGroups };
    set({
      graph: nextGraph,
      history: pushHistory(history, nextGraph),
      activePresetId: null,
    });
  },

  deleteGroup: (id) => {
    const { graph, history } = get();
    const existing = graph.groups ?? [];
    const nextGroups = existing.filter((g) => g.id !== id);
    if (nextGroups.length === existing.length) return;
    const nextGraph: ShaderGraph = { ...graph, groups: nextGroups };
    set({
      graph: nextGraph,
      history: pushHistory(history, nextGraph),
      activePresetId: null,
    });
  },

  moveGroup: (id, dx, dy, containedNodeIds, commitHistory = false) => {
    const { graph, history } = get();
    const existing = graph.groups ?? [];
    const target = existing.find((g) => g.id === id);
    if (!target) return;

    if (dx === 0 && dy === 0) {
      if (commitHistory) {
        set({ history: pushHistory(history, graph) });
      }
      return;
    }

    const insideSet = containedNodeIds
      ? new Set(containedNodeIds)
      : new Set(
          graph.nodes
            .filter((n) => {
              const cx = n.position.x + NODE_WIDTH * 0.5;
              const cy = n.position.y + 84;
              return (
                cx >= target.x &&
                cx <= target.x + target.width &&
                cy >= target.y &&
                cy <= target.y + target.height
              );
            })
            .map((n) => n.id)
        );

    const nextGroups = existing.map((g) =>
      g.id === id ? { ...g, x: g.x + dx, y: g.y + dy } : g
    );
    const nextNodes = graph.nodes.map((n) =>
      insideSet.has(n.id)
        ? { ...n, position: { x: n.position.x + dx, y: n.position.y + dy } }
        : n
    );

    const nextGraph: ShaderGraph = {
      ...graph,
      groups: nextGroups,
      nodes: nextNodes,
    };
    set({
      graph: nextGraph,
      history: commitHistory ? pushHistory(history, nextGraph) : history,
      activePresetId: null,
    });
  },
}));
