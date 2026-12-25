# Changelog

All notable changes to ShaderLoom are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and
this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.0.0] - 2026-12-25

### Added

- **Interactive 3D PBR Material Preview**:
  - Added procedural indexed mesh builders (`src/renderer/MeshGeometry.ts`) for `Sphere`, `Cube`, `Torus`, and `Plane` preview modes with tangents, normals, and seamless UVs.
  - Added Cook-Torrance GGX PBR shader pipeline with tangent-space normal mapping, vertex height displacement, orbit/zoom camera, and 4 analytical HDRI-style lighting environments (`studio`, `sunset`, `cyber`, `obsidian`).
- **Expanded Procedural Node Library (57 Nodes, 9 Categories)**:
  - **3D Raymarching (`raymarch`, 5 nodes)**: `raymarchSphere`, `raymarchTorusKnot`, `raymarchFractal`, `raymarchTerrain`, and `raymarchMetaballs`.
  - **Audio Reactive (`audio`, 3 nodes)**: `audioSpectrum`, `audioPulse`, and `audioWave` wired to live audio uniform bindings (`usesAudio`).
  - **Custom GLSL (`math`)**: `customGlsl` node with `CodeParamSpec` inline editor and full line-to-node error diagnostics.
- **8 New Built-In Presets (16 Total) & Preset Gallery**:
  - Added `liquid-chrome-metaballs`, `menger-neon-fractal`, `alien-canyon`, `audio-cyber-pulse`, `audio-synthwave-eq`, `scifi-hex-armor-pbr`, `mossy-cobblestone-pbr`, and `stylized-water-caustics`.
  - Added visual **Preset Gallery Modal** (`src/components/PresetGalleryModal.tsx`, shortcut `G`).
- **Live 64×64 Inline Node Thumbnails & Node Groups**:
  - Added `compileNodePreview()` in the compiler and single shared WebGL2 context `ThumbnailBaker` (`src/renderer/ThumbnailBaker.ts`) to bake per-node 64×64 previews without hitting browser context limits.
  - Added **Node Groups** (`Ctrl+G`) persisted in schema v2 `.shaderloom.json` files (`groups?: NodeGroup[]`).
- **WebAudio Reactive Engine**:
  - Added `src/audio/AudioReactiveEngine.ts` supporting both live microphone FFT capture and a procedural synth/DSP fallback producing smoothed `bass`, `mid`, `treble`, `level`, and 12-bin `bins` signals.
- **WebM Video Loop Exporter**:
  - Added `src/export/videoExporter.ts` using `canvas.captureStream()` and `MediaRecorder` with automatic VP9/VP8 codec fallback.
- **Headless CLI v2.0.0 & Benchmarking**:
  - Bumped CLI banner to `2.0.0`.
  - Added `benchmark <file.shaderloom.json> [--iterations <n>] [--target webgl2|shadertoy] [--json]` with 2 warmup runs and high-resolution `process.hrtime.bigint()` timing reporting `minMs`, `avgMs`, `p50Ms`, `p95Ms`, `maxMs`, `compilesPerSec`, `activeNodes`, `passCount`, and `uniformCount`.

- **Automated Test Suite**:
  - Expanded Vitest suite to **121 tests across 7 suites** (adding `tests/mesh-geometry.test.ts`, `compileNodePreview`, `usesAudio`, `customGlsl`, `groups` serialization, 16-preset checks, and CLI `benchmark` coverage).

### Changed

- Updated documentation (`README.md`, `docs/ARCHITECTURE.md`, `docs/NODE_REFERENCE.md`) for v2.0.0 capabilities, 57 nodes, 16 presets, 3D PBR preview, thumbnails, audio engine, WebM export, and CLI benchmarking.

## [1.0.0] - 2026-12-25

### Added

- **Multi-Pass DAG-to-GLSL ES 3.00 Compiler**:
  - Cycle detection and structural graph validation with node/edge diagnostics.
  - Backward dead-node elimination so only nodes reachable from the Output node (or connected PBR channels) are compiled.
  - Automatic port type coercion between `float`, `vec2`, `vec3`, and `vec4`.
  - Automatic multi-pass offscreen FBO partitioning for neighborhood-sampling nodes (`requiresPass`) and optional PBR auxiliary channels (`albedo`, `normal`, `roughness`, `height`).
  - Dual compilation targets: WebGL2 GLSL ES 3.00 and Shadertoy-compatible GLSL.
  - 1-indexed fragment shader line-to-node mapping for pinpointing GPU compiler errors directly on the graph.
- **Procedural Node Library**:
  - 48 modular nodes across seven categories: Inputs (10), Noise & Patterns (9), SDF Shapes (6), Math & Vectors (8), Color & Blending (5), Effects & PBR (9), and Output (1).
  - Reusable GLSL helper library injected on demand only when referenced by active nodes.
- **Built-In Presets**:
  - Eight curated starting graphs: `Bioluminescent Voronoi`, `Liquid Aurora`, `Obsidian Basalt PBR`, `Neon Cyber CRT`, `SDF Mandala`, `Volcanic Lava`, `Halftone Wave`, and `Marble Mosaic PBR`.
- **WebGL2 Live Studio Engine**:
  - Ping-pong offscreen framebuffer management with seamless resize, wrap mode control (`repeat` / `clamp`), and live uniform updates without shader recompilation.
  - Real-time PBR channel switcher (`final`, `albedo`, `normal`, `roughness`, `height`).
  - Offscreen high-resolution baking with vertical pixel flip correction for PNG exports.
  - Live telemetry (FPS, frame time, viewport resolution) and WebGL context-loss handling.
- **Studio UI & Local-First Persistence**:
  - Infinite pan/zoom node canvas with typed color-coded ports, bezier edges, quick-add palette, undo/redo history, and inspector panel.
  - Live GLSL ES 3.00 / Shadertoy code inspector with line diagnostics.
  - Versioned `.shaderloom.json` import/export and shareable URL-hash graph links.
  - Automated Vitest test suite (80 tests across 6 suites covering compiler, nodes, presets, history/serialization, exporters, and CLI).
- **Export Suite**:
  - Standalone self-contained HTML viewer export.
  - Pure GLSL ES 3.00 and Shadertoy source export.
  - High-resolution PNG frame snapshots.
  - Zero-dependency CRC32 store-mode ZIP archive containing the 4 PBR texture maps (`albedo`, `normal`, `roughness`, `height`).
- **Headless Node.js CLI (`shaderloom`)**:
  - Zero external runtime dependencies beyond Node built-ins.
  - Subcommands: `help`, `list-nodes`, `presets`, `validate`, `inspect`, and `compile` with optional `--json` output and deterministic exit codes.
- **Open-Source Infrastructure**:
  - GitHub Actions CI matrix across Node.js 22 and 24 (`typecheck`, `test`, `build`, `build:cli`).
  - GitHub Pages deployment workflow.
  - MIT license, architecture guide, node reference, contributing guide, security policy, and issue/PR templates.
