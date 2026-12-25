# ShaderLoom v2.0 Architecture

ShaderLoom is engineered around a strict separation between its **pure headless core**, its **WebGL2 rendering, thumbnail, audio, and export engines**, and its **React studio shell**. The core compiler has zero DOM, WebGL, or React imports, allowing identical compilation behavior in the browser studio, automated Vitest suites, and the standalone Node.js CLI.

---

## 1. High-Level Pipeline

```mermaid
flowchart LR
    A["ShaderGraph JSON (v1 / v2)"] --> B["Deserialization & Schema Validation"]
    B --> C["DAG Check & Cycle Detection"]
    C --> D["Backward Dead-Node Elimination"]
    D --> E["Multi-Pass FBO Partitioner"]
    E --> F["GLSL Codegen (WebGL2 / Shadertoy)"]
    F --> G["RenderPassSpec[] + lineToNode Map"]
    G --> H["WebGL2 Engine (2D FBOs + 3D PBR Mesh)"]
    G --> I["Code Inspector & CLI (compile / benchmark)"]
    G --> T["compileNodePreview() -> ThumbnailBaker (64x64)"]
    AU["AudioReactiveEngine (Synth / Mic)"] --> H
    H --> J["Viewport / PNG / WebM / 4-Map PBR ZIP / HTML"]
```

The central output of compilation is `CompileResult` (defined in `src/core/types.ts`), containing:

- `ok`: `true` when zero `error`-severity diagnostics exist.
- `target`: `'webgl2'` or `'shadertoy'`.
- `passes`: ordered `RenderPassSpec[]` executed sequentially from index `0` to `n - 1`. Each pass may set `usesAudio?: boolean` when an audio-reactive node is active inside that pass.
- `combinedSource`: human-readable concatenated shader source for inspection and export.
- `diagnostics`: typed errors/warnings optionally tagged with `nodeId`, `edgeId`, and `line`.
- `stats`: `totalNodes`, `activeNodes`, `passCount`, and `uniformCount`.
- `pbrOutputs`: map of connected auxiliary PBR channels (`albedo`, `normal`, `roughness`, `height`) to the `RenderPassSpec` index that renders them.

Schema v2 extends `ShaderGraph` with optional `groups?: NodeGroup[]` (labeled, color-coded visual frames serialized alongside nodes and edges) while remaining backward-compatible with v1 graphs.

---

## 2. DAG Validation & Cycle Detection

Before emitting a single line of GLSL, the compiler validates the graph structurally:

1. **Output Anchor Check**: Locates the primary `mainOutput` node. Missing or duplicate output nodes produce explicit diagnostics.
2. **Registry Lookup**: Confirms every referenced `node.type` exists in `NODE_REGISTRY`. Unknown types yield error diagnostics without crashing compilation.
3. **Edge Integrity**: Verifies that every edge references existing source/target nodes and valid port IDs on each node's `NodeDefinition`. Duplicate edges targeting the same input port are flagged or resolved deterministically (last edge wins with a warning or error diagnostic).
4. **Topological Sort & Cycle Detection**: Performs depth-first traversal (three-color marking: unvisited / visiting / visited) from reachable outputs. Encountering a back-edge records an `error` diagnostic naming the offending edge and node ID so users immediately see the cycle in the canvas.

---

## 3. Backward Dead-Node Elimination

Large procedural graphs often contain disconnected experiments, helper branches, or muted sub-trees. ShaderLoom runs a **backward reachability sweep** starting from the active `mainOutput` node's connected ports (both the main `color` input and any connected PBR inputs: `albedo`, `normal`, `roughness`, `height`):

- Only nodes reachable by traversing incoming edges backward from the Output node are marked **active**.
- Unreachable nodes are skipped during GLSL emission, helper injection, uniform collection, and pass scheduling.
- `CompileStats.totalNodes` vs. `CompileStats.activeNodes` surfaces the exact pruning count in both the studio, `shaderloom inspect`, and `shaderloom benchmark`.

This keeps GPU shaders lean, prevents unused uniforms from inflating program state, and ensures dead scratch nodes never trigger spurious shader errors.

---

## 4. Type Coercion Matrix

Ports carry one of five types: `float`, `vec2`, `vec3`, `vec4`, or `sampler2D`. Whenever an edge connects a source port whose type differs from the target port, the compiler emits an explicit GLSL conversion expression instead of failing abruptly on common shader idioms:

| Source \ Target | `float` | `vec2` | `vec3` | `vec4` | `sampler2D` |
| --- | --- | --- | --- | --- | --- |
| **`float`** | `x` | `vec2(x)` | `vec3(x)` | `vec4(vec3(x), 1.0)` | *Incompatible (error)* |
| **`vec2`** | `(x).x` | `x` | `vec3(x, 0.0)` | `vec4(x, 0.0, 1.0)` | *Incompatible (error)* |
| **`vec3`** | `dot(x, vec3(0.2126, 0.7152, 0.0722))` | `(x).xy` | `x` | `vec4(x, 1.0)` | *Incompatible (error)* |
| **`vec4`** | `dot((x).rgb, vec3(0.2126, 0.7152, 0.0722))` | `(x).xy` | `(x).rgb` | `x` | *Incompatible (error)* |
| **`sampler2D`** | *Incompatible (error)* | *Incompatible (error)* | *Incompatible (error)* | *Incompatible (error)* | Direct sampler binding |

> **Note**: Scalar-to-color promotions preserve opaque alpha (`1.0`). Color-to-scalar conversions use perceptual Rec. 709 luminance weights (`0.2126`, `0.7152`, `0.0722`). All numeric floats are formatted with `fmtFloat()` to avoid `-0`, `NaN`, `Infinity`, and scientific notation; `sampler2D` handles may never be implicitly cast to numeric vectors.

---

## 5. Multi-Pass FBO Partitioning

Most procedural nodes emit inline GLSL expressions inside the active pass's `main()` function. However, spatial filters and derivative-based effects—such as **Height to Normal (3×3 Sobel)**, **Bloom Glow (13-tap star glow)**, **Chromatic Aberration**, and **CRT Monitor**—need to sample neighboring pixels of an already rasterized image.

### Partitioning Rules

A node sets `requiresPass: true` and implements `emitPassShader(ctx)` in its `NodeDefinition`. During code generation:

1. Whenever an active branch feeds into a `requiresPass` node, the compiler flushes all upstream inline code into an intermediate offscreen `RenderPassSpec` (writing `vec4 fragColor = slOut;`).
2. The `requiresPass` node executes in its own subsequent `RenderPassSpec`, reading upstream buffers through generated sampler uniforms (`u_pass_0`, `u_pass_1`, ...) mapped via `pass.inputPasses`.
3. Each pass specifies its own `wrapMode` (`'repeat'` for tileable noise/normals so seamless edges wrap cleanly across UV boundaries, `'clamp'` for screen-space bloom/aberration/CRT effects to prevent edge bleed).
4. **PBR Auxiliary Passes**: If the Output node has any of `albedo`, `normal`, `roughness`, or `height` connected, the compiler emits dedicated offscreen pass specs tagged with `channel: 'albedo' | 'normal' | 'roughness' | 'height'` and records their indices in `result.pbrOutputs`.
   - When previewing a specific PBR channel in 2D, the engine displays that pass directly.
   - In 3D PBR preview modes, those rendered offscreen textures bind directly to the physically based mesh material shader.
   - During 4-map PBR baking, every connected channel renders cleanly into its target buffer at the chosen export resolution.

### On-Demand GLSL Helper Injection

Reusable GLSL utilities (hash functions, 2D/3D noise, FBM loops, SDF primitives, 3D raymarching primitives, HSV conversions) live in `src/core/nodes/glslLib.ts` indexed by string keys. Each active node declares its `helperKeys`; the compiler deduplicates and emits **only** the helpers actually required by that pass.

---

## 6. Line-to-Node Error Mapping & Dual Targets

Raw WebGL2 `gl.getShaderInfoLog()` messages report 1-indexed line numbers inside the compiled fragment shader string—meaningless to an artist editing a node graph.

As the compiler appends lines for each node's declarations and emitted statements into a pass's `fragmentSource`, it populates `pass.lineToNode: Record<number, string>` mapping each 1-indexed GLSL line number to its originating `GraphNode.id`.

- When the WebGL2 engine detects a shader compile error, it matches driver log lines via `/ERROR:\s*\d+:(\d+):/gi` (and warnings via `/WARNING:\s*\d+:(\d+):/gi`), looks up `pass.lineToNode[lineNum] ?? pass.nodeId`, and attaches a `CompileDiagnostic` pointing straight to the responsible node.
- The Studio Code Inspector uses the exact same map to highlight diagnostics inline alongside the generated GLSL—including user-authored lines inside `customGlsl` nodes.

### Dual Compilation Targets

- **`webgl2` (GLSL ES 3.00)**: Emits `#version 300 es`, `precision highp float;`, standard uniforms (`uTime`, `uResolution`, `uMouse`, optional audio uniforms `uAudioBass`, `uAudioMid`, `uAudioTreble`, `uAudioLevel`, `uAudioSpectrum`, plus per-node uniforms—booleans lower to `int` `0`/`1`, while `select`, `colorRamp`, and `code` compile inline), `in vec2 vUv;`, and `out vec4 fragColor;`.
- **`shadertoy`**: Adapts entry signatures to `void mainImage(out vec4 fragColor, in vec2 fragCoord)` using `iTime`, `iResolution`, and `iMouse`, emits constant parameter declarations inline (`const float`/`int`/`vec2`/`vec3`), and labels multi-pass stages as `Buffer A`–`Buffer D` feeding the final `Image` pass.

---

## 7. WebGL2 Engine Lifecycle & 3D PBR Material Preview

The rendering engine (`src/renderer/WebGL2Engine.ts`) encapsulates all WebGL2 state outside React and supports both **2D fullscreen rendering** and **interactive 3D PBR material preview**:

### 2D Multi-Pass Pipeline

1. **Initialization**: Creates a WebGL2 context, compiles a shared 3-vertex full-screen triangle vertex shader (`vec2((gl_VertexID << 1) & 2, gl_VertexID & 2)` — zero VBO overhead), and sets up default textures.
2. **Program & Uniform Caching**: Each `RenderPassSpec` compiles into a linked `WebGLProgram` with cached locations for built-in uniforms (`uTime`, `uResolution`, `uMouse`, audio bands/spectrum), upstream pass samplers, and per-node parameter uniforms. Topology edits recompile programs; slider drags update uniforms in place without recompiling.
3. **Offscreen FBO Pool & Passthrough Blit**: Allocates `FramebufferTarget` objects per intermediate pass, resizing automatically with the viewport and applying `gl.REPEAT` vs. `gl.CLAMP_TO_EDGE` per `pass.wrapMode`. Displayed passes that also feed downstream passes present via a lightweight fullscreen passthrough shader to avoid driver-specific `gl.blitFramebuffer` incompatibilities.
4. **Texture Uploads, Telemetry & Context Loss**: Uploads image inputs safely after load, emits throttled telemetry (`fps`, `frameMs`, `width`, `height`) with clamped deltas, handles `webglcontextlost` / `webglcontextrestored`, and explicitly frees all GPU objects on disposal.

### 3D PBR Preview Pipeline

When `PreviewMode` is set to `'sphere'`, `'cube'`, `'torus'`, or `'plane'`, the engine switches from fullscreen passthrough presentation to a lit 3D preview pass:

1. **Procedural Mesh Geometry (`src/renderer/MeshGeometry.ts`)**: Generates indexed vertex buffers (`position`, `normal`, `tangent`, `uv`) for smooth UV-mapped **Sphere**, beveled/flat-faced **Cube**, seamless **Torus**, and subdivided **Plane** meshes so tangent-space normal maps and vertex displacement operate identically across all four primitives.
2. **Height Displacement**: Samples the compiled `height` FBO inside the vertex shader along the surface vertex normal scaled by the studio displacement control, giving silhouette depth to stone, armor, and cobblestone materials.
3. **Cook-Torrance GGX Shading**: Evaluates physically based microfacet specular and diffuse lighting in the fragment shader:
   - **Normal Distribution (`D`)**: Trowbridge-Reitz GGX.
   - **Geometry Visibility (`G`)**: Smith-Schlick approximation.
   - **Fresnel (`F`)**: Schlick approximation interpolated by metallic factor.
   - **Tangent-Space Normal Mapping**: Transforms the sampled `normal` pass texture through the interpolated `TBN` matrix built from vertex tangents, bitangents, and normals.
   - **Roughness & Fallback Channels**: Consumes connected `albedo`, `normal`, `roughness`, and `height` FBOs directly; when optional PBR ports are unconnected, gracefully falls back to the main `color` frame and neutral surface defaults.
4. **Procedural HDRI-Style Environments**: Computes spherical/dome ambient and specular environment reflections analytically across 4 `EnvironmentPreset` moods—`'studio'`, `'sunset'`, `'cyber'`, and `'obsidian'`—eliminating external `.hdr` asset downloads so the studio stays 100% local-first.
5. **Orbit Camera**: Interactive pointer drag orbits azimuth/elevation smoothly and scroll wheel zooms camera distance, with optional turntable auto-rotation.

---

## 8. Shared Single-Context `ThumbnailBaker` & `compileNodePreview()`

Rendering live previews on dozens of graph cards with one WebGL context per card quickly hits browser context limits (typically 8–16 active contexts). ShaderLoom avoids this entirely with a **two-part inline preview pipeline**:

1. **`compileNodePreview()` (Core Compiler)**: Generates a lightweight, self-contained single-pass fragment shader targeting a single node (and its upstream dependencies, or default inputs when disconnected) without mutating the primary `mainOutput` graph compilation.
2. **`ThumbnailBaker` (`src/renderer/ThumbnailBaker.ts`)**: Owns **one shared offscreen WebGL2 context** sized at `64×64` pixels.
   - Compiles and caches preview programs keyed by generated shader hash, evicting stale entries when graphs change.
   - Bakes queued dirty nodes asynchronously/incrementally using a fullscreen triangle draw into the single `64×64` framebuffer, reads pixels or draws to a 2D target canvas / image URL (`toDataURL` or `ImageBitmap`), and publishes compact thumbnails to `NodeCard` components.
   - Supports clean teardown on unmount and handles WebGL context loss gracefully without affecting the main studio viewport.

---

## 9. `AudioReactiveEngine` (WebAudio Synth & Microphone DSP)

`src/audio/AudioReactiveEngine.ts` decouples audio capture and spectral analysis from React and WebGL2:

- **Input Modes**: Supports a **live microphone** stream (`navigator.mediaDevices.getUserMedia`) routed through `AudioContext` + `AnalyserNode`, as well as a **built-in procedural WebAudio synth / deterministic DSP fallback** so audio-reactive presets animate vividly out of the box even without a microphone or prior user gesture (or in headless/muted environments).
- **Band Extraction & Smoothing**: Aggregates FFT bins into normalized `AudioBands`:
  - `bass` (low-frequency energy)
  - `mid` (mid-range presence)
  - `treble` (high-frequency shimmer)
  - `level` (overall RMS/energy envelope)
  - `bins` (normalized 64-bin spectrum uploaded to a `64×1` 1D-style `R8`/`RGBA` WebGL2 texture uniform `uAudioSpectrum`)
- **Zero-Allocation Hot Loop**: Updates existing float buffers and applies exponential attack/release smoothing per animation frame only when active passes declare `usesAudio: true`.

---

## 10. Offscreen PBR Baking, WebM Video Recorder & Exports

### Vertical Pixel Flip for PNG Baking

WebGL framebuffers store row `0` at the **bottom** edge, whereas HTML Canvas, PNG encoders, and game engines place row `0` at the **top** edge. When baking at arbitrary resolution (e.g., `512×512`, `1024×1024`, or `2048×2048`):

1. Resize temporary bake FBOs to `(exportWidth, exportHeight)` and execute passes up to the target channel.
2. Read pixels via `gl.readPixels(..., gl.RGBA, gl.UNSIGNED_BYTE, buffer)`.
3. Swap scanlines vertically in memory (`y` ↔ `height - 1 - y`) before writing to an offscreen `<canvas>` and calling `toBlob('image/png')`.
4. Restore live viewport FBO dimensions immediately afterward.

For PBR materials, `src/export/exportManager.ts` bundles `<name>_final.png` alongside every connected channel (`albedo`, `normal`, `roughness`, `height`) and a JSON manifest.

### WebM Video Loop Exporter (`src/export/videoExporter.ts`)

Captures smooth real-time shader animations directly from the WebGL2 viewport canvas:

- Uses `canvas.captureStream(fps)` piped into the browser's `MediaRecorder` API with codec fallback selection (`video/webm;codecs=vp9` → `video/webm;codecs=vp8` → `video/webm`).
- Tracks elapsed capture duration and progress callbacks, stops cleanly once the requested loop length completes, assembles recorded chunks into a `video/webm` `Blob`, and handles unsupported-codec or aborted-capture states gracefully.

### Zero-Dependency CRC32 ZIP Writer (`src/export/zipWriter.ts`)

Bundles baked PBR PNG maps into a downloadable `.zip` archive using a minimal **PKZIP store-mode (method `0`)** writer (`createZip(entries: ZipEntry[]): Uint8Array`)—since PNGs are already compressed, store mode avoids redundant CPU deflate work while maintaining universal compatibility with Blender, Unity, Unreal Engine, macOS Archive Utility, and Windows Explorer. Computes IEEE 802.3 CRC-32 checksums via a 256-entry lookup table (`0xEDB88320`), sets the UTF-8 flag (`0x0800`), writes DOS timestamps, and emits Local File Headers, Central Directory File Headers, and End of Central Directory records in little-endian layout.

### Standalone HTML Packaging (`src/export/htmlExporter.ts`)

Exports a single self-contained `.html` document containing a responsive full-viewport `<canvas>`, an embedded WebGL2 bootstrapper with serialized `RenderPassSpec[]` data, and a `requestAnimationFrame` loop supporting `uTime`, `uResolution`, and pointer-driven `uMouse`. Metadata and serialized JSON are safely escaped (`escapeHtml()`, `<` → `\u003c`, line separator escapes) to prevent script breakouts or HTML injection when opened offline via `file://`.
