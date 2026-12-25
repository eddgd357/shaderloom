<p align="center">
  <img src="docs/assets/hero-banner.png" alt="ShaderLoom v2.0 Hero Banner" width="100%" />
</p>

<h1 align="center">ShaderLoom v2.0</h1>

<p align="center">
  <strong>Local-first, node-based procedural GPU shader, 3D raymarching, audio-reactive, and PBR material studio powered by a multi-pass DAG-to-GLSL ES 3.00 compiler.</strong>
</p>

<p align="center">
  <a href="https://github.com/eddgd357/shaderloom/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/eddgd357/shaderloom/ci.yml?branch=main&label=CI" alt="CI Status" /></a>
  <img src="https://img.shields.io/badge/version-2.0.0-38bdf8.svg" alt="Version: 2.0.0" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MITNC--1.0_(No_Claude)-red.svg" alt="License: MITNC-1.0 (No Claude)" /></a>
  <img src="https://img.shields.io/badge/WebGL2-GLSL%20ES%203.00-38bdf8.svg" alt="WebGL2 GLSL ES 3.00" />
  <img src="https://img.shields.io/badge/TypeScript-5.7%2B-3178c6.svg" alt="TypeScript 5.7+" />
  <img src="https://img.shields.io/badge/Vite-6-a78bfa.svg" alt="Vite 6" />
  <img src="https://img.shields.io/badge/CLI-Node.js%2022%2B-fbbf24.svg" alt="Headless Node.js CLI" />
</p>

> **License notice (MIT + NO CLAUDE / `MITNC-1.0`):** This project uses the custom source-available **MIT + NO CLAUDE License (`MITNC-1.0`)** — free to use, modify, and redistribute for everyone **except** Anthropic, PBC, its affiliates, crawlers, training pipelines, and Claude models/products (see [LICENSE](LICENSE)).

ShaderLoom v2.0 compiles visual node graphs directly into clean, multi-pass GLSL ES 3.00 and Shadertoy-ready shaders in real time, running entirely in the browser with zero backend or account requirements. Author animated 3D raymarched scenes, audio-reactive visuals, custom GLSL snippets, and seamless PBR materials visually on an infinite canvas with live 64×64 node thumbnails, orbitable 3D PBR previews, WebM video loop recording, 4-map PBR ZIP packs, standalone HTML viewers, and a zero-dependency Node.js CLI with compiler benchmarking.

---

## Live Studio Previews

### Bioluminescent Voronoi — Live Canvas & Node Graph
![Bioluminescent Voronoi inside ShaderLoom Studio](docs/assets/studio-voronoi.png)
*Compose layered noise, Voronoi cellular fields, domain warping, and cosine palettes on an infinite pan/zoom canvas with live 64×64 inline node thumbnails, collapsible Node Groups (`Ctrl+G`), and instant WebGL2 feedback.*

### Interactive 3D PBR Material Preview
![Interactive 3D PBR material preview in ShaderLoom v2.0](docs/assets/studio-3d-pbr.png)
*Inspect seamless procedural materials on interactive `Sphere`, `Cube`, `Torus`, and `Plane` meshes with real-time Cook-Torrance GGX shading, tangent-space normal mapping, height displacement, and 4 studio lighting environments (`Studio`, `Sunset`, `Cyber`, `Obsidian`).*

### 3D Raymarching & Volumetric Sculptures
![3D raymarched scene preview inside ShaderLoom v2.0](docs/assets/studio-raymarch.png)
*Drop ready-to-wire 3D raymarching nodes—spheres, torus knots, Menger fractals, alien canyons, and liquid-chrome metaballs—directly into the graph and blend them with bloom, chromatic aberration, and color grading.*

### GLSL ES 3.00 & Shadertoy Code Inspector
![Live GLSL ES 3.00 and Shadertoy code inspector in ShaderLoom](docs/assets/studio-glsl.png)
*Author inline snippets with the Custom GLSL node and switch seamlessly between WebGL2 GLSL ES 3.00 and Shadertoy targets to inspect, copy, or download clean shader code backed by 1-indexed line-to-node error mapping.*

---

## What's New in v2.0.0

- **Interactive 3D PBR Material Preview**: Orbit and zoom live `Sphere`, `Cube`, `Torus`, or `Plane` meshes shaded with Cook-Torrance GGX lighting, tangent-space normal mapping, vertex height displacement, and 4 procedural HDRI-style environments (`Studio`, `Sunset`, `Cyber`, `Obsidian`).
- **57 Procedural Nodes Across 9 Categories**: Expands the library with **3D Raymarching** (5 nodes), **Audio Reactive** (3 nodes), and **Custom GLSL** (`customGlsl` under Math & Vectors).
- **16 Built-In Presets & Visual Preset Gallery (`G`)**: Browse, filter, and load 16 curated shader graphs spanning procedural patterns, 3D raymarching, audio-reactive visualizers, retro CRT art, and seamless 4-map PBR materials.
- **Live 64×64 Inline Node Thumbnails**: A single shared WebGL2 `ThumbnailBaker` context renders crisp per-node previews directly on graph cards without exhausting browser WebGL context limits.
- **Node Groups (`Ctrl+G`)**: Organize large graphs into labeled, color-coded visual frames that move cleanly with contained nodes and persist in `.shaderloom.json` v2 files.
- **WebAudio Synth & Microphone Engine**: Drive shaders with real-time `bass`, `mid`, `treble`, and overall level signals plus a 64-bin FFT spectrum texture from either a built-in procedural synth/DSP fallback or live microphone input.
- **WebM Video Loop Recorder**: Capture smooth, shareable animated WebM loops directly from the live WebGL2 viewport via the browser `MediaRecorder` API.
- **CLI `benchmark` Command**: Measure `compileGraph()` latency (`min`, `avg`, `p50`, `p95`, `max`) and throughput (`compiles/sec`) with warmup iterations and optional `--json` reporting.

---

## Core Capabilities

- **Multi-Pass DAG Compiler**: Validates graph structure and detects cycles, performs backward dead-node elimination from active outputs, coerces compatible port types (`float`, `vec2`, `vec3`, `vec4`), injects only referenced GLSL helper routines, and partitions neighborhood-sampling nodes into offscreen framebuffer passes automatically.
- **WebGL2 Live Engine**: Drives real-time multi-pass rendering and 3D PBR mesh previews with ping-pong offscreen FBOs, uniform-only hot updates (zero recompilation while dragging sliders), `repeat`/`clamp` wrap modes, live telemetry (FPS, frame time, resolution), and graceful context-loss handling.
- **PBR Material Authoring & 4-Map ZIP Export**: Wire `Albedo`, `Normal`, `Roughness`, and `Height` channels directly into the Output node, preview any channel on 2D or 3D geometry, and bake a seamless high-resolution 4-map PNG archive using a built-in zero-dependency CRC32 ZIP writer.
- **Standalone HTML, GLSL, WebM & Shareable Links**: Export self-contained offline HTML viewers, clean WebGL2 GLSL ES 3.00 fragment shaders, Shadertoy-compatible `mainImage` shaders, PNG snapshots, animated WebM video loops, versioned `.shaderloom.json` graphs, and copyable URL-hash links straight from the studio.
- **Headless CLI**: Validate, inspect, benchmark, list nodes, export built-in presets, and compile `.shaderloom.json` graphs to GLSL ES 3.00 or Shadertoy in CI pipelines or automation scripts using pure Node.js built-ins.

---

## Architecture

ShaderLoom keeps its graph compiler, node definitions, presets, and serialization completely decoupled from React and the DOM so the exact same pipeline powers both the browser studio and the headless CLI.

```mermaid
flowchart LR
    G["ShaderGraph (.shaderloom.json v1/v2)"] --> V["DAG Validator & Cycle Detection"]
    V --> D["Backward Dead-Node Elimination"]
    D --> P["Multi-Pass FBO Partitioner"]
    P --> C["GLSL ES 3.00 / Shadertoy Codegen"]
    C --> W["WebGL2 Engine (2D FBOs + 3D PBR Preview)"]
    C --> T["Shared ThumbnailBaker (64x64 Previews)"]
    A["AudioReactiveEngine (Synth / Mic)"] --> W
    C --> I["Code Inspector & Line-to-Node Map"]
    C --> CLI["Headless Node CLI (validate / compile / benchmark)"]
    W --> E["Exporters (PNG / WebM / 4-Map PBR ZIP / HTML)"]
```

For a deep dive into compiler passes, type coercion rules, the 3D PBR preview shader, `ThumbnailBaker`, `AudioReactiveEngine`, WebM recording, offscreen pixel flipping, and the store-mode ZIP encoder, read [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

---

## Quick Start

**Prerequisites**: [Node.js](https://nodejs.org/) 22+ and [pnpm](https://pnpm.io/) 10+ (11 recommended).

```bash
# 1. Clone the repository
git clone https://github.com/eddgd357/shaderloom.git
cd shaderloom

# 2. Install dependencies
pnpm install

# 3. Start the live studio dev server (http://127.0.0.1:5173)
pnpm dev
```

Common workspace scripts:

```bash
pnpm typecheck   # Strict TypeScript check across studio, tests, and CLI
pnpm test        # Run all 121 Vitest unit & integration tests (7 suites)
pnpm build       # Build production studio bundle into dist/
pnpm build:cli   # Compile headless CommonJS CLI into dist-cli/
pnpm preview     # Preview the built studio bundle locally (port 4173)
pnpm cli -- help # Run the headless CLI directly via tsx
```

---

## Headless CLI

The CLI (`v2.0.0`) ships with zero external runtime dependencies beyond Node.js built-ins (`node:fs`, `node:path`, `node:process`) and can be run via `pnpm cli -- <command>` during development or `node dist-cli/cli/index.js <command>` after `pnpm build:cli`.

```bash
# Show all commands, version banner, and flags
pnpm cli -- help

# List all 57 registered nodes (optionally filtered by category or formatted as JSON)
pnpm cli -- list-nodes
pnpm cli -- list-nodes --category raymarch --json

# List all 16 built-in presets or export a preset graph to disk
pnpm cli -- presets
pnpm cli -- presets --export bioluminescent-voronoi --out voronoi.shaderloom.json

# Validate a graph (exit 0 on success, exit 1 on errors, exit 2 on bad args)
pnpm cli -- validate voronoi.shaderloom.json

# Inspect active vs. total nodes, pass count, uniforms, PBR outputs, and diagnostics
pnpm cli -- inspect voronoi.shaderloom.json --json

# Compile to WebGL2 GLSL ES 3.00 or Shadertoy GLSL
pnpm cli -- compile voronoi.shaderloom.json --target webgl2 --out voronoi.frag
pnpm cli -- compile voronoi.shaderloom.json --target shadertoy --out voronoi.shadertoy.glsl

# Benchmark compileGraph() latency and throughput (2 warmup runs, 1..5000 iterations)
pnpm cli -- benchmark voronoi.shaderloom.json --iterations 100 --target webgl2
pnpm cli -- benchmark voronoi.shaderloom.json --iterations 200 --json
```

---

## Built-In Presets (16)

Press **`G`** inside the studio to open the visual **Preset Gallery**, or run `pnpm cli -- presets` to list exact IDs and export any preset to `.shaderloom.json`.

| Preset | ID | Category | Highlights |
| --- | --- | --- | --- |
| **Bioluminescent Voronoi** | `bioluminescent-voronoi` | Procedural | Domain-warped Voronoi crystal cells with pulsing cyan, emerald, and violet membranes enhanced by multi-pass bloom |
| **Liquid Aurora** | `liquid-aurora` | Atmospheric | Silky northern lights ribbons sculpted with domain-warped FBM noise, sine wave modulation, cosine color cycling, and film grain |
| **Obsidian Basalt PBR** | `obsidian-basalt-pbr` | PBR Material | Fractured volcanic obsidian stone threaded with glossy gold mineral veins, exporting all 4 PBR maps (`albedo`, `normal`, `roughness`, `height`) |
| **Neon Cyber CRT** | `neon-cyber-crt` | Retro | Synthwave sunset sun and glowing horizon grid fed through multi-pass chromatic aberration and a curved phosphor CRT monitor |
| **SDF Mandala** | `sdf-mandala` | Geometry | Counter-rotating signed distance polygon and star carved with smooth booleans, shaded via a spectral cosine palette and bloom |
| **Volcanic Lava** | `volcanic-lava` | Nature | Cooling basalt crust fractured by flowing incandescent magma veins sculpted with domain-warped FBM, Voronoi edges, a fiery ramp, and bloom |
| **Halftone Wave** | `halftone-wave` | Graphic | Kinetic pop-art wave interference printed through a rotated halftone dot screen with bold retro color stops and subtle vignette |
| **Marble Mosaic PBR** | `marble-mosaic-pbr` | PBR Material | Polished Carrara marble tiles inlaid with grey and brushed gold veins over matte recessed grout, exporting all 4 PBR maps (`albedo`, `normal`, `roughness`, `height`) |
| **Liquid Chrome Metaballs** | `liquid-chrome-metaballs` | 3D Raymarching | Orbiting metallic metaballs blended smoothly in 3D with reflective highlights and neon studio lighting |
| **Menger Neon Fractal** | `menger-neon-fractal` | 3D Raymarching | Recursive raymarched Menger sponge tunnel illuminated by electric emissive accents and atmospheric depth |
| **Alien Canyon** | `alien-canyon` | 3D Raymarching | Procedural sculpted canyon terrain with warm atmospheric fog, layered rock bands, and dramatic sun angle |
| **Audio Cyber Pulse** | `audio-cyber-pulse` | Audio Reactive | Bass-driven radial cyber pulse synced to the WebAudio synth/microphone engine with crisp neon rings and glow |
| **Audio Synthwave EQ** | `audio-synthwave-eq` | Audio Reactive | Live multi-band spectrum equalizer and waveform analyzer styled in vibrant synthwave gradients |
| **Sci-Fi Hex Armor PBR** | `scifi-hex-armor-pbr` | PBR Material | Beveled hexagonal armored plating with metallic sheen, micro-wear roughness, and recessed panel seams across all 4 PBR maps |
| **Mossy Cobblestone PBR** | `mossy-cobblestone-pbr` | PBR Material | Weathered interlocking stone cobbles with organic moss-filled mortar, exporting seamless `albedo`, `normal`, `roughness`, and `height` maps |
| **Stylized Water Caustics** | `stylized-water-caustics` | Nature | Animated refracted caustic light networks shimmering over deep turquoise water gradients |

---

## Node Categories (57 Nodes)

See [`docs/NODE_REFERENCE.md`](docs/NODE_REFERENCE.md) for the full catalog of ports, parameters, and multi-pass flags.

| Category | Count | Description |
| --- | ---: | --- |
| **Inputs** | 10 | UV coordinates, animation time, resolution, mouse coordinates, constants, and image textures |
| **Noise & Patterns** | 9 | Simplex, Perlin, FBM, Voronoi cellular fields, domain warp, checker, brick, wave, and gradient |
| **SDF Shapes** | 6 | 2D signed distance primitives, smooth boolean ops, and anti-aliased fill/glow renderer |
| **3D Raymarching** | 5 | Real-time raymarched spheres, torus knots, Menger fractals, terrain canyons, and metaballs |
| **Math & Vectors** | 9 | Arithmetic, trig, remap, clamp, mix, smoothstep, vector combine/split, and inline Custom GLSL |
| **Color & Blending** | 5 | Multi-stop color ramps, cosine palettes, HSV adjustment, posterize, and blend modes |
| **Audio Reactive** | 3 | Live WebAudio FFT spectrum bars, bass/mid/treble pulse triggers, and scrolling waveform scope |
| **Effects & PBR** | 9 | Multi-pass Sobel normals, PBR lighting, bloom, chromatic aberration, CRT, vignette, halftone, grain, pixelate |
| **Output** | 1 | Master frame output plus optional `Albedo`, `Normal`, `Roughness`, and `Height` PBR channels |

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Space` / `Tab` / `Ctrl+K` | Open Quick-Add node palette |
| `G` | Open visual Preset Gallery |
| `Ctrl+G` | Group selected nodes into a color-coded frame |
| `Double-Click` | Spawn a node at cursor position |
| `Drag Empty` | Pan the infinite canvas |
| `Shift + Drag` | Marquee box select multiple nodes |
| `Wheel` | Zoom centered on cursor |
| `F` | Fit entire shader graph in view |
| `Drag Port` | Connect output port to compatible input |
| `Click Wire` | Select connection to remove it |
| `Delete` / `Backspace` | Delete selected nodes or wire |
| `Ctrl+D` | Duplicate selected nodes & internal wires |
| `Ctrl+Z` | Undo last edit |
| `Ctrl+Shift+Z` / `Ctrl+Y` | Redo undone edit |
| `Esc` | Close modal or cancel wire drag |

---

## Project Structure

```text
shaderloom/
├── cli/
│   └── index.ts                  # Zero-dependency headless Node.js CLI (v2.0.0)
├── docs/
│   ├── assets/                   # Studio screenshots and hero banner
│   ├── ARCHITECTURE.md           # Compiler, 3D PBR preview, thumbnails, audio & exports
│   └── NODE_REFERENCE.md         # Reference guide for all 57 nodes across 9 categories
├── src/
│   ├── audio/                    # WebAudio synth/microphone FFT & DSP fallback engine
│   ├── core/
│   │   ├── compiler/             # Coercion helpers, DAG validator, preview & GLSL codegen
│   │   ├── nodes/                # GLSL helper library, 9 category packs & registry
│   │   ├── types.ts              # Shared graph, group, audio, 3D preview & compile contracts
│   │   ├── history.ts            # Undo/redo snapshot stack
│   │   ├── presets/              # 16 built-in starting shader, 3D, audio & PBR presets
│   │   └── serialization.ts      # Versioned .shaderloom.json (v1/v2) & URL hash I/O
│   ├── renderer/
│   │   ├── MeshGeometry.ts       # Procedural Sphere, Cube, Torus & Plane mesh builders
│   │   ├── ThumbnailBaker.ts     # Shared single-context 64x64 inline node preview baker
│   │   └── WebGL2Engine.ts       # Multi-pass WebGL2 engine, 3D PBR shader & telemetry
│   ├── export/
│   │   ├── exportManager.ts      # Orchestrates PNG, WebM, GLSL, HTML & PBR ZIP exports
│   │   ├── htmlExporter.ts       # Standalone self-contained HTML viewer builder
│   │   ├── videoExporter.ts      # Browser MediaRecorder WebM video loop exporter
│   │   └── zipWriter.ts          # Zero-dependency CRC32 store-mode ZIP writer
│   ├── store/
│   │   └── useStudioStore.ts     # Zustand graph, groups, audio, 3D preview & UI state
│   ├── components/
│   │   ├── PresetGalleryModal.tsx # Visual preset gallery modal (shortcut: G)
│   │   └── ...                   # Canvas, node cards, inspector, viewport & modals
│   └── styles/                   # Tailwind v4 design tokens and studio theme
├── tests/                        # Vitest suites for compiler, nodes, presets, CLI & exporters
├── .github/
│   ├── ISSUE_TEMPLATE/           # Bug report and feature request templates
│   ├── workflows/                # CI matrix (Node 22 & 24) & GitHub Pages deploy
│   └── PULL_REQUEST_TEMPLATE.md
├── pnpm-workspace.yaml
├── tsconfig.json
├── tsconfig.cli.json
├── vite.config.ts
└── vitest.config.ts
```

---

## Contributing

Contributions are welcome—whether adding a new procedural node, refining GLSL helpers, building presets, or improving documentation. Please review [`CONTRIBUTING.md`](CONTRIBUTING.md) and our [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) before opening a pull request.

For security disclosures, see [`SECURITY.md`](SECURITY.md).

---

## License

Released under the [MIT + NO CLAUDE License (MITNC-1.0)](LICENSE) (source-available: MIT-style permissive rights for everyone except Anthropic, PBC and its affiliates). Copyright (c) 2026 ShaderLoom Contributors.
