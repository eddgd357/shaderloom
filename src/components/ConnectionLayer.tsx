import React, { useState } from 'react';
import { PORT_COLORS, type GraphEdge, type GraphNode, type PortType } from '@/core/types';
import { getNodeDefinition } from '@/core/nodes/registry';

export interface LiveWireState {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  portType: PortType;
  compatible: boolean | null;
  fromSide: 'input' | 'output';
}

interface ConnectionLayerProps {
  edges: GraphEdge[];
  nodeMap: Map<string, GraphNode>;
  selectedEdgeId: string | null;
  getPortWorldPosition: (
    nodeId: string,
    portId: string,
    side: 'input' | 'output'
  ) => { x: number; y: number };
  onSelectEdge: (edgeId: string) => void;
  onDeleteEdge: (edgeId: string) => void;
  liveWire: LiveWireState | null;
}

function makeBezierPath(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): { path: string; midX: number; midY: number } {
  const dist = Math.abs(x2 - x1);
  const offset = Math.max(52, Math.min(180, dist * 0.52));
  const cx1 = x1 + offset;
  const cy1 = y1;
  const cx2 = x2 - offset;
  const cy2 = y2;
  const path = `M ${x1} ${y1} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${x2} ${y2}`;
  // Approximate cubic midpoint at t=0.5
  const midX = 0.125 * x1 + 0.375 * cx1 + 0.375 * cx2 + 0.125 * x2;
  const midY = 0.125 * y1 + 0.375 * cy1 + 0.375 * cy2 + 0.125 * y2;
  return { path, midX, midY };
}

export const ConnectionLayer: React.FC<ConnectionLayerProps> = ({
  edges,
  nodeMap,
  selectedEdgeId,
  getPortWorldPosition,
  onSelectEdge,
  onDeleteEdge,
  liveWire,
}) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  return (
    <svg
      className="pointer-events-none absolute top-0 left-0 h-px w-px overflow-visible"
      style={{ overflow: 'visible' }}
    >
      <defs>
        <filter id="sl-wire-glow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="3" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {edges.map((edge) => {
        const srcNode = nodeMap.get(edge.source);
        const dstNode = nodeMap.get(edge.target);
        if (!srcNode || !dstNode) return null;

        const srcDef = getNodeDefinition(srcNode.type);
        const srcPort = srcDef?.outputs.find((p) => p.id === edge.sourcePort);
        const baseColor = srcPort ? PORT_COLORS[srcPort.type] : '#94a3b8';

        const p1 = getPortWorldPosition(edge.source, edge.sourcePort, 'output');
        const p2 = getPortWorldPosition(edge.target, edge.targetPort, 'input');
        const { path, midX, midY } = makeBezierPath(p1.x, p1.y, p2.x, p2.y);

        const isSelected = edge.id === selectedEdgeId;
        const isHovered = edge.id === hoveredId;
        const strokeColor = isSelected ? '#fb7185' : baseColor;

        return (
          <g key={edge.id}>
            {/* Wide transparent hit target */}
            <path
              d={path}
              fill="none"
              stroke="transparent"
              strokeWidth={14}
              className="pointer-events-auto cursor-pointer"
              onPointerEnter={() => setHoveredId(edge.id)}
              onPointerLeave={() => setHoveredId((prev) => (prev === edge.id ? null : prev))}
              onPointerDown={(e) => {
                e.stopPropagation();
                onSelectEdge(edge.id);
              }}
              onClick={(e) => {
                e.stopPropagation();
                onSelectEdge(edge.id);
              }}
            />

            {/* Soft underglow when hovered or selected */}
            {(isHovered || isSelected) && (
              <path
                d={path}
                fill="none"
                stroke={strokeColor}
                strokeOpacity={isSelected ? 0.4 : 0.25}
                strokeWidth={7}
                strokeLinecap="round"
                filter="url(#sl-wire-glow)"
              />
            )}

            {/* Main cable */}
            <path
              d={path}
              fill="none"
              stroke={strokeColor}
              strokeOpacity={isSelected ? 1 : isHovered ? 0.95 : 0.78}
              strokeWidth={isSelected ? 2.8 : isHovered ? 2.4 : 2}
              strokeLinecap="round"
            />

            {/* Midpoint delete handle when selected */}
            {isSelected && (
              <g
                className="pointer-events-auto cursor-pointer"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onDeleteEdge(edge.id);
                }}
              >
                <circle
                  cx={midX}
                  cy={midY}
                  r={9}
                  fill="#1f1014"
                  stroke="#fb7185"
                  strokeWidth={1.5}
                />
                <path
                  d={`M ${midX - 3} ${midY - 3} L ${midX + 3} ${midY + 3} M ${midX + 3} ${midY - 3} L ${midX - 3} ${midY + 3}`}
                  stroke="#fecdd3"
                  strokeWidth={1.5}
                  strokeLinecap="round"
                />
              </g>
            )}
          </g>
        );
      })}

      {/* Live drag wire */}
      {liveWire && (() => {
        const x1 = liveWire.fromSide === 'output' ? liveWire.startX : liveWire.endX;
        const y1 = liveWire.fromSide === 'output' ? liveWire.startY : liveWire.endY;
        const x2 = liveWire.fromSide === 'output' ? liveWire.endX : liveWire.startX;
        const y2 = liveWire.fromSide === 'output' ? liveWire.endY : liveWire.startY;
        const { path } = makeBezierPath(x1, y1, x2, y2);
        const wireColor =
          liveWire.compatible === true
            ? '#34d399'
            : liveWire.compatible === false
              ? '#fb7185'
              : PORT_COLORS[liveWire.portType];
        return (
          <path
            d={path}
            fill="none"
            stroke={wireColor}
            strokeWidth={2.4}
            strokeDasharray="6 4"
            strokeLinecap="round"
            opacity={0.95}
          />
        );
      })()}
    </svg>
  );
};
