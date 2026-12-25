import type {
  CompileResult,
  CompileTarget,
  GraphEdge,
  GraphNode,
  NodeCodegenContext,
  ParamSpec,
  PbrChannel,
  PortType,
  RenderPassSpec,
  ShaderGraph,
  UniformGlslType,
  UniformSpec,
} from '../types';
import { resolveGlslHelpers } from '../nodes/glslLib';
import { getNodeDefinition } from '../nodes/registry';
import {
  coerceGlsl,
  defaultExprForPort,
  fmtFloat,
  fmtInt,
  fmtVec2,
  fmtVec3,
  sanitizeGlslIdent,
} from './coercion';
import { validateGraph } from './validator';

const PBR_CHANNELS: Array<Exclude<PbrChannel, 'final'>> = [
  'albedo',
  'normal',
  'roughness',
  'height',
];

const SHADERTOY_BUFFERS = ['Buffer A', 'Buffer B', 'Buffer C', 'Buffer D'];

function getParamSpec(nodeType: string, paramId: string): ParamSpec | undefined {
  const def = getNodeDefinition(nodeType);
  return def?.params.find((p) => p.id === paramId);
}

function getParamValue(node: GraphNode, spec: ParamSpec): unknown {
  if (spec.id in node.params && node.params[spec.id] !== undefined) {
    return node.params[spec.id];
  }
  return spec.defaultValue;
}

function uniformTypeForParam(spec: ParamSpec): UniformGlslType | null {
  switch (spec.type) {
    case 'float':
      return 'float';
    case 'int':
      return 'int';
    case 'boolean':
      return 'int';
    case 'vec2':
      return 'vec2';
    case 'vec3':
      return 'vec3';
    case 'color':
      return 'vec3';
    case 'image':
      return 'sampler2D';
    case 'select':
    case 'colorRamp':
    case 'code':
      return null;
  }
}

function normalizeUniformValue(spec: ParamSpec, raw: unknown): unknown {
  switch (spec.type) {
    case 'float': {
      const n = Number(raw);
      return Number.isFinite(n) ? n : spec.defaultValue;
    }
    case 'int': {
      const n = Number(raw);
      return Number.isFinite(n) ? Math.round(n) : spec.defaultValue;
    }
    case 'boolean':
      return raw ? 1 : 0;
    case 'vec2': {
      const arr = Array.isArray(raw) ? raw : spec.defaultValue;
      return [
        Number.isFinite(Number(arr[0])) ? Number(arr[0]) : spec.defaultValue[0],
        Number.isFinite(Number(arr[1])) ? Number(arr[1]) : spec.defaultValue[1],
      ];
    }
    case 'vec3':
    case 'color': {
      const arr = Array.isArray(raw) ? raw : spec.defaultValue;
      return [
        Number.isFinite(Number(arr[0])) ? Number(arr[0]) : spec.defaultValue[0],
        Number.isFinite(Number(arr[1])) ? Number(arr[1]) : spec.defaultValue[1],
        Number.isFinite(Number(arr[2])) ? Number(arr[2]) : spec.defaultValue[2],
      ];
    }
    case 'image':
      return typeof raw === 'string' ? raw : '';
    case 'code':
      return typeof raw === 'string' ? raw : spec.defaultValue;
    case 'select':
    case 'colorRamp':
      return raw;
  }
}

function formatConstUniformGlsl(uniform: UniformSpec): string | null {
  switch (uniform.glslType) {
    case 'float':
      return `const float ${uniform.name} = ${fmtFloat(Number(uniform.value))};`;
    case 'int':
      return `const int ${uniform.name} = ${fmtInt(Number(uniform.value))};`;
    case 'vec2': {
      const a = Array.isArray(uniform.value) ? uniform.value : [0, 0];
      return `const vec2 ${uniform.name} = ${fmtVec2(Number(a[0] ?? 0), Number(a[1] ?? 0))};`;
    }
    case 'vec3': {
      const a = Array.isArray(uniform.value) ? uniform.value : [0, 0, 0];
      return `const vec3 ${uniform.name} = ${fmtVec3(
        Number(a[0] ?? 0),
        Number(a[1] ?? 0),
        Number(a[2] ?? 0)
      )};`;
    }
    case 'vec4': {
      const a = Array.isArray(uniform.value) ? uniform.value : [0, 0, 0, 1];
      return `const vec4 ${uniform.name} = vec4(${fmtFloat(Number(a[0] ?? 0))}, ${fmtFloat(
        Number(a[1] ?? 0)
      )}, ${fmtFloat(Number(a[2] ?? 0))}, ${fmtFloat(Number(a[3] ?? 1))});`;
    }
    case 'sampler2D':
      return null;
  }
}

function replaceBuiltinsForShadertoy(code: string): string {
  return code
    .replace(/\buTime\b/g, 'iTime')
    .replace(/\buResolution\b/g, 'iResolution.xy')
    .replace(/\buMouse\b/g, '(iMouse.xy / max(iResolution.xy, vec2(1.0)))');
}

interface EmittedStatement {
  nodeId: string;
  code: string;
}

interface PassBuilderState {
  helperKeys: Set<string>;
  statements: EmittedStatement[];
  uniforms: Map<string, UniformSpec>;
  inputPasses: Record<string, number>;
  inlineCache: Map<string, Record<string, string>>;
  passSamplerVars: Map<number, string>;
  usesAudio: boolean;
}

function createPassBuilderState(): PassBuilderState {
  return {
    helperKeys: new Set<string>(),
    statements: [],
    uniforms: new Map<string, UniformSpec>(),
    inputPasses: {},
    inlineCache: new Map<string, Record<string, string>>(),
    passSamplerVars: new Map<number, string>(),
    usesAudio: false,
  };
}

function assembleWebGl2Fragment(
  state: PassBuilderState,
  outExpr: string,
  outNodeId: string
): { source: string; lineToNode: Record<number, string>; uniforms: UniformSpec[] } {
  const lines: string[] = [];
  const lineToNode: Record<number, string> = {};
  const uniforms = Array.from(state.uniforms.values());

  const pushLine = (text: string, nodeId?: string): void => {
    lines.push(text);
    if (nodeId) {
      lineToNode[lines.length] = nodeId;
    }
  };

  pushLine('#version 300 es');
  pushLine('precision highp float;');
  pushLine('');
  pushLine('in vec2 vUv;');
  pushLine('out vec4 fragColor;');
  pushLine('');
  pushLine('uniform float uTime;');
  pushLine('uniform vec2 uResolution;');
  pushLine('uniform vec2 uMouse;');
  if (state.usesAudio) {
    pushLine('uniform float uAudioBass;');
    pushLine('uniform float uAudioMid;');
    pushLine('uniform float uAudioTreble;');
    pushLine('uniform float uAudioLevel;');
  }

  const passUniformNames = Object.keys(state.inputPasses).sort();
  for (const passUniform of passUniformNames) {
    pushLine(`uniform sampler2D ${passUniform};`);
  }

  for (const u of uniforms) {
    pushLine(`uniform ${u.glslType} ${u.name};`, u.nodeId);
  }

  const helpers = resolveGlslHelpers(state.helperKeys);
  if (helpers.code.trim().length > 0) {
    pushLine('');
    for (const hLine of helpers.code.split('\n')) {
      pushLine(hLine);
    }
  }

  pushLine('');
  pushLine('void main() {');
  for (const stmt of state.statements) {
    for (const sLine of stmt.code.split('\n')) {
      pushLine(`  ${sLine}`, stmt.nodeId);
    }
  }
  pushLine(`  fragColor = ${outExpr};`, outNodeId);
  pushLine('}');

  return {
    source: lines.join('\n'),
    lineToNode,
    uniforms,
  };
}

function assembleShadertoyFragment(
  pass: RenderPassSpec,
  state: PassBuilderState,
  outExpr: string,
  outNodeId: string,
  passIndexToBufferLabel: Map<number, string>,
  graphName: string
): { source: string; lineToNode: Record<number, string>; uniforms: UniformSpec[] } {
  const lines: string[] = [];
  const lineToNode: Record<number, string> = {};
  const uniforms = Array.from(state.uniforms.values());

  const pushLine = (text: string, nodeId?: string): void => {
    lines.push(text);
    if (nodeId) {
      lineToNode[lines.length] = nodeId;
    }
  };

  pushLine(`// ShaderLoom Export — ${graphName} (${pass.label})`);

  const channelMap = new Map<string, string>();
  let channelIdx = 0;

  const passUniformNames = Object.keys(state.inputPasses).sort();
  for (const uName of passUniformNames) {
    const srcPassIdx = state.inputPasses[uName];
    const bufLabel = passIndexToBufferLabel.get(srcPassIdx) ?? `Pass ${srcPassIdx}`;
    const channel = `iChannel${channelIdx++}`;
    channelMap.set(uName, channel);
    pushLine(`// Bind ${channel} <- ${bufLabel}`);
  }

  for (const u of uniforms) {
    if (u.glslType === 'sampler2D') {
      const channel = `iChannel${channelIdx++}`;
      channelMap.set(u.name, channel);
      pushLine(`// Bind ${channel} <- Image Texture (${u.nodeId}.${u.paramId})`, u.nodeId);
    }
  }

  const constLines: string[] = [];
  for (const u of uniforms) {
    const cLine = formatConstUniformGlsl(u);
    if (cLine) {
      constLines.push(cLine);
    }
  }
  if (constLines.length > 0) {
    pushLine('');
    for (const cLine of constLines) {
      pushLine(cLine);
    }
  }

  const helpers = resolveGlslHelpers(state.helperKeys);
  if (helpers.code.trim().length > 0) {
    pushLine('');
    for (const hLine of helpers.code.split('\n')) {
      pushLine(hLine);
    }
  }

  const applyChannelSub = (text: string): string => {
    let out = replaceBuiltinsForShadertoy(text);
    for (const [uName, ch] of channelMap.entries()) {
      out = out.replace(new RegExp(`\\b${uName}\\b`, 'g'), ch);
    }
    return out;
  };

  pushLine('');
  pushLine('void mainImage(out vec4 fragColor, in vec2 fragCoord) {');
  pushLine('  vec2 vUv = fragCoord / max(iResolution.xy, vec2(1.0));');
  if (state.usesAudio) {
    pushLine('  float uAudioBass = 0.5 + 0.5 * sin(iTime * 3.14159);');
    pushLine('  float uAudioMid = 0.5 + 0.5 * sin(iTime * 5.23599 + 1.1);');
    pushLine('  float uAudioTreble = 0.5 + 0.5 * sin(iTime * 8.37758 + 2.4);');
    pushLine('  float uAudioLevel = uAudioBass * 0.5 + uAudioMid * 0.32 + uAudioTreble * 0.18;');
  }
  for (const stmt of state.statements) {
    for (const sLine of stmt.code.split('\n')) {
      pushLine(`  ${applyChannelSub(sLine)}`, stmt.nodeId);
    }
  }
  pushLine(`  fragColor = ${applyChannelSub(outExpr)};`, outNodeId);
  pushLine('}');

  return {
    source: lines.join('\n'),
    lineToNode,
    uniforms,
  };
}

interface InternalPassRecord {
  spec: RenderPassSpec;
  state: PassBuilderState;
  outExpr: string;
  outNodeId: string;
}

export function compileGraph(
  graph: ShaderGraph,
  target: CompileTarget = 'webgl2'
): CompileResult {
  return compileGraphInternal(graph, target, false);
}

function compileGraphInternal(
  graph: ShaderGraph,
  target: CompileTarget,
  previewVec2AsRgb: boolean
): CompileResult {
  const diagnostics = validateGraph(graph);
  const hasErrors = diagnostics.some((d) => d.severity === 'error');
  if (hasErrors) {
    return {
      ok: false,
      target,
      passes: [],
      combinedSource: '',
      diagnostics,
      stats: {
        totalNodes: graph.nodes.length,
        activeNodes: 0,
        passCount: 0,
        uniformCount: 0,
      },
      pbrOutputs: {},
    };
  }

  const nodeMap = new Map<string, GraphNode>();
  const nodeIndexMap = new Map<string, number>();
  graph.nodes.forEach((node, idx) => {
    nodeMap.set(node.id, node);
    nodeIndexMap.set(node.id, idx);
  });

  const incoming = new Map<string, Map<string, GraphEdge>>();
  for (const node of graph.nodes) {
    incoming.set(node.id, new Map<string, GraphEdge>());
  }
  for (const edge of graph.edges) {
    incoming.get(edge.target)?.set(edge.targetPort, edge);
  }

  const mainOutputNode = graph.nodes.find((n) => n.type === 'mainOutput');
  if (!mainOutputNode) {
    return {
      ok: false,
      target,
      passes: [],
      combinedSource: '',
      diagnostics: [
        ...diagnostics,
        { severity: 'error', message: 'Missing mainOutput node.' },
      ],
      stats: {
        totalNodes: graph.nodes.length,
        activeNodes: 0,
        passCount: 0,
        uniformCount: 0,
      },
      pbrOutputs: {},
    };
  }

  // Backward reachability from mainOutput for dead-node elimination.
  const reachable = new Set<string>();
  const markReachable = (nodeId: string): void => {
    if (reachable.has(nodeId)) return;
    reachable.add(nodeId);
    const inEdges = incoming.get(nodeId);
    if (!inEdges) return;
    for (const edge of inEdges.values()) {
      markReachable(edge.source);
    }
  };
  markReachable(mainOutputNode.id);

  const internalPasses: InternalPassRecord[] = [];
  const sourcePassCache = new Map<string, number>();
  const pbrOutputs: Partial<Record<Exclude<PbrChannel, 'final'>, number>> = {};

  const getUniformNameFn = (node: GraphNode, state: PassBuilderState) => {
    const idx = nodeIndexMap.get(node.id) ?? 0;
    return (paramId: string): string => {
      const spec = getParamSpec(node.type, paramId);
      const uName = `u_n${idx}_${sanitizeGlslIdent(paramId)}`;
      if (!spec) {
        return uName;
      }
      const glslType = uniformTypeForParam(spec);
      if (!glslType) {
        return uName;
      }
      if (!state.uniforms.has(uName)) {
        state.uniforms.set(uName, {
          name: uName,
          glslType,
          nodeId: node.id,
          paramId,
          value: normalizeUniformValue(spec, getParamValue(node, spec)),
        });
      }
      return uName;
    };
  };

  const getVarNameFn = (node: GraphNode) => {
    const idx = nodeIndexMap.get(node.id) ?? 0;
    return (outputId: string): string => `sl_n${idx}_${sanitizeGlslIdent(outputId)}`;
  };

  const makeEffectiveParams = (node: GraphNode): Record<string, unknown> => {
    const def = getNodeDefinition(node.type);
    const params: Record<string, unknown> = {};
    if (def) {
      for (const spec of def.params) {
        params[spec.id] = getParamValue(node, spec);
      }
    }
    return params;
  };

  const ensurePassForPort = (
    nodeId: string,
    portId: string,
    wrapMode: 'repeat' | 'clamp',
    channel?: PbrChannel
  ): number => {
    const node = nodeMap.get(nodeId);
    if (!node) {
      throw new Error(`Missing node "${nodeId}" during pass compilation.`);
    }
    const def = getNodeDefinition(node.type);
    if (!def) {
      throw new Error(`Unknown node definition "${node.type}".`);
    }

    const cacheKey = def.requiresPass ? `${nodeId}::*` : `${nodeId}::${portId}`;
    const existing = sourcePassCache.get(cacheKey);
    if (existing !== undefined) {
      if (channel && !internalPasses[existing].spec.channel) {
        internalPasses[existing].spec.channel = channel;
      }
      return existing;
    }

    if (def.requiresPass && def.emitPassShader) {
      const state = createPassBuilderState();
      if (def.helperKeys) {
        for (const k of def.helperKeys) state.helperKeys.add(k);
      }

      const inEdges = incoming.get(node.id);
      const inputs: Record<string, string> = {};
      const inputConnected: Record<string, boolean> = {};
      const boundSamplers = new Map<string, string>();
      const effectiveWrap = def.type === 'heightToNormal' ? 'repeat' : 'clamp';

      const getPassSampler = (inputId: string): string => {
        const cachedSampler = boundSamplers.get(inputId);
        if (cachedSampler) {
          return cachedSampler;
        }
        const edge = inEdges?.get(inputId);
        let upstreamIndex: number;
        if (edge) {
          upstreamIndex = ensurePassForPort(edge.source, edge.sourcePort, effectiveWrap);
        } else {
          // Unconnected input to a pass node gets a clean constant fallback pass.
          const portSpec = def.inputs.find((p) => p.id === inputId);
          const fallbackExpr = portSpec
            ? coerceGlsl(defaultExprForPort(portSpec), portSpec.type, 'vec4')
            : 'vec4(0.0, 0.0, 0.0, 1.0)';
          const fbState = createPassBuilderState();
          const fbIndex = internalPasses.length;
          const fbSpec: RenderPassSpec = {
            id: `pass_${fbIndex}_${sanitizeGlslIdent(node.id)}_${sanitizeGlslIdent(inputId)}_fb`,
            index: fbIndex,
            nodeId: node.id,
            label: `${def.label} (${inputId} default)`,
            fragmentSource: '',
            inputPasses: {},
            uniforms: [],
            lineToNode: {},
            wrapMode: effectiveWrap,
          };
          internalPasses.push({
            spec: fbSpec,
            state: fbState,
            outExpr: fallbackExpr,
            outNodeId: node.id,
          });
          upstreamIndex = fbIndex;
        }
        const samplerName = `u_pass_${upstreamIndex}`;
        state.inputPasses[samplerName] = upstreamIndex;
        if (internalPasses[upstreamIndex]?.state.usesAudio) {
          state.usesAudio = true;
        }
        boundSamplers.set(inputId, samplerName);
        return samplerName;
      };

      for (const port of def.inputs) {
        const edge = inEdges?.get(port.id);
        inputConnected[port.id] = Boolean(edge);
        if (edge) {
          inputs[port.id] = defaultExprForPort(port);
        } else {
          inputs[port.id] = defaultExprForPort(port);
        }
      }

      const ctx: NodeCodegenContext = {
        nodeId: node.id,
        nodeIndex: nodeIndexMap.get(node.id) ?? 0,
        inputs,
        inputConnected,
        params: makeEffectiveParams(node),
        uniformName: getUniformNameFn(node, state),
        varName: getVarNameFn(node),
        getPassSampler,
        target,
        markUsesAudio: () => {
          state.usesAudio = true;
        },
      };

      const passRes = def.emitPassShader(ctx);
      if (passRes.helperKeys) {
        for (const k of passRes.helperKeys) state.helperKeys.add(k);
      }
      state.statements.push({ nodeId: node.id, code: passRes.fragmentBody });

      const passIndex = internalPasses.length;
      const spec: RenderPassSpec = {
        id: `pass_${passIndex}_${sanitizeGlslIdent(node.id)}`,
        index: passIndex,
        nodeId: node.id,
        label: node.label ?? def.label,
        fragmentSource: '',
        inputPasses: { ...state.inputPasses },
        uniforms: [],
        lineToNode: {},
        wrapMode: passRes.wrapMode ?? wrapMode,
        channel,
      };
      internalPasses.push({
        spec,
        state,
        outExpr: 'slOut',
        outNodeId: node.id,
      });
      sourcePassCache.set(cacheKey, passIndex);
      return passIndex;
    }

    // Standard non-pass node compiled into a dedicated upstream/channel pass.
    const state = createPassBuilderState();
    const outputs = evalNodeInline(node.id, state, wrapMode);
    const outPortSpec = def.outputs.find((p) => p.id === portId);
    const rawExpr = outputs[portId] ?? (outPortSpec ? defaultExprForPort(outPortSpec) : '0.0');
    const outPortType: PortType = outPortSpec?.type ?? 'float';
    const outExpr =
      outPortType === 'float'
        ? `vec4(vec3(${rawExpr}), 1.0)`
        : coerceGlsl(rawExpr, outPortType, 'vec4');

    const passIndex = internalPasses.length;
    const spec: RenderPassSpec = {
      id: `pass_${passIndex}_${sanitizeGlslIdent(node.id)}_${sanitizeGlslIdent(portId)}`,
      index: passIndex,
      nodeId: node.id,
      label: channel ? `${channel.toUpperCase()} Channel` : (node.label ?? def.label),
      fragmentSource: '',
      inputPasses: { ...state.inputPasses },
      uniforms: [],
      lineToNode: {},
      wrapMode,
      channel,
    };
    internalPasses.push({
      spec,
      state,
      outExpr,
      outNodeId: node.id,
    });
    sourcePassCache.set(cacheKey, passIndex);
    return passIndex;
  };

  const evalNodeInline = (
    nodeId: string,
    state: PassBuilderState,
    preferredWrap: 'repeat' | 'clamp'
  ): Record<string, string> => {
    const cached = state.inlineCache.get(nodeId);
    if (cached) {
      return cached;
    }
    const node = nodeMap.get(nodeId);
    if (!node) {
      return {};
    }
    const def = getNodeDefinition(node.type);
    if (!def) {
      return {};
    }

    // Multi-pass nodes sample their offscreen pass texture instead of running inline.
    if (def.requiresPass) {
      const upstreamIdx = ensurePassForPort(
        node.id,
        def.outputs[0]?.id ?? 'color',
        def.type === 'heightToNormal' ? 'repeat' : 'clamp'
      );
      const samplerName = `u_pass_${upstreamIdx}`;
      state.inputPasses[samplerName] = upstreamIdx;
      if (internalPasses[upstreamIdx]?.state.usesAudio) {
        state.usesAudio = true;
      }
      let sampleVar = state.passSamplerVars.get(upstreamIdx);
      if (!sampleVar) {
        sampleVar = `sl_ps_${upstreamIdx}`;
        state.passSamplerVars.set(upstreamIdx, sampleVar);
        state.statements.push({
          nodeId: node.id,
          code: `vec4 ${sampleVar} = texture(${samplerName}, vUv);`,
        });
      }
      const outputs: Record<string, string> = {};
      for (const outPort of def.outputs) {
        outputs[outPort.id] = coerceGlsl(sampleVar, 'vec4', outPort.type);
      }
      state.inlineCache.set(nodeId, outputs);
      return outputs;
    }

    if (def.helperKeys) {
      for (const k of def.helperKeys) state.helperKeys.add(k);
    }

    const inEdges = incoming.get(node.id);
    const inputs: Record<string, string> = {};
    const inputConnected: Record<string, boolean> = {};

    for (const port of def.inputs) {
      const edge = inEdges?.get(port.id);
      if (edge) {
        const srcNode = nodeMap.get(edge.source);
        const srcDef = srcNode ? getNodeDefinition(srcNode.type) : undefined;
        const srcPort = srcDef?.outputs.find((p) => p.id === edge.sourcePort);
        const srcOutputs = evalNodeInline(edge.source, state, preferredWrap);
        const rawExpr = srcOutputs[edge.sourcePort] ?? defaultExprForPort(port);
        inputs[port.id] = srcPort
          ? coerceGlsl(rawExpr, srcPort.type, port.type)
          : rawExpr;
        inputConnected[port.id] = true;
      } else {
        inputs[port.id] = defaultExprForPort(port);
        inputConnected[port.id] = false;
      }
    }

    if (!def.emitCode) {
      state.inlineCache.set(nodeId, {});
      return {};
    }

    const ctx: NodeCodegenContext = {
      nodeId: node.id,
      nodeIndex: nodeIndexMap.get(node.id) ?? 0,
      inputs,
      inputConnected,
      params: makeEffectiveParams(node),
      uniformName: getUniformNameFn(node, state),
      varName: getVarNameFn(node),
      getPassSampler: () => '',
      target,
      markUsesAudio: () => {
        state.usesAudio = true;
      },
    };

    const emitted = def.emitCode(ctx);
    if (emitted.code.trim().length > 0) {
      state.statements.push({ nodeId: node.id, code: emitted.code });
    }
    state.inlineCache.set(nodeId, emitted.outputs);
    return emitted.outputs;
  };

  // Emit optional PBR channel passes before final so `passes[passes.length - 1]` is always final.
  const outputEdges = incoming.get(mainOutputNode.id);
  for (const channel of PBR_CHANNELS) {
    const edge = outputEdges?.get(channel);
    if (edge) {
      const idx = ensurePassForPort(edge.source, edge.sourcePort, 'repeat', channel);
      pbrOutputs[channel] = idx;
    }
  }

  // Emit the final display pass.
  const finalState = createPassBuilderState();
  finalState.helperKeys.add('pbrHelpers');

  const colorEdge =
    outputEdges?.get('color') ??
    outputEdges?.get('albedo') ??
    outputEdges?.get('normal') ??
    outputEdges?.get('height');

  let baseColorExpr = 'vec3(0.0)';
  if (colorEdge) {
    const srcNode = nodeMap.get(colorEdge.source);
    const srcDef = srcNode ? getNodeDefinition(srcNode.type) : undefined;
    const srcPort = srcDef?.outputs.find((p) => p.id === colorEdge.sourcePort);
    const srcOutputs = evalNodeInline(colorEdge.source, finalState, 'clamp');
    const raw = srcOutputs[colorEdge.sourcePort] ?? 'vec3(0.0)';
    if (previewVec2AsRgb && srcPort?.type === 'vec2') {
      baseColorExpr = `vec3((${raw}).x, (${raw}).y, 0.5)`;
    } else {
      baseColorExpr = srcPort ? coerceGlsl(raw, srcPort.type, 'vec3') : raw;
    }
  }

  const outParams = makeEffectiveParams(mainOutputNode);
  const getOutUniform = getUniformNameFn(mainOutputNode, finalState);
  const exposureUniform = getOutUniform('exposure');
  const gammaUniform = getOutUniform('gamma');
  const toneMapMode = String(outParams.toneMap ?? 'aces');

  const finalColorLines: string[] = [
    `vec3 sl_final = max(${baseColorExpr}, vec3(0.0)) * ${exposureUniform};`,
  ];
  if (toneMapMode === 'aces') {
    finalColorLines.push('sl_final = sl_toneMapAces(sl_final);');
  } else if (toneMapMode === 'reinhard') {
    finalColorLines.push('sl_final = sl_toneMapReinhard(sl_final);');
  } else {
    finalColorLines.push('sl_final = clamp(sl_final, 0.0, 1.0);');
  }
  finalColorLines.push(
    `sl_final = pow(max(sl_final, vec3(0.0)), vec3(1.0 / max(${gammaUniform}, 0.1)));`
  );
  finalState.statements.push({
    nodeId: mainOutputNode.id,
    code: finalColorLines.join('\n'),
  });

  const finalIndex = internalPasses.length;
  const finalSpec: RenderPassSpec = {
    id: `pass_${finalIndex}_final`,
    index: finalIndex,
    nodeId: mainOutputNode.id,
    label: 'Final Output',
    fragmentSource: '',
    inputPasses: { ...finalState.inputPasses },
    uniforms: [],
    lineToNode: {},
    wrapMode: 'clamp',
    channel: 'final',
  };
  internalPasses.push({
    spec: finalSpec,
    state: finalState,
    outExpr: 'vec4(sl_final, 1.0)',
    outNodeId: mainOutputNode.id,
  });

  // For Shadertoy target, determine which passes feed into the final image pass.
  const finalReachablePasses: number[] = [];
  const passVisited = new Set<number>();
  const collectPassDeps = (idx: number): void => {
    if (passVisited.has(idx)) return;
    passVisited.add(idx);
    const rec = internalPasses[idx];
    for (const depIdx of Object.values(rec.spec.inputPasses)) {
      collectPassDeps(depIdx);
    }
    finalReachablePasses.push(idx);
  };
  collectPassDeps(finalIndex);

  const passIndexToBufferLabel = new Map<number, string>();
  let bufCounter = 0;
  for (const pIdx of finalReachablePasses) {
    if (pIdx === finalIndex) {
      passIndexToBufferLabel.set(pIdx, 'Image');
    } else {
      const label = SHADERTOY_BUFFERS[bufCounter] ?? `Buffer ${bufCounter + 1}`;
      passIndexToBufferLabel.set(pIdx, label);
      bufCounter++;
    }
  }

  let totalUniforms = 0;
  for (const rec of internalPasses) {
    rec.spec.usesAudio = rec.state.usesAudio;
    const assembled =
      target === 'shadertoy'
        ? assembleShadertoyFragment(
            rec.spec,
            rec.state,
            rec.outExpr,
            rec.outNodeId,
            passIndexToBufferLabel,
            graph.name
          )
        : assembleWebGl2Fragment(rec.state, rec.outExpr, rec.outNodeId);
    rec.spec.fragmentSource = assembled.source;
    rec.spec.lineToNode = assembled.lineToNode;
    rec.spec.uniforms = assembled.uniforms;
    totalUniforms += assembled.uniforms.length;
  }

  const passes = internalPasses.map((r) => r.spec);
  let combinedSource: string;
  if (target === 'shadertoy') {
    if (finalReachablePasses.length <= 1) {
      combinedSource = passes[finalIndex].fragmentSource;
    } else {
      combinedSource = finalReachablePasses
        .map((idx) => {
          const title = passIndexToBufferLabel.get(idx) ?? `Pass ${idx}`;
          return `// === ${title} ===\n${passes[idx].fragmentSource}`;
        })
        .join('\n\n');
    }
  } else if (passes.length === 1) {
    combinedSource = passes[0].fragmentSource;
  } else {
    combinedSource = passes
      .map((p) => `// === Pass ${p.index}: ${p.label} ===\n${p.fragmentSource}`)
      .join('\n\n');
  }

  return {
    ok: true,
    target,
    passes,
    combinedSource,
    diagnostics,
    stats: {
      totalNodes: graph.nodes.length,
      activeNodes: reachable.size,
      passCount: passes.length,
      uniformCount: totalUniforms,
    },
    pbrOutputs,
  };
}

const PREVIEW_PORT_PRIORITY: PortType[] = ['vec3', 'vec4', 'float', 'vec2'];

/**
 * Compiles a lightweight standalone 2D preview shader rooted at `targetNodeId`
 * so thumbnails can be baked for any individual node on the canvas.
 */
export function compileNodePreview(
  graph: ShaderGraph,
  targetNodeId: string
): CompileResult {
  const emptyStats = {
    totalNodes: graph.nodes.length,
    activeNodes: 0,
    passCount: 0,
    uniformCount: 0,
  };

  const targetNode = graph.nodes.find((n) => n.id === targetNodeId);
  if (!targetNode) {
    return {
      ok: false,
      target: 'webgl2',
      passes: [],
      combinedSource: '',
      diagnostics: [
        {
          severity: 'error',
          message: `Node "${targetNodeId}" not found for preview compilation.`,
          nodeId: targetNodeId,
        },
      ],
      stats: emptyStats,
      pbrOutputs: {},
    };
  }

  const def = getNodeDefinition(targetNode.type);
  if (!def) {
    return {
      ok: false,
      target: 'webgl2',
      passes: [],
      combinedSource: '',
      diagnostics: [
        {
          severity: 'error',
          message: `Unknown node type "${targetNode.type}".`,
          nodeId: targetNodeId,
        },
      ],
      stats: emptyStats,
      pbrOutputs: {},
    };
  }

  const incoming = new Map<string, GraphEdge[]>();
  for (const edge of graph.edges) {
    const list = incoming.get(edge.target);
    if (list) {
      list.push(edge);
    } else {
      incoming.set(edge.target, [edge]);
    }
  }

  // Keep only the upstream subgraph feeding targetNodeId so unrelated broken nodes never block previews.
  const keepIds = new Set<string>();
  const collectUpstream = (nodeId: string): void => {
    if (keepIds.has(nodeId)) return;
    keepIds.add(nodeId);
    const inEdges = incoming.get(nodeId);
    if (!inEdges) return;
    for (const edge of inEdges) {
      collectUpstream(edge.source);
    }
  };
  collectUpstream(targetNodeId);

  if (targetNode.type === 'mainOutput') {
    const nodes = graph.nodes
      .filter((n) => keepIds.has(n.id))
      .map((n) =>
        n.id === targetNodeId
          ? {
              ...n,
              params: {
                ...n.params,
                toneMap: 'aces',
                exposure: 1.0,
                gamma: 1.0,
              },
            }
          : n
      );
    const hasColorEdge = graph.edges.some(
      (e) => e.target === targetNodeId && e.targetPort === 'color'
    );
    const edges = graph.edges.filter(
      (e) =>
        keepIds.has(e.source) &&
        keepIds.has(e.target) &&
        !(
          hasColorEdge &&
          e.target === targetNodeId &&
          PBR_CHANNELS.includes(e.targetPort as Exclude<PbrChannel, 'final'>)
        )
    );
    const previewGraph: ShaderGraph = {
      version: graph.version,
      id: `${graph.id}_preview_${sanitizeGlslIdent(targetNodeId)}`,
      name: `${graph.name} Preview`,
      nodes,
      edges,
    };
    return compileGraphInternal(previewGraph, 'webgl2', false);
  }

  let primaryPort = undefined;
  for (const portType of PREVIEW_PORT_PRIORITY) {
    const found = def.outputs.find((p) => p.type === portType);
    if (found) {
      primaryPort = found;
      break;
    }
  }

  if (!primaryPort) {
    return {
      ok: false,
      target: 'webgl2',
      passes: [],
      combinedSource: '',
      diagnostics: [
        {
          severity: 'warning',
          message: `Preview unavailable for node "${targetNodeId}" (${targetNode.type}): no visual output port.`,
          nodeId: targetNodeId,
        },
      ],
      stats: emptyStats,
      pbrOutputs: {},
    };
  }

  // Pick a virtual mainOutput node ID guaranteed not to collide with any existing node.
  let virtualOutId = '__sl_preview_out__';
  const existingIds = new Set(graph.nodes.map((n) => n.id));
  while (existingIds.has(virtualOutId)) {
    virtualOutId = `_${virtualOutId}`;
  }

  const upstreamNodes = graph.nodes.filter(
    (n) => keepIds.has(n.id) && n.type !== 'mainOutput'
  );
  const upstreamNodeIdSet = new Set(upstreamNodes.map((n) => n.id));
  const upstreamEdges = graph.edges.filter(
    (e) => upstreamNodeIdSet.has(e.source) && upstreamNodeIdSet.has(e.target)
  );

  let virtualEdgeId = '__sl_preview_edge__';
  const existingEdgeIds = new Set(graph.edges.map((e) => e.id));
  while (existingEdgeIds.has(virtualEdgeId)) {
    virtualEdgeId = `_${virtualEdgeId}`;
  }

  const virtualOutNode: GraphNode = {
    id: virtualOutId,
    type: 'mainOutput',
    position: { x: targetNode.position.x + 260, y: targetNode.position.y },
    params: {
      toneMap: 'aces',
      exposure: 1.0,
      gamma: 1.0,
    },
  };

  const previewGraph: ShaderGraph = {
    version: graph.version,
    id: `${graph.id}_preview_${sanitizeGlslIdent(targetNodeId)}`,
    name: `${graph.name} Preview`,
    nodes: [...upstreamNodes, virtualOutNode],
    edges: [
      ...upstreamEdges,
      {
        id: virtualEdgeId,
        source: targetNodeId,
        sourcePort: primaryPort.id,
        target: virtualOutId,
        targetPort: 'color',
      },
    ],
  };

  return compileGraphInternal(
    previewGraph,
    'webgl2',
    primaryPort.type === 'vec2'
  );
}
