# Contributing to ShaderLoom

Thank you for helping improve ShaderLoom! Whether you are adding a procedural node, creating a preset, tuning the GLSL compiler, or improving docs, this guide walks through our workflow and conventions.

## Development Setup

**Prerequisites**: Node.js 22+ and pnpm 10+ (11 recommended).

```bash
git clone https://github.com/eddgd357/shaderloom.git
cd shaderloom
pnpm install
pnpm dev
```

Before opening a pull request, run the full local verification suite:

```bash
pnpm typecheck   # Strict TypeScript check across studio, CLI, and tests
pnpm test        # Vitest unit test suite
pnpm build       # Production Vite bundle -> dist/
pnpm build:cli   # CommonJS CLI bundle -> dist-cli/
```

All four commands must pass in CI on Node.js 22 and 24.

---

## Adding a New Procedural Node

ShaderLoom keeps node metadata and GLSL codegen in `src/core/nodes/` so new nodes immediately work in the studio canvas, inspector, presets, tests, and headless CLI.

1. **Reuse or extend GLSL helpers**: If your node introduces reusable math, noise, or SDF functions, add them under a unique key in `src/core/nodes/glslLib.ts`. Avoid duplicating large helper bodies inside individual node emitters.
2. **Define the `NodeDefinition`**:
   - Pick the right `category` (`inputs`, `noise`, `sdf`, `math`, `color`, `effects`, `output`).
   - Declare clear `inputs`, `outputs`, and `params` with sensible defaults, `min`/`max`/`step`, and concise descriptions.
   - For **inline nodes**, implement `emitCode(ctx)` returning `{ code, outputs }`.
   - For **neighborhood-sampling nodes** (blur, Sobel normals, bloom, post-FX), set `requiresPass: true` and implement `emitPassShader(ctx)` returning `{ fragmentBody, wrapMode, helperKeys }`.
   - Always use `ctx.uniformName(paramId)` for parameter uniforms, `ctx.varName(outputId)` for intermediate variable names, and `ctx.getPassSampler(inputId)` for upstream FBO textures to prevent symbol collisions.
3. **Register the node**: Add it to `NODE_REGISTRY` in `src/core/nodes/registry.ts`.
4. **Verify compatibility across targets**:
   - Compile a test graph containing your node with both `--target webgl2` and `--target shadertoy`.
   - Add unit tests in `tests/` checking emitted GLSL, uniform registration, and dead-node elimination.
5. **Update documentation**: Add a row for your node in [`docs/NODE_REFERENCE.md`](docs/NODE_REFERENCE.md).

---

## Creating a New Built-In Preset

1. Build and visually verify your graph inside ShaderLoom Studio (`pnpm dev`).
2. Export the `.shaderloom.json` file from the studio.
3. Add the cleaned graph definition as a new module under `src/core/presets/` and register it in `src/core/presets/index.ts` with a unique kebab-case `id`, `name`, `category`, and concise `description`.
4. Keep node coordinates laid out cleanly left-to-right so graphs read effortlessly when loaded at fit-to-view.
5. Validate your preset headlessly:

   ```bash
   pnpm cli -- presets --export <your-preset-id> --out /tmp/preset.shaderloom.json
   pnpm cli -- validate /tmp/preset.shaderloom.json
   pnpm cli -- compile /tmp/preset.shaderloom.json --target shadertoy
   ```

   *(On Windows PowerShell, use `$env:TEMP\preset.shaderloom.json` instead of `/tmp/...`.)*

6. Update the preset list in `README.md` if adding or renaming a built-in preset.

---

## Coding Standards

- **Strict TypeScript**: Keep `strict`, `noUnusedLocals`, and `noUnusedParameters` green without `any` escapes.
- **Core Isolation**: Never import React, DOM APIs, or browser globals inside `src/core/` or `cli/`.
- **Relative Imports in CLI**: Use relative paths (`../src/core/...`) inside `cli/` because `tsconfig.cli.json` compiles straight to CommonJS with `tsc` (no bundler alias resolution).
- **Zero Hardcoded Local Paths or Secrets**: Never commit personal paths, usernames, API tokens, or temporary artifacts.
- **Language**: All code, comments, UI copy, CLI output, and documentation are written in clear English.

---

## Pull Request Process

1. Create a focused branch from `main` (e.g., `feat/voronoi-f2-output` or `fix/cycle-detection-edge-id`).
2. Keep changes minimal and scoped to a single feature or fix.
3. Add or update unit tests covering your change.
4. Run `pnpm typecheck`, `pnpm test`, `pnpm build`, and `pnpm build:cli`.
5. Fill out `.github/PULL_REQUEST_TEMPLATE.md`, including screenshots for visual/UI/shader changes.

By participating in this project, you agree to abide by our [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md).
