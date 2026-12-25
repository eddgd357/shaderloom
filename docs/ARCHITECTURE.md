# ShaderLoom Architecture

ShaderLoom is engineered around a strict separation between its **pure headless core**, its **WebGL2 rendering and export engine**, and its **React studio shell**. The core compiler has zero DOM, WebGL, or React imports, allowing identical compilation behavior in the browser studio, automated Vitest suites, and the standalone Node.js CLI.

---

## 1. High-Level Pipeline

```mermaid
flowchart LR
    A["ShaderGraph JSON (v1)"] --> B["Deserialization & Schema Validation"]
    B --> C["DAG Check & Cycle Detection"]
    C --> D["Backward Dead-Node Elimination"]
    D --> E["Multi-Pass FBO Partitioner"]
    E --> F["GLSL Codegen (WebGL2 / Shadertoy)"]
    F --> G["RenderPassSpec[] + lineToNode Map"]
    G --> H["WebGL2 Engine (Ping-Pong FBOs)"]
    G --> I["Code Inspector & CLI Output"]
    H --> J["Viewport / PNG Bake / 4-Map PBR ZIP"]
```

The central output of compilation is `CompileResult` (defined in `src/core/types.ts`), containing:

- `ok`: `true` when zero `error`-severity diagnostics exist.
- `target`: `'webgl2'` or `'shadertoy'`.
- `passes`: ordered `RenderPassSpec[]` executed sequentially from index `0` to `n - 1`.
- `combinedSource`: human-readable concatenated shader source for inspection and export.
- `diagnostics`: typed errors/warnings optionally tagged with `nodeId`, `edgeId`, and `line`.
- `stats`: `totalNodes`, `activeNodes`, `passCount`, and `uniformCount`.
- `pbrOutputs`: map of connected auxiliary PBR channels (`albedo`, `normal`, `roughness`, `height`) to the `RenderPassSpec` index that renders them.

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
- `CompileStats.totalNodes` vs. `CompileStats.activeNodes` surfaces the exact pruning count in both the studio and `shaderloom inspect`.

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
   - When previewing a specific PBR channel in the studio, the engine displays that pass directly.
   - During 4-map PBR baking, every connected channel renders cleanly into its target buffer at the chosen export resolution.

### On-Demand GLSL Helper Injection

Reusable GLSL utilities (hash functions, 2D/3D noise, FBM loops, SDF primitives, HSV conversions) live in `src/core/nodes/glslLib.ts` indexed by string keys. Each active node declares its `helperKeys`; the compiler deduplicates and emits **only** the helpers actually required by that pass.

---

## 6. Line-to-Node Error Mapping

Raw WebGL2 `gl.getShaderInfoLog()` messages report 1-indexed line numbers inside the compiled fragment shader string—meaningless to an artist editing a node graph.

As the compiler appends lines for each node's declarations and emitted statements into a pass's `fragmentSource`, it populates `pass.lineToNode: Record<number, string>` mapping each 1-indexed GLSL line number to its originating `GraphNode.id`.

- When the WebGL2 engine detects a shader compile error, it matches driver log lines via `/ERROR:\s*\d+:(\d+):/gi` (and warnings via `/WARNING:\s*\d+:(\d+):/gi`), looks up `pass.lineToNode[lineNum] ?? pass.nodeId`, and attaches a `CompileDiagnostic` pointing straight to the responsible node.
- The Studio Code Inspector uses the exact same map to highlight diagnostics inline alongside the generated GLSL.

### Dual Compilation Targets

- **`webgl2` (GLSL ES 3.00)**: Emits `#version 300 es`, `precision highp float;`, standard uniforms (`uTime`, `uResolution`, `uMouse`, plus per-node uniforms—booleans are lowered to `int` `0`/`1`, while `select` and `colorRamp` compile inline), `in vec2 vUv;`, and `out vec4 fragColor;`.
- **`shadertoy`**: Adapts entry signatures to `void mainImage(out vec4 fragColor, in vec2 fragCoord)` using `iTime`, `iResolution`, and `iMouse`, emits constant parameter declarations inline (`const float`/`int`/`vec2`/`vec3`), and labels multi-pass stages as `Buffer A`–`Buffer D` feeding the final `Image` pass.

---

## 7. WebGL2 Engine Lifecycle

The rendering engine (`src/renderer/WebGL2Engine.ts`) encapsulates all WebGL2 state outside React:

1. **Initialization**: Creates a WebGL2 context, compiles a shared 3-vertex full-screen triangle vertex shader (`vec2((gl_VertexID << 1) & 2, gl_VertexID & 2)` — zero vertex buffer allocation overhead), and sets up default texture bindings.
2. **Program & Uniform Caching**: Each `RenderPassSpec` compiles into a linked `WebGLProgram` with cached locations for built-in uniforms (`uTime`, `uResolution`, `uMouse`, `uFrame`), upstream pass samplers (`passSamplers`), and per-node parameter uniforms.
   - **Topology changes** (adding/removing/rewiring nodes) trigger recompilation and rebuild pass programs.
   - **Parameter edits** (dragging sliders, picking colors, toggling options) update cached uniforms in place on the next frame with zero shader recompilation stall.
3. **Offscreen FBO Pool & Passthrough Blit**: Allocates `FramebufferTarget` objects (`framebuffer`, `texture`, `width`, `height`, `wrapMode`) per intermediate pass, resized automatically on viewport dimension changes. Wrap parameters (`gl.REPEAT` vs. `gl.CLAMP_TO_EDGE`) are applied per `pass.wrapMode`. Whenever the currently displayed pass is also sampled by a downstream pass (e.g., previewing `normal` or `height`), the engine presents it via a lightweight fullscreen passthrough shader (`BLIT_FRAGMENT_SHADER`) rather than `gl.blitFramebuffer`, avoiding multisampled or format-mismatched default backbuffer rejections across WebGL2 drivers.
4. **Texture Uploads**: Image inputs (`HTMLImageElement`, `ImageBitmap`, or `HTMLCanvasElement`) upload into WebGL textures after checking readiness (`complete && naturalWidth > 0`) and are disposed cleanly on replacement or teardown.
5. **Telemetry & Context Loss**: Emits throttled telemetry snapshots (`fps`, `frameMs`, `width`, `height`) every 500 ms with delta clamping (`MAX_DELTA_SECONDS = 0.25`). Listens to `webglcontextlost` and `webglcontextrestored` to pause rendering safely and rebuild GPU resources once the browser restores the context.
6. **Disposal**: Deletes programs, framebuffers, textures, and VAO resources explicitly on unmount so hot reloads and test runs never leak GPU memory.

---

## 8. Offscreen PBR Baking & Vertical Pixel Flip

WebGL framebuffers store row `0` at the **bottom** edge of the image (`(0, 0)` is bottom-left in OpenGL/WebGL convention), whereas HTML Canvas, PNG encoders, and game-engine texture coordinates place row `0` at the **top** edge.

When baking a frame or PBR map at arbitrary resolution (e.g., `512×512`, `1024×1024`, or `2048×2048`):

1. Resize temporary bake FBOs to `(exportWidth, exportHeight)` and execute all passes up to the target pass (`final`, `albedo`, `normal`, `roughness`, or `height`).
2. Read pixels into a `Uint8Array` via `gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, buffer)`.
3. Flip rows vertically in memory—swapping row `y` with row `(height - 1 - y)` across `width * 4` bytes per scanline—before writing into an `ImageData` on an offscreen 2D `<canvas>` and calling `toBlob('image/png')`.
4. Restore the live viewport FBO dimensions immediately afterward so the interactive canvas never flickers.

For PBR materials, `src/export/exportManager.ts` bakes `<name>_final.png` alongside every connected channel (`<name>_albedo.png`, `<name>_normal.png`, `<name>_roughness.png`, `<name>_height.png`) plus a JSON manifest inside the archive.

---

## 9. Zero-Dependency CRC32 ZIP Writer

To bundle the 4 baked PBR PNG maps into a single downloadable `.zip` archive without pulling in external archiving dependencies, `src/export/zipWriter.ts` implements a minimal **PKZIP store-mode (method `0`)** writer (`createZip(entries: ZipEntry[]): Uint8Array`):

- PNG files are already deflate-compressed, so store mode avoids wasted CPU compression time while maintaining universal compatibility across Windows Explorer, macOS Archive Utility, Blender, Unity, and Unreal Engine.
- For each file entry (`{ name, data: Uint8Array }`), `crc32()` computes an IEEE 802.3 **CRC-32** checksum using a precomputed 256-entry lookup table (`0xEDB88320` polynomial).
- Marks filenames with the UTF-8 general-purpose bit flag (`0x0800`), sets `VERSION_NEEDED = 20`, writes DOS timestamps, and emits the exact binary layout using little-endian `DataView` writes (supporting up to 65,535 entries):
  1. **Local File Header** (`0x04034B50`) + UTF-8 filename + raw PNG bytes.
  2. **Central Directory File Header** (`0x02014B50`) per entry with CRC-32, sizes, and local header byte offset.
  3. **End of Central Directory Record** (`0x06054B50`) pointing to the central directory offset and total byte size.

The resulting `Uint8Array` is wrapped directly into a downloadable `Blob` with MIME type `application/zip`.

---

## 10. Standalone HTML Packaging

`src/export/htmlExporter.ts` exports a shader as a single self-contained `.html` document containing:

- A minimal responsive full-viewport `<canvas>` styled with dark neutral background.
- An embedded WebGL2 bootstrapper with the exact full-screen triangle shader, serialized pass graph (`passes[]` with fragment sources, `inputPasses`, `wrapMode`, and initial uniform values), and a `requestAnimationFrame` render loop supporting `uTime`, `uResolution`, and pointer-driven `uMouse`.
- Safe escaping of shader metadata (`escapeHtml()` on the title) and inline JSON serialization (`<` escaped as `\u003c`, plus `\u2028` / `\u2029` line-separator escaping) to prevent premature `</script>` termination or HTML injection when embedding untrusted graph metadata.

The exported file opens directly from disk (`file://`) in any modern WebGL2 browser with zero external scripts, stylesheets, or network calls.
