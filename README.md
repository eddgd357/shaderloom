<p align="center">
  <img src="docs/assets/hero-banner.png" alt="ShaderLoom Hero Banner" width="100%" />
</p>

<h1 align="center">ShaderLoom</h1>

<p align="center">
  <strong>Local-first, node-based procedural GPU shader and PBR material studio powered by a multi-pass DAG-to-GLSL ES 3.00 compiler.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/license-MIT-34d399.svg" alt="License: MIT" />
  <img src="https://img.shields.io/badge/WebGL2-GLSL%20ES%203.00-38bdf8.svg" alt="WebGL2 GLSL ES 3.00" />
  <img src="https://img.shields.io/badge/TypeScript-5.7%2B-3178c6.svg" alt="TypeScript 5.7+" />
  <img src="https://img.shields.io/badge/Vite-6-a78bfa.svg" alt="Vite 6" />
  <img src="https://img.shields.io/badge/CLI-Node.js%2022%2B-fbbf24.svg" alt="Headless Node.js CLI" />
</p>

ShaderLoom compiles visual node graphs directly into clean, multi-pass GLSL ES 3.00 and Shadertoy-ready shaders in real time, running entirely in the browser with zero backend or account requirements. Author animated procedural effects and seamless PBR materials visually, inspect the generated GLSL with line-to-node diagnostics, and export standalone HTML viewers, raw shaders, PNG snapshots, or 4-map PBR texture ZIP packs—plus validate and compile graphs headlessly via the zero-dependency Node.js CLI.

---

## Live Studio Previews

### Bioluminescent Voronoi — Live Canvas & Node Graph
![Bioluminescent Voronoi inside ShaderLoom Studio](docs/assets/studio-voronoi.png)
*Compose layered noise, Voronoi cellular fields, domain warping, and cosine palettes on an infinite pan/zoom canvas with instant WebGL2 feedback and color-coded typed ports.*

### Obsidian Basalt PBR Material — Multi-Pass Normals & 4-Channel Output
![Obsidian Basalt PBR material preview with multi-pass normal generation](docs/assets/studio-pbr.png)
*Author seamless procedural materials with dedicated multi-pass Sobel normal extraction and live channel switching across `Final`, `Albedo`, `Normal`, `Roughness`, and `Height`.*

### GLSL ES 3.00 & Shadertoy Code Inspector
![Live GLSL ES 3.00 and Shadertoy code inspector in ShaderLoom](docs/assets/studio-glsl.png)
*Switch seamlessly between WebGL2 GLSL ES 3.00 and Shadertoy targets to inspect, copy, or download clean shader code backed by 1-indexed line-to-node error mapping.*

---

## Key Features

- **Multi-Pass DAG Compiler**: Validates graph structure and detects cycles, performs backward dead-node elimination from active outputs, coerces compatible port types (`float`, `vec2`, `vec3`, `vec4`), injects only referenced GLSL helper routines, and partitions neighborhood-sampling nodes into offscreen framebuffer passes automatically.
- **WebGL2 Live Engine**: Drives real-time multi-pass rendering with ping-pong offscreen FBOs, uniform-only hot updates (no shader recompilation while dragging sliders), `repeat`/`clamp` wrap modes, live telemetry (FPS, frame time, resolution), and graceful context-loss handling.
- **Procedural Node Library**: Ships 48 modular nodes spanning 7 categories—**Inputs**, **Noise & Patterns**, **SDF Shapes**, **Math & Vectors**, **Color & Blending**, **Effects & PBR**, and **Output**.
- **PBR Material Authoring & 4-Map ZIP Export**: Wire `Albedo`, `Normal`, `Roughness`, and `Height` channels directly into the Output node, preview any channel individually in the viewport, and bake a seamless high-resolution 4-map PNG archive using a built-in zero-dependency CRC32 ZIP writer.
- **Standalone HTML, GLSL & Shareable Links**: Export self-contained offline HTML viewers, clean WebGL2 GLSL ES 3.00 fragment shaders, Shadertoy-compatible `mainImage` shaders, PNG snapshots, versioned `.shaderloom.json` project graphs, and copyable URL-hash links straight from the top bar.
- **Headless CLI**: Validate, inspect, list nodes, export built-in presets, and compile `.shaderloom.json` graphs to GLSL ES 3.00 or Shadertoy in CI pipelines or automation scripts using pure Node.js built-ins.

---

## Architecture

ShaderLoom keeps its graph compiler, node definitions, presets, and serialization completely decoupled from React and the DOM so the exact same pipeline powers both the browser studio and the headless CLI.

```mermaid
flowchart LR
    G["ShaderGraph (.shaderloom.json)"] --> V["DAG Validator & Cycle Detection"]
    V --> D["Backward Dead-Node Elimination"]
    D --> P["Multi-Pass FBO Partitioner"]
    P --> C["GLSL ES 3.00 / Shadertoy Codegen"]
    C --> W["WebGL2 Multi-Pass Engine (FBOs)"]
    C --> I["Code Inspector & Line-to-Node Map"]
    C --> CLI["Headless Node CLI (dist-cli)"]
    W --> E["Exporters (PNG / 4-Map PBR ZIP / HTML)"]
```

For a deep dive into compiler passes, type coercion rules, offscreen pixel flipping, and the store-mode ZIP encoder, read [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

---

## Quick Start

**Prerequisites**: [Node.js](https://nodejs.org/) 22+ and [pnpm](https://pnpm.io/) 10+ (11 recommended).

```bash
# 1. Clone the repository
git clone https://github.com/<owner>/shaderloom.git
cd shaderloom

# 2. Install dependencies
pnpm install

# 3. Start the live studio dev server (http://127.0.0.1:5173)
pnpm dev
```

Common workspace scripts:

```bash
pnpm typecheck   # Strict TypeScript check across studio, tests, and CLI
pnpm test        # Run all 80 Vitest unit & integration tests (6 suites)
pnpm build       # Build production studio bundle into dist/
pnpm build:cli   # Compile headless CommonJS CLI into dist-cli/
pnpm preview     # Preview the built studio bundle locally (port 4173)
pnpm cli -- help # Run the headless CLI directly via tsx
```

---

## Headless CLI

The CLI ships with zero external runtime dependencies beyond Node.js built-ins (`node:fs`, `node:path`, `node:process`) and can be run via `pnpm cli -- <command>` during development or `node dist-cli/cli/index.js <command>` after `pnpm build:cli`.

```bash
# Show all commands and flags
pnpm cli -- help

# List available nodes (optionally filtered by category or formatted as JSON)
pnpm cli -- list-nodes
pnpm cli -- list-nodes --category noise --json

# List built-in presets or export a preset graph to disk
pnpm cli -- presets
pnpm cli -- presets --export bioluminescent-voronoi --out voronoi.shaderloom.json

# Validate a graph (exit 0 on success, exit 1 on errors, exit 2 on bad args)
pnpm cli -- validate voronoi.shaderloom.json

# Inspect active vs. total nodes, pass count, uniforms, PBR outputs, and diagnostics
pnpm cli -- inspect voronoi.shaderloom.json --json

# Compile to WebGL2 GLSL ES 3.00 or Shadertoy GLSL
pnpm cli -- compile voronoi.shaderloom.json --target webgl2 --out voronoi.frag
pnpm cli -- compile voronoi.shaderloom.json --target shadertoy --out voronoi.shadertoy.glsl
```

---

## Built-In Presets

ShaderLoom includes 8 ready-to-explore starting graphs showcasing procedural patterns, SDF art, multi-pass effects, and seamless PBR materials:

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

*Run `pnpm cli -- presets` to view exact IDs and export any preset to a `.shaderloom.json` file.*

---

## Node Categories

See [`docs/NODE_REFERENCE.md`](docs/NODE_REFERENCE.md) for the full catalog of ports, parameters, and multi-pass flags.

| Category | Count | Description |
| --- | ---: | --- |
| **Inputs** | 10 | UV coordinates, animation time, resolution, mouse coordinates, constants, and image textures |
| **Noise & Patterns** | 9 | Simplex, Perlin, FBM, Voronoi cellular fields, domain warp, checker, brick, wave, and gradient |
| **SDF Shapes** | 6 | 2D signed distance primitives, smooth boolean ops, and anti-aliased fill/glow renderer |
| **Math & Vectors** | 8 | Arithmetic, trig, remap, clamp, mix, smoothstep, and vector combine/split |
| **Color & Blending** | 5 | Multi-stop color ramps, cosine palettes, HSV adjustment, posterize, and blend modes |
| **Effects & PBR** | 9 | Multi-pass Sobel normals, PBR lighting, bloom, chromatic aberration, CRT, vignette, halftone, grain, pixelate |
| **Output** | 1 | Master frame output plus optional `Albedo`, `Normal`, `Roughness`, and `Height` PBR channels |

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Space` / `Tab` / `Ctrl+K` | Open Quick-Add node palette |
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
│   └── index.ts                  # Zero-dependency headless Node.js CLI
├── docs/
│   ├── assets/                   # Studio screenshots and hero banner
│   ├── ARCHITECTURE.md           # Compiler, WebGL2 engine, baking & ZIP internals
│   └── NODE_REFERENCE.md         # Reference guide for all 7 node categories
├── src/
│   ├── core/
│   │   ├── compiler/             # Coercion helpers, DAG validator & GLSL codegen
│   │   ├── nodes/                # GLSL helper library, node definitions & registry
│   │   ├── types.ts              # Shared graph, node, pass & compile contracts
│   │   ├── history.ts            # Undo/redo snapshot stack
│   │   ├── presets/              # 8 built-in starting shader & PBR material graphs
│   │   └── serialization.ts      # Versioned .shaderloom.json & URL hash I/O
│   ├── renderer/
│   │   └── WebGL2Engine.ts       # Multi-pass WebGL2 engine, FBO pool & telemetry
│   ├── export/
│   │   ├── exportManager.ts      # Orchestrates PNG, GLSL, HTML & PBR ZIP exports
│   │   ├── htmlExporter.ts       # Standalone self-contained HTML viewer builder
│   │   └── zipWriter.ts          # Zero-dependency CRC32 store-mode ZIP writer
│   ├── store/
│   │   └── useStudioStore.ts     # Zustand graph, history, viewport & UI state
│   ├── components/               # Canvas, node cards, inspector, viewport & modals
│   └── styles/                   # Tailwind v4 design tokens and studio theme
├── tests/                        # Vitest suites for compiler, nodes, CLI & exporters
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

## Roadmap

- [ ] Node groups / collapsible subgraphs for large procedural materials
- [ ] Custom raw GLSL snippet node with inline port inference
- [ ] 3D lit PBR preview sphere / cube / plane inside the viewport
- [ ] Additional multi-pass effects (directional motion blur, reaction-diffusion feedback buffers)
- [ ] glTF / USDZ material bundle export alongside the 4-map PNG ZIP pack

---

## Contributing

Contributions are welcome—whether adding a new procedural node, refining GLSL helpers, building presets, or improving documentation. Please review [`CONTRIBUTING.md`](CONTRIBUTING.md) and our [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) before opening a pull request.

For security disclosures, see [`SECURITY.md`](SECURITY.md).

---

## License

Released under the [MIT License](LICENSE). Copyright (c) 2026 ShaderLoom Contributors.
