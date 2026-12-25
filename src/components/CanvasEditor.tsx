import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Maximize2, Minus, Plus, X } from 'lucide-react';
import type { GraphNode, NodeGroup, PortType } from '@/core/types';
import { getNodeDefinition } from '@/core/nodes/registry';
import { canConnect } from '@/core/compiler/coercion';
import { ThumbnailBaker } from '@/renderer/ThumbnailBaker';
import { useStudioStore } from '@/store/useStudioStore';
import { NODE_CARD_WIDTH, NodeCard } from './NodeCard';
import { ConnectionLayer, type LiveWireState } from './ConnectionLayer';
import { Minimap } from './Minimap';

interface DragNodesState {
  startClientX: number;
  startClientY: number;
  origins: Array<{ id: string; x: number; y: number }>;
  moved: boolean;
}

interface DragGroupState {
  groupId: string;
  startClientX: number;
  startClientY: number;
  lastDx: number;
  lastDy: number;
  containedNodeIds: string[];
  moved: boolean;
}

interface PanState {
  startClientX: number;
  startClientY: number;
  originX: number;
  originY: number;
  moved: boolean;
}

interface MarqueeState {
  startX: number;
  startY: number;
  curX: number;
  curY: number;
}

interface WireDragState {
  nodeId: string;
  portId: string;
  portType: PortType;
  side: 'input' | 'output';
  startX: number;
  startY: number;
  curX: number;
  curY: number;
}

interface HoveredPort {
  nodeId: string;
  portId: string;
  portType: PortType;
  side: 'input' | 'output';
}

const EMPTY_PORT_SET = new Set<string>();

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return (
    tag === 'input' ||
    tag === 'textarea' ||
    tag === 'select' ||
    target.isContentEditable
  );
}

export const CanvasEditor: React.FC = () => {
  const graph = useStudioStore((s) => s.graph);
  const selectedNodeIds = useStudioStore((s) => s.selectedNodeIds);
  const selectedEdgeId = useStudioStore((s) => s.selectedEdgeId);
  const viewport = useStudioStore((s) => s.viewport);
  const compileResult = useStudioStore((s) => s.compileResult);
  const runtimeDiagnostics = useStudioStore((s) => s.runtimeDiagnostics);
  const pendingFocusNodeId = useStudioStore((s) => s.pendingFocusNodeId);
  const thumbnailsEnabled = useStudioStore((s) => s.thumbnailsEnabled);
  const nodeThumbnails = useStudioStore((s) => s.nodeThumbnails);

  const selectNodes = useStudioStore((s) => s.selectNodes);
  const selectEdge = useStudioStore((s) => s.selectEdge);
  const moveNodes = useStudioStore((s) => s.moveNodes);
  const moveGroup = useStudioStore((s) => s.moveGroup);
  const updateGroup = useStudioStore((s) => s.updateGroup);
  const deleteGroup = useStudioStore((s) => s.deleteGroup);
  const createGroupFromSelection = useStudioStore((s) => s.createGroupFromSelection);
  const connectPorts = useStudioStore((s) => s.connectPorts);
  const deleteEdge = useStudioStore((s) => s.deleteEdge);
  const deleteSelected = useStudioStore((s) => s.deleteSelected);
  const duplicateSelected = useStudioStore((s) => s.duplicateSelected);
  const updateNodeParam = useStudioStore((s) => s.updateNodeParam);
  const undo = useStudioStore((s) => s.undo);
  const redo = useStudioStore((s) => s.redo);
  const setViewport = useStudioStore((s) => s.setViewport);
  const setCanvasSize = useStudioStore((s) => s.setCanvasSize);
  const fitView = useStudioStore((s) => s.fitView);
  const openPalette = useStudioStore((s) => s.openPalette);
  const setShortcutsOpen = useStudioStore((s) => s.setShortcutsOpen);
  const setGalleryOpen = useStudioStore((s) => s.setGalleryOpen);
  const setNodeThumbnails = useStudioStore((s) => s.setNodeThumbnails);
  const clearPendingFocus = useStudioStore((s) => s.clearPendingFocus);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const portElementsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const portOffsetsRef = useRef<Map<string, { dx: number; dy: number }>>(new Map());
  const bakerRef = useRef<ThumbnailBaker | null>(null);
  const hasFittedOnceRef = useRef(false);
  const spaceDownRef = useRef(false);
  const spaceDraggedRef = useRef(false);

  const [size, setSize] = useState({ width: 840, height: 740 });
  const [, setPortVersion] = useState(0);
  const [panState, setPanState] = useState<PanState | null>(null);
  const [dragNodes, setDragNodes] = useState<DragNodesState | null>(null);
  const [dragGroup, setDragGroup] = useState<DragGroupState | null>(null);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [editingGroupLabel, setEditingGroupLabel] = useState('');
  const [marquee, setMarquee] = useState<MarqueeState | null>(null);
  const [wireDrag, setWireDrag] = useState<WireDragState | null>(null);
  const [hoveredPort, setHoveredPort] = useState<HoveredPort | null>(null);
  const [pulseNodeId, setPulseNodeId] = useState<string | null>(null);

  // Measure canvas container cleanly
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.round(entry.contentRect.width);
        const h = Math.round(entry.contentRect.height);
        if (w > 0 && h > 0) {
          setSize({ width: w, height: h });
          setCanvasSize(w, h);
          if (!hasFittedOnceRef.current) {
            hasFittedOnceRef.current = true;
            fitView(w, h);
          }
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [setCanvasSize, fitView]);

  // Pulse animation when jumped to from Diagnostics
  useEffect(() => {
    if (!pendingFocusNodeId) return;
    setPulseNodeId(pendingFocusNodeId);
    const t = window.setTimeout(() => {
      setPulseNodeId((cur) => (cur === pendingFocusNodeId ? null : cur));
      clearPendingFocus();
    }, 1500);
    return () => window.clearTimeout(t);
  }, [pendingFocusNodeId, clearPendingFocus]);

  const registerPortElement = useCallback((key: string, el: HTMLDivElement | null) => {
    if (el) {
      portElementsRef.current.set(key, el);
    } else {
      portElementsRef.current.delete(key);
    }
  }, []);

  // Single shared ThumbnailBaker instance disposed on unmount
  useEffect(() => {
    try {
      bakerRef.current = new ThumbnailBaker();
    } catch {
      bakerRef.current = null;
    }
    return () => {
      bakerRef.current?.dispose();
      bakerRef.current = null;
    };
  }, []);

  // Only re-bake when graph topology or params change (never on panning/dragging)
  const bakeSignature = useMemo(() => {
    const nodeSig = graph.nodes
      .map((n) => `${n.id}:${n.type}:${JSON.stringify(n.params)}`)
      .join('|');
    const edgeSig = graph.edges
      .map((e) => `${e.source}.${e.sourcePort}->${e.target}.${e.targetPort}`)
      .join('|');
    return `${nodeSig}#${edgeSig}`;
  }, [graph.nodes, graph.edges]);

  useEffect(() => {
    if (!thumbnailsEnabled) return;
    const baker = bakerRef.current;
    if (!baker) return;

    const timer = window.setTimeout(() => {
      const latest = useStudioStore.getState().graph;
      const nodeIds = latest.nodes.map((n) => n.id);
      if (nodeIds.length === 0) {
        setNodeThumbnails({});
        return;
      }
      try {
        const baked = baker.bakeAll(latest, nodeIds);
        setNodeThumbnails(baked);
      } catch {
        // Ignore transient baking issues if context is unavailable
      }
    }, 240);

    return () => window.clearTimeout(timer);
  }, [bakeSignature, thumbnailsEnabled, setNodeThumbnails]);

  // Measure port offsets relative to parent node card in unscaled world units
  const nodeLayoutSignature = useMemo(
    () =>
      `${thumbnailsEnabled ? 't1' : 't0'}|` +
      graph.nodes.map((n) => `${n.id}:${n.type}`).join('|'),
    [graph.nodes, thumbnailsEnabled]
  );

  useLayoutEffect(() => {
    const nextOffsets = new Map<string, { dx: number; dy: number }>();
    const zoom = viewport.zoom || 1;
    let changed = false;

    for (const [key, portEl] of portElementsRef.current.entries()) {
      const cardEl = portEl.closest('[data-node-id]') as HTMLElement | null;
      if (!cardEl) continue;
      const cardRect = cardEl.getBoundingClientRect();
      const portRect = portEl.getBoundingClientRect();
      const dx = (portRect.left + portRect.width * 0.5 - cardRect.left) / zoom;
      const dy = (portRect.top + portRect.height * 0.5 - cardRect.top) / zoom;
      const prev = portOffsetsRef.current.get(key);
      if (!prev || Math.abs(prev.dx - dx) > 0.5 || Math.abs(prev.dy - dy) > 0.5) {
        changed = true;
      }
      nextOffsets.set(key, { dx, dy });
    }

    portOffsetsRef.current = nextOffsets;
    if (changed) {
      setPortVersion((v) => v + 1);
    }
  }, [nodeLayoutSignature, viewport.zoom]);

  const nodeMap = useMemo(() => {
    const m = new Map<string, GraphNode>();
    for (const n of graph.nodes) m.set(n.id, n);
    return m;
  }, [graph.nodes]);

  const selectedSet = useMemo(() => new Set(selectedNodeIds), [selectedNodeIds]);

  // Connected ports map for filled/hollow port dots
  const { connectedInputs, connectedOutputs } = useMemo(() => {
    const inputs = new Map<string, Set<string>>();
    const outputs = new Map<string, Set<string>>();
    for (const e of graph.edges) {
      if (!inputs.has(e.target)) inputs.set(e.target, new Set());
      inputs.get(e.target)!.add(e.targetPort);
      if (!outputs.has(e.source)) outputs.set(e.source, new Set());
      outputs.get(e.source)!.add(e.sourcePort);
    }
    return { connectedInputs: inputs, connectedOutputs: outputs };
  }, [graph.edges]);

  // Highest diagnostic severity per node
  const nodeSeverityMap = useMemo(() => {
    const map = new Map<string, 'error' | 'warning'>();
    const combined = [...compileResult.diagnostics, ...runtimeDiagnostics];
    for (const diag of combined) {
      if (!diag.nodeId) continue;
      if (diag.severity === 'error') {
        map.set(diag.nodeId, 'error');
      } else if (diag.severity === 'warning' && !map.has(diag.nodeId)) {
        map.set(diag.nodeId, 'warning');
      }
    }
    return map;
  }, [compileResult.diagnostics, runtimeDiagnostics]);

  const screenToWorld = useCallback(
    (clientX: number, clientY: number) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      return {
        x: (clientX - rect.left - viewport.x) / viewport.zoom,
        y: (clientY - rect.top - viewport.y) / viewport.zoom,
      };
    },
    [viewport]
  );

  const getPortWorldPosition = useCallback(
    (nodeId: string, portId: string, side: 'input' | 'output') => {
      const node = nodeMap.get(nodeId);
      if (!node) return { x: 0, y: 0 };
      const key = `${nodeId}:${side}:${portId}`;
      const cached = portOffsetsRef.current.get(key);
      if (cached) {
        return { x: node.position.x + cached.dx, y: node.position.y + cached.dy };
      }
      // Accurate deterministic fallback before layout effect finishes
      const def = getNodeDefinition(node.type);
      const list = side === 'input' ? def?.inputs ?? [] : def?.outputs ?? [];
      const idx = Math.max(0, list.findIndex((p) => p.id === portId));
      return {
        x: node.position.x + (side === 'input' ? 0 : NODE_CARD_WIDTH),
        y: node.position.y + 52 + idx * 26,
      };
    },
    [nodeMap]
  );

  const checkPairCompatible = useCallback(
    (
      srcNodeId: string,
      srcPortType: PortType,
      srcSide: 'input' | 'output',
      dstNodeId: string,
      dstPortType: PortType,
      dstSide: 'input' | 'output'
    ): boolean => {
      if (srcNodeId === dstNodeId || srcSide === dstSide) return false;
      const outType = srcSide === 'output' ? srcPortType : dstPortType;
      const inType = srcSide === 'input' ? srcPortType : dstPortType;
      return Boolean(canConnect(outType, inType));
    },
    []
  );

  const getPortCompatState = useCallback(
    (
      nodeId: string,
      portId: string,
      portType: PortType,
      side: 'input' | 'output'
    ): 'origin' | 'compatible' | 'incompatible' | null => {
      if (!wireDrag) return null;
      if (
        wireDrag.nodeId === nodeId &&
        wireDrag.portId === portId &&
        wireDrag.side === side
      ) {
        return 'origin';
      }
      if (wireDrag.side === side || wireDrag.nodeId === nodeId) {
        return 'incompatible';
      }
      return checkPairCompatible(
        wireDrag.nodeId,
        wireDrag.portType,
        wireDrag.side,
        nodeId,
        portType,
        side
      )
        ? 'compatible'
        : 'incompatible';
    },
    [wireDrag, checkPairCompatible]
  );

  // Global keyboard shortcuts (paused automatically while typing or when a modal <dialog> is open)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;
      if (document.querySelector('dialog[open]')) return;

      const meta = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (key === 'escape') {
        setWireDrag(null);
        setEditingGroupId(null);
        return;
      }

      if ((meta && key === 'k') || key === 'tab') {
        e.preventDefault();
        openPalette(null);
        return;
      }

      if (key === ' ' && !meta) {
        e.preventDefault();
        if (!spaceDownRef.current) {
          spaceDownRef.current = true;
          spaceDraggedRef.current = false;
        }
        return;
      }

      if (key === '?') {
        e.preventDefault();
        setShortcutsOpen(true);
        return;
      }

      if (meta && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          redo();
        } else {
          undo();
        }
        return;
      }

      if (meta && key === 'y') {
        e.preventDefault();
        redo();
        return;
      }

      if (meta && key === 'd') {
        e.preventDefault();
        duplicateSelected();
        return;
      }

      if (meta && key === 'g') {
        e.preventDefault();
        createGroupFromSelection();
        return;
      }

      if (key === 'g' && !meta) {
        e.preventDefault();
        setGalleryOpen(true);
        return;
      }

      if (key === 'delete' || key === 'backspace') {
        e.preventDefault();
        deleteSelected();
        return;
      }

      if (key === 'f' && !meta) {
        e.preventDefault();
        fitView();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === ' ') {
        const shouldOpen = spaceDownRef.current && !spaceDraggedRef.current;
        spaceDownRef.current = false;
        spaceDraggedRef.current = false;
        if (
          shouldOpen &&
          !isEditableTarget(e.target) &&
          !document.querySelector('dialog[open]')
        ) {
          openPalette(null);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    undo,
    redo,
    duplicateSelected,
    deleteSelected,
    fitView,
    openPalette,
    setShortcutsOpen,
    setGalleryOpen,
    createGroupFromSelection,
  ]);

  // Canvas pointer interactions
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 1 || (e.button === 0 && spaceDownRef.current)) {
      e.preventDefault();
      if (spaceDownRef.current) spaceDraggedRef.current = true;
      setPanState({
        startClientX: e.clientX,
        startClientY: e.clientY,
        originX: viewport.x,
        originY: viewport.y,
        moved: false,
      });
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    if (e.button !== 0) return;

    if (e.shiftKey) {
      const world = screenToWorld(e.clientX, e.clientY);
      setMarquee({
        startX: world.x,
        startY: world.y,
        curX: world.x,
        curY: world.y,
      });
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    selectNodes([]);
    selectEdge(null);
    setPanState({
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: viewport.x,
      originY: viewport.y,
      moved: false,
    });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (wireDrag) {
      const world = screenToWorld(e.clientX, e.clientY);
      setWireDrag((prev) => (prev ? { ...prev, curX: world.x, curY: world.y } : null));
      return;
    }

    if (dragGroup) {
      const totalDx = Math.round((e.clientX - dragGroup.startClientX) / viewport.zoom);
      const totalDy = Math.round((e.clientY - dragGroup.startClientY) / viewport.zoom);
      const stepDx = totalDx - dragGroup.lastDx;
      const stepDy = totalDy - dragGroup.lastDy;
      if (stepDx !== 0 || stepDy !== 0) {
        moveGroup(dragGroup.groupId, stepDx, stepDy, dragGroup.containedNodeIds, false);
        setDragGroup((prev) =>
          prev
            ? { ...prev, lastDx: totalDx, lastDy: totalDy, moved: true }
            : null
        );
      }
      return;
    }

    if (dragNodes) {
      const dx = (e.clientX - dragNodes.startClientX) / viewport.zoom;
      const dy = (e.clientY - dragNodes.startClientY) / viewport.zoom;
      const moved = dragNodes.moved || Math.abs(dx) > 2 || Math.abs(dy) > 2;
      if (moved) {
        const updates = dragNodes.origins.map((o) => ({
          id: o.id,
          position: { x: Math.round(o.x + dx), y: Math.round(o.y + dy) },
        }));
        moveNodes(updates, false);
        if (!dragNodes.moved) {
          setDragNodes((prev) => (prev ? { ...prev, moved: true } : null));
        }
      }
      return;
    }

    if (marquee) {
      const world = screenToWorld(e.clientX, e.clientY);
      setMarquee((prev) => (prev ? { ...prev, curX: world.x, curY: world.y } : null));
      return;
    }

    if (panState) {
      const dx = e.clientX - panState.startClientX;
      const dy = e.clientY - panState.startClientY;
      setViewport({
        ...viewport,
        x: panState.originX + dx,
        y: panState.originY + dy,
      });
      if (!panState.moved && (Math.abs(dx) > 3 || Math.abs(dy) > 3)) {
        setPanState((prev) => (prev ? { ...prev, moved: true } : null));
      }
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (wireDrag || dragNodes || dragGroup) {
      // Handled exclusively by the window pointerup listener to avoid double-commits.
      return;
    }

    if (marquee) {
      const minX = Math.min(marquee.startX, marquee.curX);
      const maxX = Math.max(marquee.startX, marquee.curX);
      const minY = Math.min(marquee.startY, marquee.curY);
      const maxY = Math.max(marquee.startY, marquee.curY);
      const hitIds = graph.nodes
        .filter((n) => {
          const nx2 = n.position.x + NODE_CARD_WIDTH;
          const ny2 = n.position.y + 150;
          return (
            n.position.x < maxX && nx2 > minX && n.position.y < maxY && ny2 > minY
          );
        })
        .map((n) => n.id);
      selectNodes(hitIds);
      setMarquee(null);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if not captured
      }
      return;
    }

    if (panState) {
      setPanState(null);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if not captured
      }
    }
  };

  // Pointer-up safety net anywhere on window when dragging a wire, nodes, or a group
  useEffect(() => {
    if (!wireDrag && !dragNodes && !dragGroup) return;
    const onWinUp = (e: PointerEvent) => {
      if (wireDrag) {
        if (hoveredPort) {
          if (wireDrag.side === 'output' && hoveredPort.side === 'input') {
            connectPorts(
              wireDrag.nodeId,
              wireDrag.portId,
              hoveredPort.nodeId,
              hoveredPort.portId
            );
          } else if (wireDrag.side === 'input' && hoveredPort.side === 'output') {
            connectPorts(
              hoveredPort.nodeId,
              hoveredPort.portId,
              wireDrag.nodeId,
              wireDrag.portId
            );
          }
        }
        setWireDrag(null);
      }
      if (dragGroup) {
        if (dragGroup.moved) {
          moveGroup(dragGroup.groupId, 0, 0, dragGroup.containedNodeIds, true);
        }
        setDragGroup(null);
      }
      if (dragNodes) {
        if (dragNodes.moved) {
          const dx = (e.clientX - dragNodes.startClientX) / viewport.zoom;
          const dy = (e.clientY - dragNodes.startClientY) / viewport.zoom;
          moveNodes(
            dragNodes.origins.map((o) => ({
              id: o.id,
              position: { x: Math.round(o.x + dx), y: Math.round(o.y + dy) },
            })),
            true
          );
        }
        setDragNodes(null);
      }
    };
    window.addEventListener('pointerup', onWinUp);
    return () => window.removeEventListener('pointerup', onWinUp);
  }, [wireDrag, dragNodes, dragGroup, hoveredPort, connectPorts, moveNodes, moveGroup, viewport.zoom]);

  const handleGroupPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>, group: NodeGroup) => {
      if (e.button !== 0 || spaceDownRef.current) return;
      if (editingGroupId === group.id) return;
      e.stopPropagation();

      const containedNodeIds = graph.nodes
        .filter((n) => {
          const cx = n.position.x + NODE_CARD_WIDTH * 0.5;
          const cy = n.position.y + (thumbnailsEnabled ? 110 : 84);
          return (
            cx >= group.x &&
            cx <= group.x + group.width &&
            cy >= group.y &&
            cy <= group.y + group.height
          );
        })
        .map((n) => n.id);

      setDragGroup({
        groupId: group.id,
        startClientX: e.clientX,
        startClientY: e.clientY,
        lastDx: 0,
        lastDy: 0,
        containedNodeIds,
        moved: false,
      });
    },
    [graph.nodes, editingGroupId, thumbnailsEnabled]
  );

  const commitGroupRename = useCallback(
    (groupId: string) => {
      const trimmed = editingGroupLabel.trim();
      if (trimmed) {
        updateGroup(groupId, { label: trimmed });
      }
      setEditingGroupId(null);
    },
    [editingGroupLabel, updateGroup]
  );

  const handleNodePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>, nodeId: string) => {
      if (e.button !== 0 || spaceDownRef.current) return;
      e.stopPropagation();

      if (e.shiftKey) {
        selectNodes([nodeId], true);
        return;
      }

      const alreadySelected = selectedSet.has(nodeId);
      const groupIds = alreadySelected ? selectedNodeIds : [nodeId];
      if (!alreadySelected) {
        selectNodes([nodeId]);
      }

      const origins = groupIds
        .map((id) => nodeMap.get(id))
        .filter((n): n is GraphNode => Boolean(n))
        .map((n) => ({ id: n.id, x: n.position.x, y: n.position.y }));

      setDragNodes({
        startClientX: e.clientX,
        startClientY: e.clientY,
        origins,
        moved: false,
      });
    },
    [selectedSet, selectedNodeIds, selectNodes, nodeMap]
  );

  const handlePortPointerDown = useCallback(
    (
      e: React.PointerEvent<HTMLDivElement>,
      nodeId: string,
      portId: string,
      portType: PortType,
      side: 'input' | 'output'
    ) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      const pos = getPortWorldPosition(nodeId, portId, side);
      setWireDrag({
        nodeId,
        portId,
        portType,
        side,
        startX: pos.x,
        startY: pos.y,
        curX: pos.x,
        curY: pos.y,
      });
    },
    [getPortWorldPosition]
  );

  const handlePortPointerEnter = useCallback(
    (nodeId: string, portId: string, portType: PortType, side: 'input' | 'output') => {
      setHoveredPort({ nodeId, portId, portType, side });
    },
    []
  );

  const handlePortPointerLeave = useCallback(
    (nodeId: string, portId: string, side: 'input' | 'output') => {
      setHoveredPort((prev) =>
        prev &&
        prev.nodeId === nodeId &&
        prev.portId === portId &&
        prev.side === side
          ? null
          : prev
      );
    },
    []
  );

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const pointerX = e.clientX - rect.left;
    const pointerY = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
    const nextZoom = Math.max(0.25, Math.min(2.0, viewport.zoom * factor));
    const worldX = (pointerX - viewport.x) / viewport.zoom;
    const worldY = (pointerY - viewport.y) / viewport.zoom;
    setViewport({
      zoom: nextZoom,
      x: pointerX - worldX * nextZoom,
      y: pointerY - worldY * nextZoom,
    });
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-node-id]')) return;
    const world = screenToWorld(e.clientX, e.clientY);
    openPalette({
      x: Math.round(world.x - NODE_CARD_WIDTH * 0.5),
      y: Math.round(world.y - 64),
    });
  };

  const zoomStep = (multiplier: number) => {
    const centerX = size.width * 0.5;
    const centerY = size.height * 0.5;
    const nextZoom = Math.max(0.25, Math.min(2.0, viewport.zoom * multiplier));
    const worldX = (centerX - viewport.x) / viewport.zoom;
    const worldY = (centerY - viewport.y) / viewport.zoom;
    setViewport({
      zoom: nextZoom,
      x: centerX - worldX * nextZoom,
      y: centerY - worldY * nextZoom,
    });
  };

  const liveWire: LiveWireState | null = useMemo(() => {
    if (!wireDrag) return null;
    let compatible: boolean | null = null;
    if (hoveredPort) {
      compatible = checkPairCompatible(
        wireDrag.nodeId,
        wireDrag.portType,
        wireDrag.side,
        hoveredPort.nodeId,
        hoveredPort.portType,
        hoveredPort.side
      );
    }
    return {
      startX: wireDrag.startX,
      startY: wireDrag.startY,
      endX: wireDrag.curX,
      endY: wireDrag.curY,
      portType: wireDrag.portType,
      compatible,
      fromSide: wireDrag.side,
    };
  }, [wireDrag, hoveredPort, checkPairCompatible]);

  const gridSpacing = Math.max(12, 24 * viewport.zoom);
  const majorSpacing = gridSpacing * 5;

  return (
    <div
      ref={containerRef}
      onPointerDown={handleCanvasPointerDown}
      onPointerMove={handleCanvasPointerMove}
      onPointerUp={handleCanvasPointerUp}
      onWheel={handleWheel}
      onDoubleClick={handleDoubleClick}
      className={`sl-dot-grid relative h-full w-full flex-1 overflow-hidden select-none ${
        panState ? 'cursor-grabbing' : 'cursor-default'
      }`}
      style={{
        backgroundPosition: `${viewport.x}px ${viewport.y}px, ${viewport.x}px ${viewport.y}px`,
        backgroundSize: `${gridSpacing}px ${gridSpacing}px, ${majorSpacing}px ${majorSpacing}px`,
      }}
    >
      {/* Transformed world layer */}
      <div
        className="absolute top-0 left-0 origin-top-left will-change-transform"
        style={{
          transform: `translate3d(${viewport.x}px, ${viewport.y}px, 0) scale(${viewport.zoom})`,
        }}
      >
        {/* Translucent NodeGroup frames rendered behind wires & nodes */}
        {(graph.groups ?? []).map((group) => (
          <div
            key={group.id}
            data-group-id={group.id}
            style={{
              transform: `translate3d(${group.x}px, ${group.y}px, 0)`,
              width: `${group.width}px`,
              height: `${group.height}px`,
              borderColor: `${group.color}55`,
              backgroundColor: `${group.color}12`,
            }}
            className="pointer-events-none absolute top-0 left-0 z-0 rounded-2xl border backdrop-blur-[1px]"
          >
            <div
              onPointerDown={(e) => handleGroupPointerDown(e, group)}
              onDoubleClick={(e) => {
                e.stopPropagation();
                setEditingGroupId(group.id);
                setEditingGroupLabel(group.label);
              }}
              style={{
                backgroundColor: `${group.color}24`,
                borderColor: `${group.color}38`,
              }}
              className="pointer-events-auto flex h-8 cursor-grab items-center justify-between gap-2 rounded-t-[15px] border-b px-3 select-none active:cursor-grabbing"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: group.color }}
                />
                {editingGroupId === group.id ? (
                  <input
                    type="text"
                    autoFocus
                    aria-label="Group name"
                    value={editingGroupLabel}
                    onChange={(e) => setEditingGroupLabel(e.target.value)}
                    onBlur={() => commitGroupRename(group.id)}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === 'Enter') {
                        if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                        e.preventDefault();
                        commitGroupRename(group.id);
                      } else if (e.key === 'Escape') {
                        setEditingGroupId(null);
                      }
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                    className="h-5 w-40 rounded border border-white/25 bg-black/50 px-1.5 text-[11px] font-semibold text-slate-100 select-text"
                  />
                ) : (
                  <span
                    className="truncate text-[11px] font-semibold tracking-wide text-slate-100"
                    title="Double-click to rename, drag to move group & nodes"
                  >
                    {group.label}
                  </span>
                )}
              </div>

              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  deleteGroup(group.id);
                }}
                title="Remove group frame (keeps nodes)"
                aria-label="Remove group"
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-slate-300 transition hover:bg-black/35 hover:text-white"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          </div>
        ))}

        <ConnectionLayer
          edges={graph.edges}
          nodeMap={nodeMap}
          selectedEdgeId={selectedEdgeId}
          getPortWorldPosition={getPortWorldPosition}
          onSelectEdge={selectEdge}
          onDeleteEdge={deleteEdge}
          liveWire={liveWire}
        />

        {graph.nodes.map((node) => (
          <NodeCard
            key={node.id}
            node={node}
            selected={selectedSet.has(node.id)}
            diagnosticSeverity={nodeSeverityMap.get(node.id) ?? null}
            focusedPulse={pulseNodeId === node.id}
            thumbnailsEnabled={thumbnailsEnabled}
            thumbnailUrl={nodeThumbnails[node.id]}
            connectedInputPorts={connectedInputs.get(node.id) ?? EMPTY_PORT_SET}
            connectedOutputPorts={connectedOutputs.get(node.id) ?? EMPTY_PORT_SET}
            activeDragSide={wireDrag ? wireDrag.side : null}
            getPortCompatState={getPortCompatState}
            registerPortElement={registerPortElement}
            onNodePointerDown={handleNodePointerDown}
            onPortPointerDown={handlePortPointerDown}
            onPortPointerEnter={handlePortPointerEnter}
            onPortPointerLeave={handlePortPointerLeave}
            onParamChange={updateNodeParam}
          />
        ))}

        {/* Marquee selection box */}
        {marquee && (
          <div
            className="pointer-events-none absolute border border-sky-400/75 bg-sky-500/12 rounded-sm"
            style={{
              left: Math.min(marquee.startX, marquee.curX),
              top: Math.min(marquee.startY, marquee.curY),
              width: Math.abs(marquee.curX - marquee.startX),
              height: Math.abs(marquee.curY - marquee.startY),
            }}
          />
        )}
      </div>

      {/* Subtle hint pill when graph is empty */}
      {graph.nodes.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="rounded-xl border border-slate-400/15 bg-[#0e121a]/90 px-5 py-3 text-center backdrop-blur-md">
            <p className="text-sm font-medium text-slate-200">Empty Shader Graph</p>
            <p className="mt-1 text-xs text-slate-400">
              Double-click the canvas or press <kbd className="rounded border border-slate-400/20 px-1 font-mono text-sky-300">Tab</kbd> to add a node.
            </p>
          </div>
        </div>
      )}

      {/* Floating bottom-left zoom controls */}
      <div
        className="pointer-events-auto absolute bottom-3 left-3 z-20 flex items-center gap-0.5 rounded-xl border border-slate-400/20 bg-[#0b0f17]/90 p-1 shadow-xl backdrop-blur-md"
        onDoubleClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => zoomStep(1 / 1.15)}
          title="Zoom out"
          aria-label="Zoom out"
          className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-300 transition hover:bg-slate-400/15 hover:text-white"
        >
          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() =>
            setViewport({
              ...viewport,
              zoom: 1,
              x: size.width * 0.5 - ((size.width * 0.5 - viewport.x) / viewport.zoom),
              y: size.height * 0.5 - ((size.height * 0.5 - viewport.y) / viewport.zoom),
            })
          }
          title="Reset zoom to 100%"
          className="h-7 min-w-[46px] rounded-lg px-1.5 font-mono text-[11px] font-medium text-slate-200 transition hover:bg-slate-400/15"
        >
          {Math.round(viewport.zoom * 100)}%
        </button>
        <button
          type="button"
          onClick={() => zoomStep(1.15)}
          title="Zoom in"
          aria-label="Zoom in"
          className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-300 transition hover:bg-slate-400/15 hover:text-white"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <div className="mx-0.5 h-4 w-px bg-slate-400/15" />
        <button
          type="button"
          onClick={() => fitView(size.width, size.height)}
          title="Fit graph in view (F)"
          aria-label="Fit graph in view"
          className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-300 transition hover:bg-slate-400/15 hover:text-white"
        >
          <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Minimap */}
      <Minimap canvasWidth={size.width} canvasHeight={size.height} />
    </div>
  );
};
