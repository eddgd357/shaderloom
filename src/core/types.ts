export type PortType = 'float' | 'vec2' | 'vec3' | 'vec4' | 'sampler2D';

export type NodeCategory =
  | 'inputs'
  | 'noise'
  | 'sdf'
  | 'raymarch'
  | 'math'
  | 'color'
  | 'audio'
  | 'effects'
  | 'output';

export type PreviewMode = '2d' | 'sphere' | 'cube' | 'torus' | 'plane';

export type EnvironmentPreset = 'studio' | 'sunset' | 'cyber' | 'obsidian';

export interface AudioBands {
  bass: number;
  mid: number;
  treble: number;
  level: number;
  bins: number[];
}

export interface NodeGroup {
  id: string;
  label: string;
  color: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export type PbrChannel = 'final' | 'albedo' | 'normal' | 'roughness' | 'height';

export type CompileTarget = 'webgl2' | 'shadertoy';

export interface ColorRampStop {
  position: number;
  color: [number, number, number];
}

export interface SelectOption {
  label: string;
  value: string | number;
}

export interface FloatParamSpec {
  id: string;
  label: string;
  type: 'float';
  defaultValue: number;
  min: number;
  max: number;
  step: number;
  description?: string;
}

export interface IntParamSpec {
  id: string;
  label: string;
  type: 'int';
  defaultValue: number;
  min: number;
  max: number;
  step: number;
  description?: string;
}

export interface Vec2ParamSpec {
  id: string;
  label: string;
  type: 'vec2';
  defaultValue: [number, number];
  min?: number;
  max?: number;
  step?: number;
  description?: string;
}

export interface Vec3ParamSpec {
  id: string;
  label: string;
  type: 'vec3';
  defaultValue: [number, number, number];
  min?: number;
  max?: number;
  step?: number;
  description?: string;
}

export interface ColorParamSpec {
  id: string;
  label: string;
  type: 'color';
  defaultValue: [number, number, number];
  description?: string;
}

export interface SelectParamSpec {
  id: string;
  label: string;
  type: 'select';
  defaultValue: string | number;
  options: SelectOption[];
  description?: string;
}

export interface BooleanParamSpec {
  id: string;
  label: string;
  type: 'boolean';
  defaultValue: boolean;
  description?: string;
}

export interface ColorRampParamSpec {
  id: string;
  label: string;
  type: 'colorRamp';
  defaultValue: ColorRampStop[];
  description?: string;
}

export interface ImageParamSpec {
  id: string;
  label: string;
  type: 'image';
  defaultValue: string;
  description?: string;
}

export interface CodeParamSpec {
  id: string;
  label: string;
  type: 'code';
  defaultValue: string;
  placeholder?: string;
  description?: string;
}

export type ParamSpec =
  | FloatParamSpec
  | IntParamSpec
  | Vec2ParamSpec
  | Vec3ParamSpec
  | ColorParamSpec
  | SelectParamSpec
  | BooleanParamSpec
  | ColorRampParamSpec
  | ImageParamSpec
  | CodeParamSpec;

export interface PortSpec {
  id: string;
  label: string;
  type: PortType;
  defaultValue?: number | number[];
}

export type UniformGlslType =
  | 'float'
  | 'vec2'
  | 'vec3'
  | 'vec4'
  | 'int'
  | 'sampler2D';

export interface UniformSpec {
  name: string;
  glslType: UniformGlslType;
  nodeId: string;
  paramId: string;
  value: unknown;
}

export interface NodeCodegenContext {
  nodeId: string;
  nodeIndex: number;
  inputs: Record<string, string>;
  inputConnected: Record<string, boolean>;
  params: Record<string, unknown>;
  uniformName: (paramId: string) => string;
  varName: (outputId: string) => string;
  getPassSampler: (inputId: string) => string;
  target: CompileTarget;
  markUsesAudio?: () => void;
}

export interface NodeCodegenResult {
  code: string;
  outputs: Record<string, string>;
}

export interface PassShaderResult {
  /**
   * Statements computing `vec4 slOut` inside the pass `main()`.
   * Available built-ins: `vUv` (vec2), `uTime` (float), `uResolution` (vec2), `uMouse` (vec2),
   * upstream pass samplers via `ctx.getPassSampler(inputId)`, and uniforms via `ctx.uniformName(paramId)`.
   */
  fragmentBody: string;
  wrapMode?: 'repeat' | 'clamp';
  helperKeys?: string[];
}

export interface NodeDefinition {
  type: string;
  label: string;
  category: NodeCategory;
  description: string;
  inputs: PortSpec[];
  outputs: PortSpec[];
  params: ParamSpec[];
  /**
   * When true, the compiler partitions this node into its own offscreen FBO render pass
   * so neighboring pixels can be sampled (e.g., Sobel normals, blur, bloom, chromatic aberration, CRT).
   */
  requiresPass?: boolean;
  /** Keys referencing reusable GLSL helper chunks in `src/core/nodes/glslLib.ts`. */
  helperKeys?: string[];
  emitCode?: (ctx: NodeCodegenContext) => NodeCodegenResult;
  emitPassShader?: (ctx: NodeCodegenContext) => PassShaderResult;
}

export interface GraphNode {
  id: string;
  type: string;
  position: { x: number; y: number };
  params: Record<string, unknown>;
  label?: string;
}

export interface GraphEdge {
  id: string;
  source: string;
  sourcePort: string;
  target: string;
  targetPort: string;
}

export interface ShaderGraph {
  version: 1 | 2;
  id: string;
  name: string;
  description?: string;
  nodes: GraphNode[];
  edges: GraphEdge[];
  groups?: NodeGroup[];
}

export interface CompileDiagnostic {
  severity: 'error' | 'warning';
  message: string;
  nodeId?: string;
  edgeId?: string;
  line?: number;
}

export interface RenderPassSpec {
  id: string;
  index: number;
  nodeId: string;
  label: string;
  fragmentSource: string;
  /** Maps sampler uniform name (e.g. `u_pass_0`) to upstream RenderPassSpec.index. */
  inputPasses: Record<string, number>;
  uniforms: UniformSpec[];
  /** Maps 1-indexed GLSL fragment shader line number to originating graph node ID. */
  lineToNode: Record<number, string>;
  wrapMode: 'repeat' | 'clamp';
  channel?: PbrChannel;
  usesAudio?: boolean;
}

export interface CompileStats {
  totalNodes: number;
  activeNodes: number;
  passCount: number;
  uniformCount: number;
}

export interface CompileResult {
  ok: boolean;
  target: CompileTarget;
  passes: RenderPassSpec[];
  combinedSource: string;
  diagnostics: CompileDiagnostic[];
  stats: CompileStats;
  /** Maps connected PBR channel to the RenderPassSpec index producing it. */
  pbrOutputs: Partial<Record<Exclude<PbrChannel, 'final'>, number>>;
}

export interface PresetDefinition {
  id: string;
  name: string;
  category: string;
  description: string;
  graph: ShaderGraph;
}

export interface TelemetryStats {
  fps: number;
  frameMs: number;
  width: number;
  height: number;
}

export const PORT_COLORS: Record<PortType, string> = {
  float: '#38bdf8',
  vec2: '#34d399',
  vec3: '#fbbf24',
  vec4: '#fb7185',
  sampler2D: '#c084fc',
};

export const CATEGORY_META: Record<
  NodeCategory,
  { label: string; accent: string; description: string }
> = {
  inputs: {
    label: 'Inputs',
    accent: '#38bdf8',
    description: 'Coordinates, time, constants, and image textures',
  },
  noise: {
    label: 'Noise & Patterns',
    accent: '#a78bfa',
    description: 'Procedural noise fields, FBM, Voronoi, and geometric patterns',
  },
  sdf: {
    label: 'SDF Shapes',
    accent: '#2dd4bf',
    description: 'Signed distance primitives, smooth booleans, and renderers',
  },
  raymarch: {
    label: '3D Raymarching',
    accent: '#f472b6',
    description: 'Real-time 3D volumetric sculptures, fractals, metaballs, and canyons',
  },
  math: {
    label: 'Math & Vectors',
    accent: '#60a5fa',
    description: 'Arithmetic, interpolation, trigonometry, custom GLSL, and vector wiring',
  },
  color: {
    label: 'Color & Blending',
    accent: '#fbbf24',
    description: 'Color ramps, cosine palettes, HSV grading, and blend modes',
  },
  audio: {
    label: 'Audio Reactive',
    accent: '#22d3ee',
    description: 'Live WebAudio bass, mid, treble bands and reactive visualizers',
  },
  effects: {
    label: 'Effects & PBR',
    accent: '#fb7185',
    description: 'Multi-pass normals, lighting, glow, aberration, and retro filters',
  },
  output: {
    label: 'Output',
    accent: '#34d399',
    description: 'Final frame output and optional PBR material channels',
  },
};
