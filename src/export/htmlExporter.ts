import type { CompileResult } from '../core/types';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function serializeForInlineScript(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function resolveDisplayPassIndex(compileResult: CompileResult): number {
  const passes = compileResult.passes;
  for (let i = passes.length - 1; i >= 0; i--) {
    const ch = passes[i].channel;
    if (!ch || ch === 'final') {
      return passes[i].index;
    }
  }
  return passes.length > 0 ? passes[passes.length - 1].index : -1;
}

/**
 * Generates a self-contained offline HTML viewer embedding the WebGL2 multi-pass shader runtime.
 */
export function generateStandaloneHtml(
  compileResult: CompileResult,
  title: string
): string {
  const safeTitle = title.trim() || 'ShaderLoom Export';
  const escapedTitle = escapeHtml(safeTitle);
  const displayPassIndex = resolveDisplayPassIndex(compileResult);

  const payload = {
    title: safeTitle,
    displayPassIndex,
    passes: compileResult.passes.map((pass) => ({
      index: pass.index,
      label: pass.label,
      fragmentSource: pass.fragmentSource,
      inputPasses: pass.inputPasses,
      uniforms: pass.uniforms.map((uniform) => ({
        name: uniform.name,
        glslType: uniform.glslType,
        value: uniform.value,
      })),
      wrapMode: pass.wrapMode,
      channel: pass.channel ?? 'final',
    })),
  };

  const embeddedJson = serializeForInlineScript(payload);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapedTitle}</title>
  <style>
    *, *::before, *::after {
      box-sizing: border-box;
    }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #090d16;
      color: #e2e8f0;
      font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    canvas {
      display: block;
      width: 100vw;
      height: 100vh;
    }
    #hud {
      position: fixed;
      right: 16px;
      bottom: 16px;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 7px 12px;
      border-radius: 999px;
      border: 1px solid rgba(148, 163, 184, 0.2);
      background: rgba(9, 13, 22, 0.68);
      backdrop-filter: blur(10px);
      font-size: 12px;
      line-height: 1;
      letter-spacing: 0.01em;
      color: rgba(226, 232, 240, 0.9);
      opacity: 0.35;
      transition: opacity 220ms ease;
      user-select: none;
      pointer-events: auto;
    }
    #hud:hover, #hud.active {
      opacity: 0.95;
    }
    .dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #34d399;
      flex-shrink: 0;
    }
    .dot.paused {
      background: #fbbf24;
    }
    .sep {
      width: 1px;
      height: 11px;
      background: rgba(148, 163, 184, 0.28);
    }
    .mono {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      color: rgba(148, 163, 184, 0.95);
    }
    #error-overlay {
      position: fixed;
      inset: 0;
      display: none;
      align-items: center;
      justify-content: center;
      padding: 24px;
      background: rgba(9, 13, 22, 0.96);
    }
    #error-card {
      max-width: 640px;
      width: 100%;
      padding: 20px 24px;
      border-radius: 12px;
      border: 1px solid rgba(251, 113, 133, 0.35);
      background: rgba(15, 23, 42, 0.9);
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
    }
    #error-card h1 {
      margin: 0 0 8px;
      font-size: 16px;
      font-weight: 600;
      color: #fda4af;
    }
    #error-message {
      margin: 0;
      white-space: pre-wrap;
      word-break: break-word;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 12px;
      line-height: 1.5;
      color: #cbd5e1;
    }
  </style>
</head>
<body>
  <canvas id="gl-canvas"></canvas>
  <div id="hud" title="Press Space to play or pause">
    <span id="status-dot" class="dot"></span>
    <span id="shader-title">${escapedTitle}</span>
    <span class="sep"></span>
    <span id="fps-readout" class="mono">-- FPS</span>
    <span class="sep"></span>
    <span id="play-state" class="mono">Space: Pause</span>
  </div>
  <div id="error-overlay">
    <div id="error-card">
      <h1>Shader Viewer Error</h1>
      <pre id="error-message"></pre>
    </div>
  </div>
  <script>
    (function () {
      const SHADER_DATA = ${embeddedJson};
      const VERT_SRC = "#version 300 es\\nout vec2 vUv;\\nvoid main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }";

      const canvas = document.getElementById("gl-canvas");
      const hud = document.getElementById("hud");
      const statusDot = document.getElementById("status-dot");
      const fpsReadout = document.getElementById("fps-readout");
      const playState = document.getElementById("play-state");
      const errorOverlay = document.getElementById("error-overlay");
      const errorMessage = document.getElementById("error-message");

      function showError(message) {
        errorMessage.textContent = message;
        errorOverlay.style.display = "flex";
      }

      let hudFadeTimer = null;
      function flashHud() {
        hud.classList.add("active");
        if (hudFadeTimer !== null) {
          clearTimeout(hudFadeTimer);
        }
        hudFadeTimer = setTimeout(function () {
          hud.classList.remove("active");
        }, 1800);
      }

      const gl = canvas.getContext("webgl2", {
        preserveDrawingBuffer: true,
        antialias: true,
        alpha: false,
        premultipliedAlpha: false
      });

      if (!gl) {
        showError("WebGL2 is unavailable in this browser or environment.");
        return;
      }

      let vao = null;
      let vertShader = null;
      let fallbackTex = null;
      let compiledPasses = [];
      let passByIndex = new Map();
      let referenced = new Set();
      let targets = new Map();
      let maxBoundUnits = 0;

      let playing = true;
      let elapsedTime = 0;
      let frameCount = 0;
      let mouseX = 0.5;
      let mouseY = 0.5;
      let lastTs = null;
      let rafId = null;
      let contextLost = false;
      let fpsWindowMs = 0;
      let fpsFrames = 0;

      function createFallbackTexture() {
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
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
        return tex;
      }

      function compileAll() {
        cleanupTargets();
        for (let i = 0; i < compiledPasses.length; i++) {
          gl.deleteProgram(compiledPasses[i].program);
        }
        compiledPasses = [];
        passByIndex.clear();
        referenced.clear();

        if (!vao) {
          vao = gl.createVertexArray();
        }
        gl.bindVertexArray(vao);

        if (!vertShader) {
          vertShader = gl.createShader(gl.VERTEX_SHADER);
          gl.shaderSource(vertShader, VERT_SRC);
          gl.compileShader(vertShader);
          if (!gl.getShaderParameter(vertShader, gl.COMPILE_STATUS)) {
            showError(gl.getShaderInfoLog(vertShader) || "Vertex shader compilation failed.");
            return false;
          }
        }

        if (!fallbackTex) {
          fallbackTex = createFallbackTexture();
        }

        const errors = [];
        for (let i = 0; i < SHADER_DATA.passes.length; i++) {
          const spec = SHADER_DATA.passes[i];
          const frag = gl.createShader(gl.FRAGMENT_SHADER);
          gl.shaderSource(frag, spec.fragmentSource);
          gl.compileShader(frag);
          if (!gl.getShaderParameter(frag, gl.COMPILE_STATUS)) {
            errors.push("[" + spec.label + "] " + (gl.getShaderInfoLog(frag) || "Fragment shader compilation failed."));
            gl.deleteShader(frag);
            continue;
          }

          const program = gl.createProgram();
          gl.attachShader(program, vertShader);
          gl.attachShader(program, frag);
          gl.linkProgram(program);
          gl.deleteShader(frag);

          if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            errors.push("[" + spec.label + "] " + (gl.getProgramInfoLog(program) || "Program link failed."));
            gl.deleteProgram(program);
            continue;
          }

          const passSamplers = [];
          const inputKeys = Object.keys(spec.inputPasses || {});
          for (let j = 0; j < inputKeys.length; j++) {
            const name = inputKeys[j];
            const upstreamIndex = spec.inputPasses[name];
            passSamplers.push({
              upstreamIndex: upstreamIndex,
              location: gl.getUniformLocation(program, name)
            });
            referenced.add(upstreamIndex);
          }

          const uniforms = (spec.uniforms || []).map(function (u) {
            return {
              glslType: u.glslType,
              value: u.value,
              location: gl.getUniformLocation(program, u.name)
            };
          });

          const compiled = {
            spec: spec,
            program: program,
            uTime: gl.getUniformLocation(program, "uTime"),
            uResolution: gl.getUniformLocation(program, "uResolution"),
            uMouse: gl.getUniformLocation(program, "uMouse"),
            uFrame: gl.getUniformLocation(program, "uFrame"),
            passSamplers: passSamplers,
            uniforms: uniforms
          };

          compiledPasses.push(compiled);
          passByIndex.set(spec.index, compiled);
        }

        if (errors.length > 0) {
          showError(errors.join("\\n\\n"));
          return false;
        }

        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.CULL_FACE);
        gl.disable(gl.BLEND);
        return true;
      }

      function cleanupTargets() {
        targets.forEach(function (t) {
          gl.deleteFramebuffer(t.fbo);
          gl.deleteTexture(t.tex);
        });
        targets.clear();
      }

      function createTarget(width, height, wrapMode) {
        const tex = gl.createTexture();
        const fbo = gl.createFramebuffer();
        const wrap = wrapMode === "repeat" ? gl.REPEAT : gl.CLAMP_TO_EDGE;
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.bindTexture(gl.TEXTURE_2D, null);
        return { fbo: fbo, tex: tex, width: width, height: height, wrapMode: wrapMode };
      }

      function ensureTargets(width, height) {
        for (let i = 0; i < compiledPasses.length; i++) {
          const spec = compiledPasses[i].spec;
          const existing = targets.get(spec.index);
          if (existing && existing.width === width && existing.height === height && existing.wrapMode === spec.wrapMode) {
            continue;
          }
          if (existing) {
            gl.deleteFramebuffer(existing.fbo);
            gl.deleteTexture(existing.tex);
          }
          targets.set(spec.index, createTarget(width, height, spec.wrapMode));
        }
      }

      function resizeCanvas() {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
        const w = Math.max(1, Math.min(Math.round(window.innerWidth * dpr), maxTex));
        const h = Math.max(1, Math.min(Math.round(window.innerHeight * dpr), maxTex));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
          ensureTargets(w, h);
        }
      }

      function collectReachable(targetIndex) {
        const needed = new Set();
        const stack = [targetIndex];
        while (stack.length > 0) {
          const idx = stack.pop();
          if (needed.has(idx)) continue;
          const pass = passByIndex.get(idx);
          if (!pass) continue;
          needed.add(idx);
          for (let i = 0; i < pass.passSamplers.length; i++) {
            const up = pass.passSamplers[i].upstreamIndex;
            if (!needed.has(up)) stack.push(up);
          }
        }
        return compiledPasses.filter(function (p) { return needed.has(p.spec.index); });
      }

      function uploadUniform(u, unit) {
        const v = u.value;
        switch (u.glslType) {
          case "float":
            gl.uniform1f(u.location, typeof v === "boolean" ? (v ? 1 : 0) : (Number(v) || 0));
            return unit;
          case "int":
            gl.uniform1i(u.location, typeof v === "boolean" ? (v ? 1 : 0) : Math.trunc(Number(v) || 0));
            return unit;
          case "vec2":
            gl.uniform2f(u.location, Array.isArray(v) ? (Number(v[0]) || 0) : 0, Array.isArray(v) ? (Number(v[1]) || 0) : 0);
            return unit;
          case "vec3":
            gl.uniform3f(u.location, Array.isArray(v) ? (Number(v[0]) || 0) : 0, Array.isArray(v) ? (Number(v[1]) || 0) : 0, Array.isArray(v) ? (Number(v[2]) || 0) : 0);
            return unit;
          case "vec4":
            gl.uniform4f(u.location, Array.isArray(v) ? (Number(v[0]) || 0) : 0, Array.isArray(v) ? (Number(v[1]) || 0) : 0, Array.isArray(v) ? (Number(v[2]) || 0) : 0, Array.isArray(v) ? (Number(v[3]) || 0) : 1);
            return unit;
          case "sampler2D":
            gl.activeTexture(gl.TEXTURE0 + unit);
            gl.bindTexture(gl.TEXTURE_2D, fallbackTex);
            gl.uniform1i(u.location, unit);
            return unit + 1;
          default:
            return unit;
        }
      }

      function render() {
        if (contextLost || compiledPasses.length === 0) return;
        const w = canvas.width;
        const h = canvas.height;
        if (w <= 0 || h <= 0) return;

        ensureTargets(w, h);
        const displayIdx = passByIndex.has(SHADER_DATA.displayPassIndex)
          ? SHADER_DATA.displayPassIndex
          : compiledPasses[compiledPasses.length - 1].spec.index;
        const targetIsReferenced = referenced.has(displayIdx);
        const passes = collectReachable(displayIdx);

        gl.bindVertexArray(vao);
        gl.viewport(0, 0, w, h);

        for (let i = 0; i < passes.length; i++) {
          const p = passes[i];
          const isDirect = p.spec.index === displayIdx && !targetIsReferenced;
          const currentTarget = isDirect ? null : targets.get(p.spec.index);
          if (!isDirect && !currentTarget) continue;

          gl.bindFramebuffer(gl.FRAMEBUFFER, currentTarget ? currentTarget.fbo : null);
          gl.useProgram(p.program);

          if (p.uTime !== null) gl.uniform1f(p.uTime, elapsedTime);
          if (p.uResolution !== null) gl.uniform2f(p.uResolution, w, h);
          if (p.uMouse !== null) gl.uniform2f(p.uMouse, mouseX, mouseY);
          if (p.uFrame !== null) gl.uniform1i(p.uFrame, frameCount);

          let unit = 0;
          for (let j = 0; j < p.passSamplers.length; j++) {
            const s = p.passSamplers[j];
            if (s.location === null) continue;
            const upstream = targets.get(s.upstreamIndex);
            const selfRef = s.upstreamIndex === p.spec.index || (currentTarget && upstream && upstream.tex === currentTarget.tex);
            gl.activeTexture(gl.TEXTURE0 + unit);
            gl.bindTexture(gl.TEXTURE_2D, !selfRef && upstream ? upstream.tex : fallbackTex);
            gl.uniform1i(s.location, unit);
            unit += 1;
          }

          for (let j = 0; j < p.uniforms.length; j++) {
            const u = p.uniforms[j];
            if (u.location !== null) {
              unit = uploadUniform(u, unit);
            }
          }

          for (let u = unit; u < maxBoundUnits; u++) {
            gl.activeTexture(gl.TEXTURE0 + u);
            gl.bindTexture(gl.TEXTURE_2D, null);
          }
          maxBoundUnits = Math.max(maxBoundUnits, unit);

          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }

        for (let u = 0; u < maxBoundUnits; u++) {
          gl.activeTexture(gl.TEXTURE0 + u);
          gl.bindTexture(gl.TEXTURE_2D, null);
        }
        maxBoundUnits = 0;

        if (targetIsReferenced) {
          const finalTarget = targets.get(displayIdx);
          if (finalTarget) {
            gl.bindFramebuffer(gl.READ_FRAMEBUFFER, finalTarget.fbo);
            gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
            gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
            gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
          }
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }

      function tick(ts) {
        if (!playing || contextLost) {
          rafId = null;
          return;
        }
        if (lastTs === null) lastTs = ts;
        const dtMs = Math.max(0, ts - lastTs);
        lastTs = ts;
        elapsedTime += Math.min(dtMs / 1000, 0.25);
        frameCount += 1;

        render();

        fpsWindowMs += dtMs;
        fpsFrames += 1;
        if (fpsWindowMs >= 500 && fpsFrames > 0) {
          const fps = Math.round((fpsFrames * 1000) / fpsWindowMs);
          fpsReadout.textContent = fps + " FPS";
          fpsWindowMs = 0;
          fpsFrames = 0;
        }

        rafId = requestAnimationFrame(tick);
      }

      function startLoop() {
        if (rafId === null && playing && !contextLost) {
          lastTs = null;
          rafId = requestAnimationFrame(tick);
        }
      }

      window.addEventListener("resize", function () {
        resizeCanvas();
        render();
      });

      canvas.addEventListener("pointermove", function (e) {
        const rect = canvas.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          mouseX = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
          mouseY = Math.min(1, Math.max(0, 1 - (e.clientY - rect.top) / rect.height));
          if (!playing) render();
        }
      });

      window.addEventListener("keydown", function (e) {
        const tag = e.target && e.target.tagName ? e.target.tagName : "";
        if (e.code === "Space" && tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") {
          e.preventDefault();
          playing = !playing;
          statusDot.classList.toggle("paused", !playing);
          playState.textContent = playing ? "Space: Pause" : "Space: Play";
          if (!playing) {
            fpsReadout.textContent = "PAUSED";
            if (rafId !== null) {
              cancelAnimationFrame(rafId);
              rafId = null;
            }
          } else {
            fpsWindowMs = 0;
            fpsFrames = 0;
            startLoop();
          }
          flashHud();
        }
      });

      canvas.addEventListener("webglcontextlost", function (e) {
        e.preventDefault();
        contextLost = true;
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        vao = null;
        vertShader = null;
        fallbackTex = null;
        compiledPasses = [];
        passByIndex.clear();
        referenced.clear();
        targets.clear();
      });

      canvas.addEventListener("webglcontextrestored", function () {
        contextLost = false;
        if (compileAll()) {
          resizeCanvas();
          render();
          startLoop();
        }
      });

      if (compileAll()) {
        resizeCanvas();
        render();
        flashHud();
        startLoop();
      }
    })();
  </script>
</body>
</html>
`;
}
