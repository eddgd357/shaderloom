# Changelog

All notable changes to ShaderLoom are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and
this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
