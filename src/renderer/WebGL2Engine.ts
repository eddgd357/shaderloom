import type {
  CompileDiagnostic,
  CompileResult,
  PbrChannel,
  RenderPassSpec,
  TelemetryStats,
  UniformSpec,
} from '../core/types';

export interface WebGL2EngineCallbacks {
  onDiagnostics?: (diagnostics: CompileDiagnostic[]) => void;
  onTelemetry?: (stats: TelemetryStats) => void;
  onContextLost?: (lost: boolean) => void;
}

export type ImageTextureSource =
  | HTMLImageElement
  | ImageBitmap
  | HTMLCanvasElement;

interface FramebufferTarget {
  framebuffer: WebGLFramebuffer;
  texture: WebGLTexture;
  width: number;
  height: number;
  wrapMode: 'repeat' | 'clamp';
}

interface CompiledPass {
  spec: RenderPassSpec;
  program: WebGLProgram;
  uTime: WebGLUniformLocation | null;
  uResolution: WebGLUniformLocation | null;
  uMouse: WebGLUniformLocation | null;
  uFrame: WebGLUniformLocation | null;
  passSamplers: Array<{
    name: string;
    upstreamIndex: number;
    location: WebGLUniformLocation | null;
  }>;
  uniforms: Array<{
    spec: UniformSpec;
    location: WebGLUniformLocation | null;
  }>;
}

const FULLSCREEN_VERTEX_SHADER = `#version 300 es
out vec2 vUv;
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

const BLIT_FRAGMENT_SHADER = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uBlitTex;
void main() { fragColor = texture(uBlitTex, vUv); }`;

const TELEMETRY_INTERVAL_MS = 500;
const MAX_DELTA_SECONDS = 0.25;
const ERROR_LINE_REGEX = /ERROR:\s*\d+:(\d+):/gi;
const WARNING_LINE_REGEX = /WARNING:\s*\d+:(\d+):/gi;

function isSourceReady(source: ImageTextureSource): boolean {
  if (typeof HTMLImageElement !== 'undefined' && source instanceof HTMLImageElement) {
    return source.complete && source.naturalWidth > 0 && source.naturalHeight > 0;
  }
  return source.width > 0 && source.height > 0;
}

function parseShaderInfoLog(
  infoLog: string,
  pass: RenderPassSpec,
  stageLabel: string
): CompileDiagnostic[] {
  const diagnostics: CompileDiagnostic[] = [];
  const trimmedLog = infoLog.trim();
  if (!trimmedLog) {
    diagnostics.push({
      severity: 'error',
      message: `[${pass.label}] ${stageLabel} shader compilation failed.`,
      nodeId: pass.nodeId,
    });
    return diagnostics;
  }

  const lines = trimmedLog.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line === '\0') {
      continue;
    }

    ERROR_LINE_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null = ERROR_LINE_REGEX.exec(line);
    if (match) {
      while (match) {
        const lineNum = Number.parseInt(match[1], 10);
        const messageBody = line.slice(match.index + match[0].length).trim() || line;
        const mappedNodeId = Number.isFinite(lineNum)
          ? (pass.lineToNode[lineNum] ?? pass.nodeId)
          : pass.nodeId;
        diagnostics.push({
          severity: 'error',
          message: `[${pass.label}] Line ${lineNum}: ${messageBody}`,
          nodeId: mappedNodeId,
          line: Number.isFinite(lineNum) ? lineNum : undefined,
        });
        match = ERROR_LINE_REGEX.exec(line);
      }
      continue;
    }

    WARNING_LINE_REGEX.lastIndex = 0;
    match = WARNING_LINE_REGEX.exec(line);
    if (match) {
      const lineNum = Number.parseInt(match[1], 10);
      const messageBody = line.slice(match.index + match[0].length).trim() || line;
      const mappedNodeId = Number.isFinite(lineNum)
        ? (pass.lineToNode[lineNum] ?? pass.nodeId)
        : pass.nodeId;
      diagnostics.push({
        severity: 'warning',
        message: `[${pass.label}] Line ${lineNum}: ${messageBody}`,
        nodeId: mappedNodeId,
        line: Number.isFinite(lineNum) ? lineNum : undefined,
      });
      continue;
    }

    diagnostics.push({
      severity: /\bwarning\b/i.test(line) ? 'warning' : 'error',
      message: `[${pass.label}] ${line}`,
      nodeId: pass.nodeId,
    });
  }

  return diagnostics;
}

export class WebGL2Engine {
  private readonly canvas: HTMLCanvasElement;
  private readonly callbacks: WebGL2EngineCallbacks;

  private gl: WebGL2RenderingContext | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private vertexShader: WebGLShader | null = null;
  private blitProgram: WebGLProgram | null = null;
  private uBlitTex: WebGLUniformLocation | null = null;
  private fallbackTexture: WebGLTexture | null = null;

  private compileResult: CompileResult | null = null;
  private compiledPasses: CompiledPass[] = [];
  private passByIndex = new Map<number, CompiledPass>();
  private referencedPassIndices = new Set<number>();
  private displayTargets = new Map<number, FramebufferTarget>();

  private imageTextures = new Map<string, WebGLTexture>();
  private imageSources = new Map<string, ImageTextureSource>();

  private playing = true;
  private activeChannel: PbrChannel = 'final';
  private elapsedTime = 0;
  private frameCount = 0;
  private mouseX = 0.5;
  private mouseY = 0.5;
  private maxBoundTextureUnits = 0;

  private rafId: number | null = null;
  private lastTimestamp: number | null = null;
  private telemetryElapsedMs = 0;
  private telemetryFrameTimeSumMs = 0;
  private telemetryFrames = 0;

  private contextLost = false;
  private disposed = false;
  private resizeObserver: ResizeObserver | null = null;

  private readonly handlePointerMove: (event: PointerEvent) => void;
  private readonly handleContextLost: (event: Event) => void;
  private readonly handleContextRestored: () => void;
  private readonly tick: (timestamp: number) => void;

  constructor(canvas: HTMLCanvasElement, callbacks: WebGL2EngineCallbacks = {}) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.handlePointerMove = (event: PointerEvent) => {
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        return;
      }
      this.mouseX = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
      this.mouseY = Math.min(1, Math.max(0, 1 - (event.clientY - rect.top) / rect.height));
      if (!this.playing) {
        this.renderFrame();
      }
    };

    this.handleContextLost = (event: Event) => {
      event.preventDefault();
      this.contextLost = true;
      this.stopLoop();
      this.clearGlReferences();
      this.callbacks.onContextLost?.(true);
    };

    this.handleContextRestored = () => {
      if (this.disposed) {
        return;
      }
      this.contextLost = false;
      this.initGlResources();
      this.reuploadAllImageTextures();
      if (this.compileResult) {
        this.compilePasses(this.compileResult);
      }
      this.callbacks.onContextLost?.(false);
      this.renderFrame();
      if (this.playing) {
        this.startLoop();
      }
    };

    this.tick = (timestamp: number) => {
      if (this.disposed || !this.playing || this.contextLost) {
        this.rafId = null;
        return;
      }

      if (this.lastTimestamp === null) {
        this.lastTimestamp = timestamp;
      }
      const rawDtMs = Math.max(0, timestamp - this.lastTimestamp);
      this.lastTimestamp = timestamp;

      const dtSeconds = Math.min(rawDtMs / 1000, MAX_DELTA_SECONDS);
      this.elapsedTime += dtSeconds;
      this.frameCount += 1;

      this.renderFrame();

      this.telemetryElapsedMs += rawDtMs;
      this.telemetryFrameTimeSumMs += rawDtMs;
      this.telemetryFrames += 1;

      if (this.telemetryElapsedMs >= TELEMETRY_INTERVAL_MS && this.telemetryFrames > 0) {
        const fps = (this.telemetryFrames * 1000) / this.telemetryElapsedMs;
        const frameMs = this.telemetryFrameTimeSumMs / this.telemetryFrames;
        this.callbacks.onTelemetry?.({
          fps: Math.round(fps * 10) / 10,
          frameMs: Math.round(frameMs * 100) / 100,
          width: this.canvas.width,
          height: this.canvas.height,
        });
        this.telemetryElapsedMs = 0;
        this.telemetryFrameTimeSumMs = 0;
        this.telemetryFrames = 0;
      }

      this.rafId = window.requestAnimationFrame(this.tick);
    };

    const gl = canvas.getContext('webgl2', {
      preserveDrawingBuffer: true,
      antialias: true,
      alpha: false,
      premultipliedAlpha: false,
    });

    if (!gl) {
      this.callbacks.onDiagnostics?.([
        {
          severity: 'error',
          message:
            'WebGL2 is unavailable in this browser or environment. Please enable hardware acceleration or use a WebGL2-capable browser.',
        },
      ]);
      return;
    }

    this.gl = gl;
    this.initGlResources();
    this.attachEvents();
    this.updateCanvasSize();
    this.startLoop();
  }

  public isWebGL2Supported(): boolean {
    return this.gl !== null;
  }

  public setCompileResult(result: CompileResult): void {
    this.compileResult = result;
    if (!this.gl || this.contextLost || this.disposed) {
      return;
    }
    this.compilePasses(result);
    this.renderFrame();
  }

  public setPlaying(playing: boolean): void {
    if (this.playing === playing) {
      return;
    }
    this.playing = playing;
    if (playing) {
      this.lastTimestamp = null;
      this.startLoop();
    } else {
      this.stopLoop();
      this.lastTimestamp = null;
    }
  }

  public resetTime(): void {
    this.elapsedTime = 0;
    this.frameCount = 0;
    this.lastTimestamp = null;
    this.renderFrame();
  }

  public setChannel(channel: PbrChannel): void {
    this.activeChannel = channel;
    this.renderFrame();
  }

  public uploadImageTexture(nodeId: string, source: ImageTextureSource): void {
    this.imageSources.set(nodeId, source);
    if (!this.gl || this.contextLost || this.disposed) {
      return;
    }
    if (!isSourceReady(source)) {
      return;
    }
    this.uploadSourceToGlTexture(nodeId, source);
    this.renderFrame();
  }

  public renderFrame(): void {
    const gl = this.gl;
    if (!gl || this.contextLost || this.disposed) {
      return;
    }

    const width = this.canvas.width;
    const height = this.canvas.height;
    if (width <= 0 || height <= 0) {
      return;
    }

    if (this.compiledPasses.length === 0) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, width, height);
      gl.clearColor(0.035, 0.051, 0.086, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return;
    }

    this.ensureDisplayTargets(width, height);
    const displayIndex = this.resolveTargetPassIndex(this.activeChannel);
    if (displayIndex < 0) {
      return;
    }

    const executionPasses = this.collectReachablePasses(displayIndex);
    this.renderPassSet(
      executionPasses,
      displayIndex,
      this.displayTargets,
      width,
      height,
      true
    );
  }

  public renderToDataUrl(width: number, height: number, channel: PbrChannel = 'final'): string {
    const canvas2d = this.renderToCanvas2D(width, height, channel);
    return canvas2d.toDataURL('image/png');
  }

  public renderToBlob(
    width: number,
    height: number,
    channel: PbrChannel = 'final'
  ): Promise<Blob> {
    const canvas2d = this.renderToCanvas2D(width, height, channel);
    return new Promise<Blob>((resolve, reject) => {
      canvas2d.toBlob((blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('Failed to encode rendered image as PNG blob.'));
        }
      }, 'image/png');
    });
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.stopLoop();

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }

    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);

    const gl = this.gl;
    if (gl && !this.contextLost) {
      this.deleteCompiledPasses();
      this.deleteFramebufferMap(this.displayTargets);

      for (const texture of this.imageTextures.values()) {
        gl.deleteTexture(texture);
      }
      if (this.fallbackTexture) {
        gl.deleteTexture(this.fallbackTexture);
      }
      if (this.vertexShader) {
        gl.deleteShader(this.vertexShader);
      }
      if (this.blitProgram) {
        gl.deleteProgram(this.blitProgram);
      }
      if (this.vao) {
        gl.deleteVertexArray(this.vao);
      }
    }

    this.imageTextures.clear();
    this.imageSources.clear();
    this.compiledPasses = [];
    this.passByIndex.clear();
    this.referencedPassIndices.clear();
    this.displayTargets.clear();
    this.fallbackTexture = null;
    this.blitProgram = null;
    this.uBlitTex = null;
    this.vertexShader = null;
    this.vao = null;
    this.gl = null;
  }

  private initGlResources(): void {
    const gl = this.gl;
    if (!gl) {
      return;
    }

    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);

    const vert = gl.createShader(gl.VERTEX_SHADER);
    if (vert) {
      gl.shaderSource(vert, FULLSCREEN_VERTEX_SHADER);
      gl.compileShader(vert);
      if (gl.getShaderParameter(vert, gl.COMPILE_STATUS)) {
        this.vertexShader = vert;
      } else {
        const log = gl.getShaderInfoLog(vert) ?? 'Vertex shader compilation failed.';
        gl.deleteShader(vert);
        this.callbacks.onDiagnostics?.([
          { severity: 'error', message: `Fullscreen vertex shader error: ${log}` },
        ]);
      }
    }

    if (this.vertexShader) {
      const blitFrag = gl.createShader(gl.FRAGMENT_SHADER);
      if (blitFrag) {
        gl.shaderSource(blitFrag, BLIT_FRAGMENT_SHADER);
        gl.compileShader(blitFrag);
        if (gl.getShaderParameter(blitFrag, gl.COMPILE_STATUS)) {
          const prog = gl.createProgram();
          if (prog) {
            gl.attachShader(prog, this.vertexShader);
            gl.attachShader(prog, blitFrag);
            gl.linkProgram(prog);
            if (gl.getProgramParameter(prog, gl.LINK_STATUS)) {
              this.blitProgram = prog;
              this.uBlitTex = gl.getUniformLocation(prog, 'uBlitTex');
            } else {
              gl.deleteProgram(prog);
            }
          }
        }
        gl.deleteShader(blitFrag);
      }
    }

    const fallback = gl.createTexture();
    if (fallback) {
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
      this.fallbackTexture = fallback;
    }

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
  }

  private clearGlReferences(): void {
    this.compiledPasses = [];
    this.passByIndex.clear();
    this.referencedPassIndices.clear();
    this.displayTargets.clear();
    this.imageTextures.clear();
    this.vao = null;
    this.vertexShader = null;
    this.blitProgram = null;
    this.uBlitTex = null;
    this.fallbackTexture = null;
    this.maxBoundTextureUnits = 0;
  }

  private attachEvents(): void {
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.addEventListener('webglcontextrestored', this.handleContextRestored);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (this.updateCanvasSize()) {
          this.renderFrame();
        }
      });
      this.resizeObserver.observe(this.canvas);
    }
  }

  private updateCanvasSize(): boolean {
    const gl = this.gl;
    if (!gl || this.contextLost || this.disposed) {
      return false;
    }

    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const maxTexSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    const rawW = rect.width > 0 ? Math.round(rect.width * dpr) : this.canvas.width || 1;
    const rawH = rect.height > 0 ? Math.round(rect.height * dpr) : this.canvas.height || 1;
    const nextWidth = Math.max(1, Math.min(rawW, maxTexSize));
    const nextHeight = Math.max(1, Math.min(rawH, maxTexSize));

    if (this.canvas.width === nextWidth && this.canvas.height === nextHeight) {
      return false;
    }

    this.canvas.width = nextWidth;
    this.canvas.height = nextHeight;
    if (this.compiledPasses.length > 0) {
      this.ensureDisplayTargets(nextWidth, nextHeight);
    }
    return true;
  }

  private startLoop(): void {
    if (this.disposed || this.contextLost || !this.gl || this.rafId !== null) {
      return;
    }
    this.lastTimestamp = null;
    this.rafId = window.requestAnimationFrame(this.tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private compilePasses(result: CompileResult): void {
    const gl = this.gl;
    if (!gl || !this.vertexShader) {
      return;
    }

    this.deleteCompiledPasses();
    this.deleteFramebufferMap(this.displayTargets);

    const diagnostics: CompileDiagnostic[] = [];
    const nextCompiled: CompiledPass[] = [];
    const nextByIndex = new Map<number, CompiledPass>();
    const nextReferenced = new Set<number>();

    for (const pass of result.passes) {
      const frag = gl.createShader(gl.FRAGMENT_SHADER);
      if (!frag) {
        diagnostics.push({
          severity: 'error',
          message: `[${pass.label}] Unable to allocate fragment shader object.`,
          nodeId: pass.nodeId,
        });
        continue;
      }

      gl.shaderSource(frag, pass.fragmentSource);
      gl.compileShader(frag);
      const fragOk = gl.getShaderParameter(frag, gl.COMPILE_STATUS) as boolean;
      if (!fragOk) {
        const log = gl.getShaderInfoLog(frag) ?? '';
        diagnostics.push(...parseShaderInfoLog(log, pass, 'Fragment'));
        gl.deleteShader(frag);
        continue;
      }

      const program = gl.createProgram();
      if (!program) {
        diagnostics.push({
          severity: 'error',
          message: `[${pass.label}] Unable to allocate WebGL program object.`,
          nodeId: pass.nodeId,
        });
        gl.deleteShader(frag);
        continue;
      }

      gl.attachShader(program, this.vertexShader);
      gl.attachShader(program, frag);
      gl.linkProgram(program);
      gl.deleteShader(frag);

      const linkOk = gl.getProgramParameter(program, gl.LINK_STATUS) as boolean;
      if (!linkOk) {
        const linkLog = gl.getProgramInfoLog(program) ?? 'Program link failed.';
        diagnostics.push({
          severity: 'error',
          message: `[${pass.label}] Program link error: ${linkLog.trim()}`,
          nodeId: pass.nodeId,
        });
        gl.deleteProgram(program);
        continue;
      }

      const passSamplers: CompiledPass['passSamplers'] = [];
      for (const [name, upstreamIndex] of Object.entries(pass.inputPasses)) {
        passSamplers.push({
          name,
          upstreamIndex,
          location: gl.getUniformLocation(program, name),
        });
        nextReferenced.add(upstreamIndex);
      }

      const uniforms: CompiledPass['uniforms'] = pass.uniforms.map((spec) => ({
        spec,
        location: gl.getUniformLocation(program, spec.name),
      }));

      const compiled: CompiledPass = {
        spec: pass,
        program,
        uTime: gl.getUniformLocation(program, 'uTime'),
        uResolution: gl.getUniformLocation(program, 'uResolution'),
        uMouse: gl.getUniformLocation(program, 'uMouse'),
        uFrame: gl.getUniformLocation(program, 'uFrame'),
        passSamplers,
        uniforms,
      };

      nextCompiled.push(compiled);
      nextByIndex.set(pass.index, compiled);
    }

    this.compiledPasses = nextCompiled;
    this.passByIndex = nextByIndex;
    this.referencedPassIndices = nextReferenced;

    if (this.canvas.width > 0 && this.canvas.height > 0) {
      const fboDiagnostics = this.ensureDisplayTargets(
        this.canvas.width,
        this.canvas.height
      );
      diagnostics.push(...fboDiagnostics);
    }

    this.callbacks.onDiagnostics?.(diagnostics);
  }

  private deleteCompiledPasses(): void {
    const gl = this.gl;
    if (!gl || this.contextLost) {
      this.compiledPasses = [];
      this.passByIndex.clear();
      this.referencedPassIndices.clear();
      return;
    }

    for (const compiled of this.compiledPasses) {
      gl.deleteProgram(compiled.program);
    }
    this.compiledPasses = [];
    this.passByIndex.clear();
    this.referencedPassIndices.clear();
  }

  private createFramebufferTarget(
    width: number,
    height: number,
    wrapMode: 'repeat' | 'clamp'
  ): FramebufferTarget | null {
    const gl = this.gl;
    if (!gl || this.contextLost) {
      return null;
    }

    const texture = gl.createTexture();
    const framebuffer = gl.createFramebuffer();
    if (!texture || !framebuffer) {
      if (texture) {
        gl.deleteTexture(texture);
      }
      if (framebuffer) {
        gl.deleteFramebuffer(framebuffer);
      }
      return null;
    }

    const wrap = wrapMode === 'repeat' ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      width,
      height,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);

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

    return { framebuffer, texture, width, height, wrapMode };
  }

  private ensureDisplayTargets(width: number, height: number): CompileDiagnostic[] {
    const diagnostics: CompileDiagnostic[] = [];
    const activeIndices = new Set<number>();

    for (const compiled of this.compiledPasses) {
      const idx = compiled.spec.index;
      activeIndices.add(idx);
      const existing = this.displayTargets.get(idx);
      if (
        existing &&
        existing.width === width &&
        existing.height === height &&
        existing.wrapMode === compiled.spec.wrapMode
      ) {
        continue;
      }

      if (existing) {
        this.deleteFramebufferTarget(existing);
      }

      const next = this.createFramebufferTarget(width, height, compiled.spec.wrapMode);
      if (next) {
        this.displayTargets.set(idx, next);
      } else {
        this.displayTargets.delete(idx);
        diagnostics.push({
          severity: 'error',
          message: `[${compiled.spec.label}] Failed to allocate ${width}x${height} framebuffer target.`,
          nodeId: compiled.spec.nodeId,
        });
      }
    }

    for (const [idx, target] of this.displayTargets.entries()) {
      if (!activeIndices.has(idx)) {
        this.deleteFramebufferTarget(target);
        this.displayTargets.delete(idx);
      }
    }

    return diagnostics;
  }

  private deleteFramebufferTarget(target: FramebufferTarget): void {
    const gl = this.gl;
    if (!gl || this.contextLost) {
      return;
    }
    gl.deleteFramebuffer(target.framebuffer);
    gl.deleteTexture(target.texture);
  }

  private deleteFramebufferMap(targets: Map<number, FramebufferTarget>): void {
    for (const target of targets.values()) {
      this.deleteFramebufferTarget(target);
    }
    targets.clear();
  }

  private uploadSourceToGlTexture(nodeId: string, source: ImageTextureSource): void {
    const gl = this.gl;
    if (!gl || this.contextLost) {
      return;
    }

    let texture = this.imageTextures.get(nodeId) ?? null;
    if (!texture) {
      texture = gl.createTexture();
      if (!texture) {
        return;
      }
      this.imageTextures.set(nodeId, texture);
    }

    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  private reuploadAllImageTextures(): void {
    for (const [nodeId, source] of this.imageSources.entries()) {
      try {
        if (isSourceReady(source)) {
          this.uploadSourceToGlTexture(nodeId, source);
        }
      } catch {
        // Ignore stale or closed ImageBitmap references on context restoration.
      }
    }
  }

  private resolveTargetPassIndex(channel: PbrChannel): number {
    const result = this.compileResult;
    if (!result || result.passes.length === 0) {
      return -1;
    }

    const passes = result.passes;
    if (channel !== 'final') {
      const mapped = result.pbrOutputs[channel];
      if (mapped !== undefined && this.passByIndex.has(mapped)) {
        return mapped;
      }
      for (let i = passes.length - 1; i >= 0; i--) {
        if (passes[i].channel === channel && this.passByIndex.has(passes[i].index)) {
          return passes[i].index;
        }
      }
    }

    for (let i = passes.length - 1; i >= 0; i--) {
      const ch = passes[i].channel;
      if ((!ch || ch === 'final') && this.passByIndex.has(passes[i].index)) {
        return passes[i].index;
      }
    }

    for (let i = passes.length - 1; i >= 0; i--) {
      if (this.passByIndex.has(passes[i].index)) {
        return passes[i].index;
      }
    }

    return -1;
  }

  private collectReachablePasses(targetPassIndex: number): CompiledPass[] {
    const needed = new Set<number>();
    const stack: number[] = [targetPassIndex];

    while (stack.length > 0) {
      const idx = stack.pop();
      if (idx === undefined || needed.has(idx)) {
        continue;
      }
      const pass = this.passByIndex.get(idx);
      if (!pass) {
        continue;
      }
      needed.add(idx);
      for (const sampler of pass.passSamplers) {
        if (!needed.has(sampler.upstreamIndex)) {
          stack.push(sampler.upstreamIndex);
        }
      }
    }

    return this.compiledPasses.filter((pass) => needed.has(pass.spec.index));
  }

  private renderPassSet(
    passes: CompiledPass[],
    targetPassIndex: number,
    targets: Map<number, FramebufferTarget>,
    width: number,
    height: number,
    presentToScreen: boolean
  ): void {
    const gl = this.gl;
    if (!gl || !this.vao) {
      return;
    }

    gl.bindVertexArray(this.vao);
    gl.viewport(0, 0, width, height);

    const targetIsReferenced = this.referencedPassIndices.has(targetPassIndex);

    for (const compiled of passes) {
      const isDirectScreenPass =
        presentToScreen && compiled.spec.index === targetPassIndex && !targetIsReferenced;

      const currentTarget = isDirectScreenPass
        ? null
        : (targets.get(compiled.spec.index) ?? null);

      if (!isDirectScreenPass && !currentTarget) {
        continue;
      }

      gl.bindFramebuffer(
        gl.FRAMEBUFFER,
        currentTarget ? currentTarget.framebuffer : null
      );
      gl.useProgram(compiled.program);

      if (compiled.uTime !== null) {
        gl.uniform1f(compiled.uTime, this.elapsedTime);
      }
      if (compiled.uResolution !== null) {
        gl.uniform2f(compiled.uResolution, width, height);
      }
      if (compiled.uMouse !== null) {
        gl.uniform2f(compiled.uMouse, this.mouseX, this.mouseY);
      }
      if (compiled.uFrame !== null) {
        gl.uniform1i(compiled.uFrame, this.frameCount);
      }

      let textureUnit = 0;

      for (const sampler of compiled.passSamplers) {
        if (sampler.location === null) {
          continue;
        }
        const upstreamTarget = targets.get(sampler.upstreamIndex);
        const isSelfFeedback =
          sampler.upstreamIndex === compiled.spec.index ||
          (currentTarget !== null &&
            upstreamTarget !== undefined &&
            upstreamTarget.texture === currentTarget.texture);

        gl.activeTexture(gl.TEXTURE0 + textureUnit);
        gl.bindTexture(
          gl.TEXTURE_2D,
          !isSelfFeedback && upstreamTarget
            ? upstreamTarget.texture
            : this.fallbackTexture
        );
        gl.uniform1i(sampler.location, textureUnit);
        textureUnit += 1;
      }

      for (const entry of compiled.uniforms) {
        if (entry.location === null) {
          continue;
        }
        textureUnit = this.uploadUniformValue(entry.spec, entry.location, textureUnit);
      }

      for (let unit = textureUnit; unit < this.maxBoundTextureUnits; unit++) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, null);
      }
      this.maxBoundTextureUnits = Math.max(this.maxBoundTextureUnits, textureUnit);

      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    for (let unit = 0; unit < this.maxBoundTextureUnits; unit++) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
    this.maxBoundTextureUnits = 0;

    if (presentToScreen && targetIsReferenced) {
      const finalTarget = targets.get(targetPassIndex);
      if (finalTarget && this.blitProgram) {
        // Draw via passthrough shader instead of blitFramebuffer so multisampled
        // or format-mismatched default backbuffers never reject the copy.
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, width, height);
        gl.useProgram(this.blitProgram);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, finalTarget.texture);
        if (this.uBlitTex !== null) {
          gl.uniform1i(this.uBlitTex, 0);
        }
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindTexture(gl.TEXTURE_2D, null);
      }
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private uploadUniformValue(
    spec: UniformSpec,
    location: WebGLUniformLocation,
    textureUnit: number
  ): number {
    const gl = this.gl;
    if (!gl) {
      return textureUnit;
    }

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
        const texture = this.imageTextures.get(spec.nodeId) ?? this.fallbackTexture;
        gl.activeTexture(gl.TEXTURE0 + textureUnit);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.uniform1i(location, textureUnit);
        return textureUnit + 1;
      }
    }
  }

  private renderToCanvas2D(
    width: number,
    height: number,
    channel: PbrChannel
  ): HTMLCanvasElement {
    const gl = this.gl;
    if (!gl || this.contextLost || this.disposed) {
      throw new Error('WebGL2 context is unavailable for offscreen rendering.');
    }

    const targetPassIndex = this.resolveTargetPassIndex(channel);
    if (targetPassIndex < 0) {
      throw new Error('No compiled shader pass is available to export.');
    }

    const maxTexSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    const w = Math.max(1, Math.min(Math.round(width), maxTexSize));
    const h = Math.max(1, Math.min(Math.round(height), maxTexSize));

    const executionPasses = this.collectReachablePasses(targetPassIndex);
    const offscreenTargets = new Map<number, FramebufferTarget>();

    try {
      for (const pass of executionPasses) {
        const target = this.createFramebufferTarget(w, h, pass.spec.wrapMode);
        if (!target) {
          throw new Error(
            `Failed to create ${w}x${h} offscreen framebuffer for pass "${pass.spec.label}".`
          );
        }
        offscreenTargets.set(pass.spec.index, target);
      }

      this.renderPassSet(executionPasses, targetPassIndex, offscreenTargets, w, h, false);

      const finalTarget = offscreenTargets.get(targetPassIndex);
      if (!finalTarget) {
        throw new Error('Target offscreen framebuffer was not allocated.');
      }

      const pixels = new Uint8Array(w * h * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, finalTarget.framebuffer);
      gl.pixelStorei(gl.PACK_ALIGNMENT, 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);

      const outCanvas = document.createElement('canvas');
      outCanvas.width = w;
      outCanvas.height = h;
      const ctx2d = outCanvas.getContext('2d');
      if (!ctx2d) {
        throw new Error('Failed to create 2D canvas context for PNG export.');
      }

      const imageData = ctx2d.createImageData(w, h);
      const dst = imageData.data;
      const rowBytes = w * 4;
      for (let y = 0; y < h; y++) {
        const srcOffset = (h - 1 - y) * rowBytes;
        const dstOffset = y * rowBytes;
        dst.set(pixels.subarray(srcOffset, srcOffset + rowBytes), dstOffset);
      }
      ctx2d.putImageData(imageData, 0, 0);

      return outCanvas;
    } finally {
      this.deleteFramebufferMap(offscreenTargets);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    }
  }
}
