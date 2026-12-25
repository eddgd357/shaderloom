import { compileNodePreview } from '../core/compiler/glslCompiler';
import type {
  GraphEdge,
  GraphNode,
  RenderPassSpec,
  ShaderGraph,
  UniformSpec,
} from '../core/types';

interface PooledTarget {
  framebuffer: WebGLFramebuffer;
  texture: WebGLTexture;
  wrapMode: 'repeat' | 'clamp';
}

const THUMB_SIZE = 64;
const PREVIEW_TIME = 1.6;
const MAX_CACHE_ENTRIES = 256;

const FULLSCREEN_VERTEX_SHADER = `#version 300 es
out vec2 vUv;
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

function stableSerialize(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableSerialize).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b)
  );
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableSerialize(v)}`).join(',')}}`;
}

export class ThumbnailBaker {
  private canvas: HTMLCanvasElement | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private vertexShader: WebGLShader | null = null;
  private fallbackTexture: WebGLTexture | null = null;
  private targetPool: PooledTarget[] = [];

  private signatureCache = new Map<string, string>();
  private nodeSignatureMap = new Map<string, string>();
  private glUnavailable = false;
  private disposed = false;

  public bakeAll(graph: ShaderGraph, nodeIds: string[]): Record<string, string> {
    const out: Record<string, string> = {};
    if (this.disposed || nodeIds.length === 0) {
      return out;
    }

    const gl = this.ensureContext();
    if (!gl || !this.vao || !this.vertexShader) {
      return out;
    }

    const nodeMap = new Map<string, GraphNode>();
    for (const node of graph.nodes) {
      nodeMap.set(node.id, node);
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

    const computedSigs = new Map<string, string>();
    const activeNodeIds = new Set<string>(graph.nodes.map((n) => n.id));
    for (const cachedNodeId of this.nodeSignatureMap.keys()) {
      if (!activeNodeIds.has(cachedNodeId)) {
        this.nodeSignatureMap.delete(cachedNodeId);
      }
    }

    for (const nodeId of nodeIds) {
      const node = nodeMap.get(nodeId);
      if (!node) {
        continue;
      }

      const sig = this.computeNodeSignature(nodeId, nodeMap, incoming, computedSigs);
      const cached = this.signatureCache.get(sig);
      if (cached !== undefined) {
        // Refresh LRU order on cache hit.
        this.signatureCache.delete(sig);
        this.signatureCache.set(sig, cached);
        this.nodeSignatureMap.set(nodeId, sig);
        out[nodeId] = cached;
        continue;
      }

      const dataUrl = this.renderNodeThumbnail(graph, nodeId);
      if (dataUrl !== null) {
        this.setCached(sig, dataUrl);
        this.nodeSignatureMap.set(nodeId, sig);
        out[nodeId] = dataUrl;
      }
    }

    return out;
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;

    const gl = this.gl;
    if (gl) {
      for (const target of this.targetPool) {
        gl.deleteFramebuffer(target.framebuffer);
        gl.deleteTexture(target.texture);
      }
      if (this.fallbackTexture) {
        gl.deleteTexture(this.fallbackTexture);
      }
      if (this.vertexShader) {
        gl.deleteShader(this.vertexShader);
      }
      if (this.vao) {
        gl.deleteVertexArray(this.vao);
      }
      const loseExt = gl.getExtension('WEBGL_lose_context');
      if (loseExt) {
        loseExt.loseContext();
      }
    }

    this.targetPool = [];
    this.fallbackTexture = null;
    this.vertexShader = null;
    this.vao = null;
    this.gl = null;
    this.canvas = null;
    this.signatureCache.clear();
    this.nodeSignatureMap.clear();
  }

  private setCached(sig: string, dataUrl: string): void {
    this.signatureCache.set(sig, dataUrl);
    if (this.signatureCache.size > MAX_CACHE_ENTRIES) {
      const oldestKey = this.signatureCache.keys().next().value;
      if (oldestKey !== undefined) {
        this.signatureCache.delete(oldestKey);
      }
    }
  }

  private computeNodeSignature(
    nodeId: string,
    nodeMap: Map<string, GraphNode>,
    incoming: Map<string, GraphEdge[]>,
    memo: Map<string, string>,
    visiting = new Set<string>()
  ): string {
    const cached = memo.get(nodeId);
    if (cached !== undefined) {
      return cached;
    }
    if (visiting.has(nodeId)) {
      return `cycle:${nodeId}`;
    }

    const node = nodeMap.get(nodeId);
    if (!node) {
      return `missing:${nodeId}`;
    }

    visiting.add(nodeId);
    const inEdges = (incoming.get(nodeId) ?? [])
      .slice()
      .sort((a, b) => a.targetPort.localeCompare(b.targetPort) || a.source.localeCompare(b.source));

    const edgeParts: string[] = [];
    for (const edge of inEdges) {
      const srcSig = this.computeNodeSignature(edge.source, nodeMap, incoming, memo, visiting);
      edgeParts.push(`${edge.targetPort}<=${edge.sourcePort}@(${srcSig})`);
    }
    visiting.delete(nodeId);

    const sig = `${node.type}|${stableSerialize(node.params)}|[${edgeParts.join(';')}]`;
    memo.set(nodeId, sig);
    return sig;
  }

  private ensureContext(): WebGL2RenderingContext | null {
    if (this.gl) {
      return this.gl;
    }
    if (this.glUnavailable || typeof document === 'undefined') {
      return null;
    }

    const canvas = document.createElement('canvas');
    canvas.width = THUMB_SIZE;
    canvas.height = THUMB_SIZE;

    const gl = canvas.getContext('webgl2', {
      preserveDrawingBuffer: true,
      antialias: false,
      depth: false,
      stencil: false,
      alpha: false,
      premultipliedAlpha: false,
    });

    if (!gl) {
      this.glUnavailable = true;
      return null;
    }

    const vao = gl.createVertexArray();
    const vert = gl.createShader(gl.VERTEX_SHADER);
    if (!vao || !vert) {
      if (vao) gl.deleteVertexArray(vao);
      if (vert) gl.deleteShader(vert);
      this.glUnavailable = true;
      return null;
    }

    gl.shaderSource(vert, FULLSCREEN_VERTEX_SHADER);
    gl.compileShader(vert);
    if (!gl.getShaderParameter(vert, gl.COMPILE_STATUS)) {
      gl.deleteShader(vert);
      gl.deleteVertexArray(vao);
      this.glUnavailable = true;
      return null;
    }

    const fallback = gl.createTexture();
    if (!fallback) {
      gl.deleteShader(vert);
      gl.deleteVertexArray(vao);
      this.glUnavailable = true;
      return null;
    }

    gl.bindTexture(gl.TEXTURE_2D, fallback);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([255, 255, 255, 255])
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.bindTexture(gl.TEXTURE_2D, null);

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);

    this.canvas = canvas;
    this.gl = gl;
    this.vao = vao;
    this.vertexShader = vert;
    this.fallbackTexture = fallback;
    return gl;
  }

  private getPooledTarget(slot: number, wrapMode: 'repeat' | 'clamp'): PooledTarget | null {
    const gl = this.gl;
    if (!gl) {
      return null;
    }

    let entry = this.targetPool[slot];
    if (!entry) {
      const texture = gl.createTexture();
      const framebuffer = gl.createFramebuffer();
      if (!texture || !framebuffer) {
        if (texture) gl.deleteTexture(texture);
        if (framebuffer) gl.deleteFramebuffer(framebuffer);
        return null;
      }

      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA8,
        THUMB_SIZE,
        THUMB_SIZE,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        null
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

      const glWrap = wrapMode === 'repeat' ? gl.REPEAT : gl.CLAMP_TO_EDGE;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, glWrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, glWrap);

      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        texture,
        0
      );

      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, null);

      if (status !== gl.FRAMEBUFFER_COMPLETE) {
        gl.deleteFramebuffer(framebuffer);
        gl.deleteTexture(texture);
        return null;
      }

      entry = { framebuffer, texture, wrapMode };
      this.targetPool[slot] = entry;
      return entry;
    }

    if (entry.wrapMode !== wrapMode) {
      const glWrap = wrapMode === 'repeat' ? gl.REPEAT : gl.CLAMP_TO_EDGE;
      gl.bindTexture(gl.TEXTURE_2D, entry.texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, glWrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, glWrap);
      gl.bindTexture(gl.TEXTURE_2D, null);
      entry.wrapMode = wrapMode;
    }

    return entry;
  }

  private renderNodeThumbnail(graph: ShaderGraph, nodeId: string): string | null {
    const gl = this.gl;
    const canvas = this.canvas;
    if (!gl || !canvas || !this.vao || !this.vertexShader) {
      return null;
    }

    let compiled;
    try {
      compiled = compileNodePreview(graph, nodeId);
    } catch {
      return null;
    }

    if (!compiled.ok || compiled.passes.length === 0) {
      return null;
    }

    const passes = compiled.passes;
    const lastPass = passes[passes.length - 1];
    const programs: Array<{ pass: RenderPassSpec; program: WebGLProgram }> = [];
    const targetByPassIndex = new Map<number, PooledTarget>();

    try {
      for (const pass of passes) {
        const frag = gl.createShader(gl.FRAGMENT_SHADER);
        if (!frag) {
          return null;
        }
        gl.shaderSource(frag, pass.fragmentSource);
        gl.compileShader(frag);
        if (!gl.getShaderParameter(frag, gl.COMPILE_STATUS)) {
          gl.deleteShader(frag);
          return null;
        }

        const program = gl.createProgram();
        if (!program) {
          gl.deleteShader(frag);
          return null;
        }
        gl.attachShader(program, this.vertexShader);
        gl.attachShader(program, frag);
        gl.linkProgram(program);
        gl.deleteShader(frag);

        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
          gl.deleteProgram(program);
          return null;
        }

        programs.push({ pass, program });
      }

      // Allocate pooled FBO slots for every intermediate pass.
      let slot = 0;
      for (const { pass } of programs) {
        if (pass.index === lastPass.index) {
          continue;
        }
        const target = this.getPooledTarget(slot++, pass.wrapMode);
        if (!target) {
          return null;
        }
        targetByPassIndex.set(pass.index, target);
      }

      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(this.vao);
      gl.viewport(0, 0, THUMB_SIZE, THUMB_SIZE);

      for (const { pass, program } of programs) {
        const isFinal = pass.index === lastPass.index;
        const currentTarget = isFinal ? null : targetByPassIndex.get(pass.index) ?? null;

        if (!isFinal && !currentTarget) {
          return null;
        }

        gl.bindFramebuffer(
          gl.FRAMEBUFFER,
          currentTarget ? currentTarget.framebuffer : null
        );
        gl.useProgram(program);

        const uTime = gl.getUniformLocation(program, 'uTime');
        const uResolution = gl.getUniformLocation(program, 'uResolution');
        const uMouse = gl.getUniformLocation(program, 'uMouse');
        const uFrame = gl.getUniformLocation(program, 'uFrame');
        const uAudioBass = gl.getUniformLocation(program, 'uAudioBass');
        const uAudioMid = gl.getUniformLocation(program, 'uAudioMid');
        const uAudioTreble = gl.getUniformLocation(program, 'uAudioTreble');
        const uAudioLevel = gl.getUniformLocation(program, 'uAudioLevel');

        if (uTime !== null) gl.uniform1f(uTime, PREVIEW_TIME);
        if (uResolution !== null) gl.uniform2f(uResolution, THUMB_SIZE, THUMB_SIZE);
        if (uMouse !== null) gl.uniform2f(uMouse, 0.5, 0.5);
        if (uFrame !== null) gl.uniform1i(uFrame, 0);
        // Seed mild static audio bands so audio visualizer thumbnails look lively.
        if (uAudioBass !== null) gl.uniform1f(uAudioBass, 0.42);
        if (uAudioMid !== null) gl.uniform1f(uAudioMid, 0.28);
        if (uAudioTreble !== null) gl.uniform1f(uAudioTreble, 0.18);
        if (uAudioLevel !== null) gl.uniform1f(uAudioLevel, 0.32);

        let textureUnit = 0;
        for (const [samplerName, upstreamIdx] of Object.entries(pass.inputPasses)) {
          const loc = gl.getUniformLocation(program, samplerName);
          if (loc === null) {
            continue;
          }
          const upstreamTarget = targetByPassIndex.get(upstreamIdx);
          const isSelf = upstreamIdx === pass.index;
          gl.activeTexture(gl.TEXTURE0 + textureUnit);
          gl.bindTexture(
            gl.TEXTURE_2D,
            !isSelf && upstreamTarget ? upstreamTarget.texture : this.fallbackTexture
          );
          gl.uniform1i(loc, textureUnit);
          textureUnit += 1;
        }

        for (const uniform of pass.uniforms) {
          const loc = gl.getUniformLocation(program, uniform.name);
          if (loc === null) {
            continue;
          }
          textureUnit = this.uploadUniform(gl, uniform, loc, textureUnit);
        }

        gl.drawArrays(gl.TRIANGLES, 0, 3);

        for (let unit = 0; unit < textureUnit; unit++) {
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(gl.TEXTURE_2D, null);
        }
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return canvas.toDataURL('image/png');
    } catch {
      return null;
    } finally {
      for (const { program } of programs) {
        gl.deleteProgram(program);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindVertexArray(null);
    }
  }

  private uploadUniform(
    gl: WebGL2RenderingContext,
    spec: UniformSpec,
    location: WebGLUniformLocation,
    textureUnit: number
  ): number {
    const value = spec.value;
    switch (spec.glslType) {
      case 'float': {
        const num =
          typeof value === 'boolean'
            ? value
              ? 1
              : 0
            : typeof value === 'number'
              ? value
              : Number(value);
        gl.uniform1f(location, Number.isFinite(num) ? num : 0);
        return textureUnit;
      }
      case 'int': {
        const num =
          typeof value === 'boolean'
            ? value
              ? 1
              : 0
            : typeof value === 'number'
              ? value
              : Number(value);
        gl.uniform1i(location, Number.isFinite(num) ? Math.trunc(num) : 0);
        return textureUnit;
      }
      case 'vec2': {
        const arr = Array.isArray(value) ? value : [0, 0];
        gl.uniform2f(location, Number(arr[0]) || 0, Number(arr[1]) || 0);
        return textureUnit;
      }
      case 'vec3': {
        const arr = Array.isArray(value) ? value : [0, 0, 0];
        gl.uniform3f(
          location,
          Number(arr[0]) || 0,
          Number(arr[1]) || 0,
          Number(arr[2]) || 0
        );
        return textureUnit;
      }
      case 'vec4': {
        const arr = Array.isArray(value) ? value : [0, 0, 0, 1];
        gl.uniform4f(
          location,
          Number(arr[0]) || 0,
          Number(arr[1]) || 0,
          Number(arr[2]) || 0,
          Number(arr[3]) || 0
        );
        return textureUnit;
      }
      case 'sampler2D': {
        gl.activeTexture(gl.TEXTURE0 + textureUnit);
        gl.bindTexture(gl.TEXTURE_2D, this.fallbackTexture);
        gl.uniform1i(location, textureUnit);
        return textureUnit + 1;
      }
    }
  }
}
