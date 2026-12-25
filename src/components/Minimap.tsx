import React, { useMemo, useRef, useState } from 'react';
import { CATEGORY_META } from '@/core/types';
import { getNodeDefinition } from '@/core/nodes/registry';
import { useStudioStore } from '@/store/useStudioStore';

const MAP_W = 156;
const MAP_H = 104;
const NODE_W = 228;
const NODE_H = 140;

interface MinimapProps {
  canvasWidth: number;
  canvasHeight: number;
}

export const Minimap: React.FC<MinimapProps> = ({ canvasWidth, canvasHeight }) => {
  const nodes = useStudioStore((s) => s.graph.nodes);
  const selectedNodeIds = useStudioStore((s) => s.selectedNodeIds);
  const viewport = useStudioStore((s) => s.viewport);
  const setViewport = useStudioStore((s) => s.setViewport);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const bounds = useMemo(() => {
    const viewLeft = -viewport.x / viewport.zoom;
    const viewTop = -viewport.y / viewport.zoom;
    const viewRight = (canvasWidth - viewport.x) / viewport.zoom;
    const viewBottom = (canvasHeight - viewport.y) / viewport.zoom;

    let minX = viewLeft;
    let minY = viewTop;
    let maxX = viewRight;
    let maxY = viewBottom;

    for (const node of nodes) {
      minX = Math.min(minX, node.position.x);
      minY = Math.min(minY, node.position.y);
      maxX = Math.max(maxX, node.position.x + NODE_W);
      maxY = Math.max(maxY, node.position.y + NODE_H);
    }

    const pad = 180;
    minX -= pad;
    minY -= pad;
    maxX += pad;
    maxY += pad;

    const worldW = Math.max(100, maxX - minX);
    const worldH = Math.max(100, maxY - minY);
    const scale = Math.min(MAP_W / worldW, MAP_H / worldH);
    const offsetX = (MAP_W - worldW * scale) * 0.5;
    const offsetY = (MAP_H - worldH * scale) * 0.5;

    return {
      minX,
      minY,
      scale,
      offsetX,
      offsetY,
      viewLeft,
      viewTop,
      viewW: viewRight - viewLeft,
      viewH: viewBottom - viewTop,
    };
  }, [nodes, viewport, canvasWidth, canvasHeight]);

  const panToPointer = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const mx = clientX - rect.left;
    const my = clientY - rect.top;
    const worldX = (mx - bounds.offsetX) / bounds.scale + bounds.minX;
    const worldY = (my - bounds.offsetY) / bounds.scale + bounds.minY;
    setViewport({
      ...viewport,
      x: canvasWidth * 0.5 - worldX * viewport.zoom,
      y: canvasHeight * 0.5 - worldY * viewport.zoom,
    });
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    panToPointer(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragging) return;
    panToPointer(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (dragging) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      setDragging(false);
    }
  };

  const selectedSet = useMemo(() => new Set(selectedNodeIds), [selectedNodeIds]);

  const vx = (bounds.viewLeft - bounds.minX) * bounds.scale + bounds.offsetX;
  const vy = (bounds.viewTop - bounds.minY) * bounds.scale + bounds.offsetY;
  const vw = Math.max(8, bounds.viewW * bounds.scale);
  const vh = Math.max(6, bounds.viewH * bounds.scale);

  return (
    <div
      className="pointer-events-auto absolute right-3 bottom-3 z-20 overflow-hidden rounded-xl border border-slate-400/20 bg-[#0b0f17]/90 shadow-xl backdrop-blur-md"
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <svg
        ref={svgRef}
        width={MAP_W}
        height={MAP_H}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="block cursor-crosshair"
        aria-label="Graph minimap"
      >
        {nodes.map((node) => {
          const def = getNodeDefinition(node.type);
          const color = def ? CATEGORY_META[def.category].accent : '#64748b';
          const x = (node.position.x - bounds.minX) * bounds.scale + bounds.offsetX;
          const y = (node.position.y - bounds.minY) * bounds.scale + bounds.offsetY;
          const w = Math.max(5, NODE_W * bounds.scale);
          const h = Math.max(3.5, NODE_H * bounds.scale);
          const selected = selectedSet.has(node.id);
          return (
            <rect
              key={node.id}
              x={x}
              y={y}
              width={w}
              height={h}
              rx={1.5}
              fill={color}
              fillOpacity={selected ? 0.95 : 0.55}
              stroke={selected ? '#e0f2fe' : 'none'}
              strokeWidth={selected ? 0.9 : 0}
            />
          );
        })}

        <rect
          x={vx}
          y={vy}
          width={vw}
          height={vh}
          rx={2}
          fill="rgba(56, 189, 248, 0.08)"
          stroke="rgba(56, 189, 248, 0.65)"
          strokeWidth={1.1}
        />
      </svg>
    </div>
  );
};
