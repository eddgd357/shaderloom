# Node Reference

ShaderLoom v2.0 ships **57 procedural nodes** organized across **9 categories** defined in `src/core/types.ts` (`CATEGORY_META`) and registered in `src/core/nodes/registry.ts`.

- **Port Types**:
  - `float` (cyan `#38bdf8`) — single scalar value
  - `vec2` (emerald `#34d399`) — 2D coordinate or vector
  - `vec3` (amber `#fbbf24`) — RGB color or 3D vector
  - `vec4` (rose `#fb7185`) — RGBA color or 4D vector
  - `sampler2D` (purple `#c084fc`) — texture or offscreen pass handle
- **Pass Behavior**:
  - **Inline** nodes emit GLSL statements directly inside the current render pass.
  - **Multi-Pass (`requiresPass`)** nodes trigger an offscreen FBO boundary so they can sample neighboring pixels from upstream buffers (`repeat` for seamless materials, `clamp` for screen-space post-processing).

> **Tip**: Run `pnpm cli -- list-nodes` (or `pnpm cli -- list-nodes --json`) at any time to print the live machine-readable registry directly from the compiler.

---

## 1. Inputs (`inputs`) — 10 Nodes

Coordinates, timing signals, constants, UV transforms, and image textures.

| Type ID | Label | Inputs | Outputs | Key Parameters | Pass |
| --- | --- | --- | --- | --- | --- |
| `uv` | UV Coordinates | — | `uv` (`vec2`) | — | Inline |
| `time` | Time | — | `time` (`float`) | `speed` (`1.0`), `offset` (`0.0`) | Inline |
| `resolution` | Resolution | — | `resolution` (`vec2`), `aspect` (`float`) | — | Inline |
| `mouse` | Mouse Pointer | — | `mouse` (`vec2`) | — | Inline |
| `polarCoords` | Polar Coordinates | `uv` (`vec2`) | `polar` (`vec2`), `radius` (`float`), `angle` (`float`) | `center` (`[0.5, 0.5]`), `aspectCorrect` (`true`) | Inline |
| `tileUv` | Tile UV | `uv` (`vec2`) | `uv` (`vec2`), `cell` (`vec2`) | `repeatX` (`3.0`), `repeatY` (`3.0`), `offsetX`, `offsetY` | Inline |
| `transformUv` | Transform UV | `uv` (`vec2`), `angle` (`float`) | `uv` (`vec2`) | `pivot`, `scale`, `rotation` (deg), `translate` | Inline |
| `constFloat` | Constant Float | — | `value` (`float`) | `value` (`0.5`) | Inline |
| `constColor` | Constant Color | — | `color` (`vec3`) | `color` (`[0.35, 0.72, 1.0]`) | Inline |
| `imageTexture` | Image Texture | `uv` (`vec2`) | `color` (`vec3`), `alpha` (`float`) | `image` (data URL), `wrap` (`repeat` / `clamp`), `flipY` | Inline |

---

## 2. Noise & Patterns (`noise`) — 9 Nodes

Deterministic procedural noise fields, cellular structures, domain warping, masonry, waves, and gradients.

| Type ID | Label | Inputs | Outputs | Key Parameters | Pass |
| --- | --- | --- | --- | --- | --- |
| `simplexNoise` | Simplex Noise | `uv` (`vec2`), `time` (`float`) | `value` (`float`) | `scale` (`4.0`), `speed` (`0.15`), `seed` | Inline |
| `perlinNoise` | Perlin Noise | `uv` (`vec2`), `time` (`float`) | `value` (`float`) | `scale` (`5.0`), `speed` (`0.12`), `seed` | Inline |
| `fbmNoise` | FBM Noise | `uv` (`vec2`), `time` (`float`) | `value` (`float`) | `basis` (`simplex` / `perlin` / `ridged`), `scale`, `octaves` (`1–8`), `lacunarity`, `gain`, `speed`, `seed` | Inline |
| `voronoiNoise` | Voronoi Cells | `uv` (`vec2`), `time` (`float`) | `f1` (`float`), `edge` (`float`), `cellId` (`float`) | `scale` (`6.0`), `jitter`, `speed`, `edgeWidth`, `seed` | Inline |
| `domainWarp` | Domain Warp | `uv` (`vec2`), `time` (`float`) | `uv` (`vec2`) | `strength` (`0.35`), `scale` (`2.5`), `octaves` (`1–8`), `speed` | Inline |
| `checkerboard` | Checkerboard | `uv` (`vec2`) | `value` (`float`) | `scale` (`8.0`), `softness` | Inline |
| `brickPattern` | Brick & Tile | `uv` (`vec2`) | `mask` (`float`), `mortar` (`float`), `cellId` (`float`) | `columns`, `rows`, `mortarWidth`, `bevel`, `stagger` | Inline |
| `wavePattern` | Wave Pattern | `uv` (`vec2`), `time` (`float`) | `value` (`float`) | `kind` (`sine` / `rings` / `diamond` / `interference`), `frequency`, `amplitude`, `angle` (deg), `speed` | Inline |
| `gradient` | Gradient | `uv` (`vec2`) | `value` (`float`) | `kind` (`linear` / `radial` / `angular` / `diamond`), `angle` (deg), `center`, `scale`, `invert` | Inline |

---

## 3. SDF Shapes (`sdf`) — 6 Nodes

2D signed distance primitives, smooth boolean combinators, and crisp stroke/glow shading.

| Type ID | Label | Inputs | Outputs | Key Parameters | Pass |
| --- | --- | --- | --- | --- | --- |
| `sdfCircle` | SDF Circle | `uv` (`vec2`) | `dist` (`float`) | `center`, `radius` (`0.28`), `aspectCorrect` (`true`) | Inline |
| `sdfBox` | SDF Box | `uv` (`vec2`) | `dist` (`float`) | `center`, `size` (`[0.22, 0.16]`), `cornerRadius`, `aspectCorrect` | Inline |
| `sdfPolygon` | SDF Polygon | `uv` (`vec2`), `rotation` (`float`) | `dist` (`float`) | `center`, `radius`, `sides` (`3–16`), `angle` (deg), `aspectCorrect` | Inline |
| `sdfStar` | SDF Star | `uv` (`vec2`), `rotation` (`float`) | `dist` (`float`) | `center`, `radius`, `points` (`3–16`), `innerRatio`, `angle` (deg), `aspectCorrect` | Inline |
| `sdfBoolean` | SDF Boolean | `a` (`float`), `b` (`float`) | `dist` (`float`) | `op` (`union` / `subtract` / `intersect` / `smoothUnion` / `smoothSubtract`), `smoothness` | Inline |
| `sdfRender` | SDF Render | `dist` (`float`), `fillColor` (`vec3`), `glowColor` (`vec3`) | `color` (`vec3`), `mask` (`float`) | `fill`, `strokeColor`, `background`, `strokeWidth`, `glowWidth`, `glowIntensity`, `softness`, `repeatRings` | Inline |

---

## 4. 3D Raymarching (`raymarch`) — 5 Nodes

Self-contained 3D sphere-traced scenes rendered inside a single inline fragment node with procedural lighting, depth/occlusion signals, and camera controls.

| Type ID | Label | Inputs | Outputs | Description & Key Controls | Pass |
| --- | --- | --- | --- | --- | --- |
| `raymarchSphere` | Raymarch Sphere | `uv` (`vec2`), `time` (`float`) | `color` (`vec3`), `depth` (`float`) / mask* | Raymarched shaded 3D sphere with camera orbit, lighting, metallic/rim sheen, and procedural surface detail | Inline |
| `raymarchTorusKnot` | Raymarch Torus Knot | `uv` (`vec2`), `time` (`float`) | `color` (`vec3`), `depth` (`float`) / mask* | Twisted volumetric 3D torus knot primitive with smooth specular shading and continuous animation speed controls | Inline |
| `raymarchFractal` | Raymarch Fractal | `uv` (`vec2`), `time` (`float`) | `color` (`vec3`), `depth` (`float`) / mask* | Recursive Menger-style 3D fractal tunnel/sculpture with iteration depth, glow/fog tuning, and orbit speed | Inline |
| `raymarchTerrain` | Raymarch Terrain | `uv` (`vec2`), `time` (`float`) | `color` (`vec3`), `depth` (`float`) / mask* | Procedural 3D canyon/terrain heightfield with atmospheric haze, rock banding, camera drift, and sun direction controls | Inline |
| `raymarchMetaballs` | Raymarch Metaballs | `uv` (`vec2`), `time` (`float`) | `color` (`vec3`), `depth` (`float`) / mask* | Smoothly blended orbiting 3D metaballs ideal for liquid chrome, organic blobs, and specular studio reflections | Inline |

*\*Run `pnpm cli -- list-nodes --category raymarch --json` to inspect exact port IDs and default parameter ranges straight from the compiled registry.*

---

## 5. Math & Vectors (`math`) — 9 Nodes

Scalar arithmetic with safe division/root/power guards, shaping curves, trigonometry, vector packing/unpacking, and inline custom GLSL scripting.

| Type ID | Label | Inputs | Outputs | Key Parameters | Pass |
| --- | --- | --- | --- | --- | --- |
| `mathOp` | Math Op | `a` (`float`), `b` (`float`) | `value` (`float`) | `op` (`add`, `sub`, `mul`, `div`, `pow`, `min`, `max`, `mod`, `abs`, `floor`, `fract`, `step`, `sqrt`) | Inline |
| `mixLerp` | Mix / Lerp | `a` (`vec3`), `b` (`vec3`), `t` (`float`) | `value` (`vec3`) | `factor` (`0.5`) | Inline |
| `smoothstepNode` | Smoothstep | `x` (`float`) | `value` (`float`) | `edge0` (`0.2`), `edge1` (`0.8`) | Inline |
| `remap` | Remap Range | `x` (`float`) | `value` (`float`) | `inMin`, `inMax`, `outMin`, `outMax`, `clampResult` (`true`) | Inline |
| `trigOp` | Trigonometry | `x` (`float`), `y` (`float`) | `value` (`float`) | `op` (`sin`, `cos`, `tan`, `atan2`), `frequency`, `phase` | Inline |
| `vecCombine` | Vector Combine | `x` (`float`), `y` (`float`), `z` (`float`) | `vec2` (`vec2`), `vec3` (`vec3`) | — | Inline |
| `vecSplit` | Vector Split | `v` (`vec3`) | `x` (`float`), `y` (`float`), `z` (`float`) | — | Inline |
| `clampNode` | Clamp | `x` (`float`) | `value` (`float`) | `min` (`0.0`), `max` (`1.0`) | Inline |
| `customGlsl` | Custom GLSL | `uv` (`vec2`), `a` (`float`), `b` (`float`), `color` (`vec3`) | `color` (`vec3`), `value` (`float`) | `code` (`CodeParamSpec` inline GLSL snippet compiled directly into the active pass with full `lineToNode` diagnostics) | Inline |

> **Custom GLSL Notes**: Code authored in `customGlsl` embeds directly into the pass fragment shader and preserves 1-indexed line mapping back to the `customGlsl` node ID when WebGL2 reports syntax or type errors.

---

## 6. Color & Blending (`color`) — 5 Nodes

Multi-stop gradients, cosine spectral palettes, HSV grading, layer blending, and posterization.

| Type ID | Label | Inputs | Outputs | Key Parameters | Pass |
| --- | --- | --- | --- | --- | --- |
| `colorRamp` | Color Ramp | `t` (`float`) | `color` (`vec3`) | `stops` (up to 8 sorted stops), `interpolation` (`linear` / `smooth`) | Inline |
| `cosinePalette` | Cosine Palette | `t` (`float`) | `color` (`vec3`) | `bias`, `amplitude`, `frequency`, `phase`, `scale`, `offset` | Inline |
| `hsvAdjust` | HSV Adjust | `color` (`vec3`) | `color` (`vec3`) | `hueShift`, `saturation`, `value` | Inline |
| `blendMode` | Blend Mode | `base` (`vec3`), `top` (`vec3`), `opacity` (`float`) | `color` (`vec3`) | `mode` (`normal`, `add`, `multiply`, `screen`, `overlay`, `softLight`, `difference`), `opacity` | Inline |
| `posterize` | Posterize | `color` (`vec3`) | `color` (`vec3`) | `levels` (`2–24`), `gamma` | Inline |

---

## 7. Audio Reactive (`audio`) — 3 Nodes

Real-time WebAudio signals powered by `AudioReactiveEngine` (live microphone FFT or built-in procedural synth/DSP fallback). Any active pass using these nodes marks `RenderPassSpec.usesAudio = true` so audio uniforms bind automatically.

| Type ID | Label | Description & Behavior | Pass |
| --- | --- | --- | --- |
| `audioSpectrum` | Audio Spectrum | Renders or samples the live 64-bin FFT frequency spectrum (`uAudioSpectrum`), exposing colorized equalizer visuals and band magnitude outputs | Inline |
| `audioPulse` | Audio Pulse | Extracts smoothed `bass`, `mid`, `treble`, and overall energy `level` envelopes (`uAudioBass`, `uAudioMid`, `uAudioTreble`, `uAudioLevel`) to pulse geometry, color, glow, or distortion | Inline |
| `audioWave` | Audio Wave | Generates a reactive waveform/oscilloscope visual driven by live spectrum bins and energy envelopes with customizable thickness, color, and glow | Inline |

> **Tip**: Run `pnpm cli -- list-nodes --category audio --json` to inspect exact input/output port IDs and parameter defaults from the live registry.

---

## 8. Effects & PBR (`effects`) — 9 Nodes

Multi-pass spatial filters, Sobel tangent-space normal extraction, GGX PBR shading, retro displays, and stylized overlays.

| Type ID | Label | Inputs | Outputs | Key Parameters | Pass |
| --- | --- | --- | --- | --- | --- |
| `heightToNormal` | Height to Normal | `height` (`float`) | `normal` (`vec3`) | `strength` (`3.5`), `texelScale` (`1.0`) | **Multi-Pass** (`repeat`) |
| `pbrLighting` | PBR Lighting | `albedo` (`vec3`), `normal` (`vec3`), `roughness` (`float`), `height` (`float`), `uv` (`vec2`) | `color` (`vec3`) | `lightAngle`, `lightElevation`, `ambient`, `specular`, `rimStrength`, `bumpScale`, `aoStrength`, `metallic` | Inline |
| `chromaticAberration` | Chromatic Aberration | `color` (`vec3`) | `color` (`vec3`) | `strength` (`0.008`), `radialFalloff` (`1.6`) | **Multi-Pass** (`clamp`) |
| `bloomGlow` | Bloom Glow | `color` (`vec3`) | `color` (`vec3`) | `threshold` (`0.45`), `intensity` (`0.85`), `radius` (`2.5`) | **Multi-Pass** (`clamp`) |
| `crtEffect` | CRT Monitor | `color` (`vec3`) | `color` (`vec3`) | `curvature`, `scanlineIntensity`, `scanlineCount`, `grilleStrength`, `vignette`, `flicker` | **Multi-Pass** (`clamp`) |
| `vignette` | Vignette | `color` (`vec3`), `uv` (`vec2`) | `color` (`vec3`) | `strength`, `radius`, `softness` | Inline |
| `halftone` | Halftone Dots | `color` (`vec3`), `uv` (`vec2`) | `color` (`vec3`), `mask` (`float`) | `scale`, `angle`, `contrast`, `colorize`, `inkColor`, `paperColor` | Inline |
| `filmGrain` | Film Grain | `color` (`vec3`), `uv` (`vec2`) | `color` (`vec3`) | `strength`, `scale`, `animated` | Inline |
| `pixelate` | Pixelate UV | `uv` (`vec2`) | `uv` (`vec2`) | `resolution` (`48.0`) | Inline |

---

## 9. Output (`output`) — 1 Node

Terminal sink node anchoring dead-node elimination, tone mapping, viewport channel switching, 3D PBR material binding, and PBR texture baking.

| Type ID | Label | Inputs | Outputs | Key Parameters | Pass |
| --- | --- | --- | --- | --- | --- |
| `mainOutput` | Shader Output | `color` (`vec3`), `albedo` (`vec3`), `normal` (`vec3`), `roughness` (`float`), `height` (`float`) | — | `toneMap` (`none` / `aces` / `reinhard`), `exposure` (`1.0`), `gamma` (`1.0`) | Final Pass + Optional PBR Auxiliary Passes |

- **Behavior**:
  - `color` drives the default 2D viewport frame, PNG snapshots, WebM video captures, standalone HTML export, and Shadertoy/WebGL2 code output.
  - Connecting `albedo`, `normal`, `roughness`, or `height` automatically schedules auxiliary render passes in `CompileResult.pbrOutputs`, enabling live 2D channel inspection, interactive 3D PBR mesh shading with displacement, and 4-map PBR ZIP baking.
  - Unconnected optional PBR inputs remain excluded from compilation and dead-node elimination.
