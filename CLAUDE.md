# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

The `README.md` is the authoritative feature reference and lists every UI control, URL-hash parameter, and test case. Read it first when scope is unclear. This file covers only architecture and conventions that span multiple files.

## Commands

```bash
npm run dev          # Vite dev server at :5173 (Playwright auto-starts this)
npm run build        # tsc --noEmit && vite build → dist/
npm run typecheck    # tsc --noEmit only (CI-fast gate)
npm test             # vitest run (all unit tests, once)
npm run test:watch   # vitest watch mode
npm run coverage     # vitest run --coverage (v8)

# Single unit test file:
npx vitest run src/stereoPixels.test.ts
# Filter by test name (substring match on `it`/`describe`):
npx vitest run -t "analyzeDepth"

npm run e2e          # Playwright smoke suite (Chromium, headless SwiftShader WebGL)
npm run e2e:ui       # Playwright UI mode for interactive debugging
# Single E2E test:
npx playwright test tests/smoke.spec.ts -g "Video parallax slider"
```

`?debug` in the URL mounts a live FPS / frame-time / last-`apply2D`-cost HUD (see `src/perf.ts`). It is injected dynamically and is absent from the DOM otherwise.

## Architecture

### Three pipelines, one mode registry

`src/anaglyphModes.ts` is the shared source of truth. Each `AnaglyphModeKey` carries a `Layout` (`"anaglyph" | "crosseye" | "parallel" | "ou"`) plus, for anaglyph layouts, 9-element column-major matrices. Three independent renderers consume this registry:

- **3D** (`src/scene.ts`) — GLSL. A single full-screen quad shader branches on `uMode` (0/1/2/3 for anaglyph/crosseye/parallel/ou). Two `WebGLRenderTarget`s (`leftRT`, `rightRT`) are rendered per frame by shifting the camera along its local X axis by `±cfg.eyeSep/2`. Matrices are uploaded as `uLMat`/`uRMat` only for anaglyph layouts.
- **2D depth converter** (`src/depth2d.ts`) — CPU. Calls pure `computeStereo()` from `src/stereoPixels.ts` on `Uint8ClampedArray` buffers read via `getImageData`.
- **Video sandbox** (`src/video2d.ts`) — CPU, per frame. Same `computeStereo()`.

**Output canvas size depends on layout** for the CPU paths: `anaglyph → W×H`, `crosseye`/`parallel → 2W×H`, `ou → W×2H`. The 3D canvas stays full-window; the shader does the split internally.

**Matrix convention is column-major in both paths.** The `lMat`/`rMat` arrays in `anaglyphModes.ts` are interpreted identically by `uLMat * L` in GLSL (Three.js `Matrix3.fromArray` is column-major) and by `lM[0]*lR + lM[3]*lG + lM[6]*lB` in `stereoPixels.ts` (which indexes column-major to match). If you change the math in one path, mirror it in the other — divergence produces silent color drift, not a compile error.

**WebGL context-loss recovery** (`scene.ts`): the `webglcontextlost` handler calls `e.preventDefault()` and flips `isContextLost` so the animate loop early-exits; `webglcontextrestored` disposes + resizes the render targets and restarts `animate()`. Removing the `preventDefault` or reordering the loop silently breaks GPU-reset recovery.

### `src/stereoPixels.ts` is deliberately DOM-free

`computeStereo` and `analyzeDepth` take typed arrays in and return typed arrays out — no `document`, no `canvas`. This is what makes the unit tests (which run under `happy-dom`) meaningful. If you add a new pixel transform, keep it here and keep it pure; the DOM-facing modules should only orchestrate file reads, canvas I/O, and UI state.

### State: three-layer precedence

Single mutable `cfg` object in `src/config.ts` is the live 3D state. `src/persist.ts` defines the persistence flow:

1. **Defaults** (`defaultCfg`, `defaultDepth2D`) — hard-coded.
2. **`localStorage`** key `anaglyph3d:v1` — JSON.
3. **URL hash** (`#m=ce&s=0.5&…`) — short-key encoded per the `KEY_MAP` table in `persist.ts`.

`loadInitial()` returns `{...localStorage, ...hash}` — **hash wins on conflict**. `notifyChange(patch)` merges into a module-level `current` and fires two **300 ms debounced** writers (`writeStorage`, `writeHash`). `clearPersisted()` wipes both.

2D/video modal state is *not* in `cfg` — those modules keep local `let`s, seeded from the `initial` object passed in by `main.ts`, and call `notifyChange({ offset2d, convergence2d, mode2d })` themselves.

### Lazy loading is deliberate

`scene.ts`, `depth2d.ts`, `video2d.ts`, `perf.ts`, `toast.ts` are all reached via dynamic `import()`. `main.ts` is the only eagerly-loaded module. The 2D and Video modals initialize on first open (`depth2dApi` / `videoApi` start `null`). When adding heavy features, prefer a new dynamically-imported module over bloating `main.ts`.

### Auto-Tune is shared logic with two strategies

`analyzeDepth(depth, w, h, layout, strategy, offsetSliderMax)` in `src/stereoPixels.ts` is called from both `depth2d.ts` (slider max 60) and `video2d.ts` (slider max 40). Strategy selection:

- `"subject"` — median depth of the centre 40% of the frame. Used by 2D when the user uploads a **real** depth map (`hasCustomDepth === true`), because the subject is usually roughly centred.
- `"range"` — convergence placed 1/3 into the active depth range. Used by procedural depth maps (2D default, video) which have no semantic subject.

The comfort cap is a **fraction of image width** per layout (`TOTAL_SEP_FRACTION`), not an absolute pixel count — this keeps perceived strength constant across resolutions. Don't reintroduce absolute caps.

### Throttle / debounce conventions

- The two modals throttle slider input **differently**. `depth2d.ts` wraps `apply2D` in `throttleRaf` so rapid slider drags coalesce to one render per frame. `video2d.ts` calls `renderFrame()` directly from slider handlers — when the video is paused, browser input-event coalescing is enough; when playing, the always-running rAF loop drives rendering anyway. Naively unifying the two patterns either drops frames (over-throttle) or double-renders (under-throttle).
- Persistence uses `debounce(_, 300)` (don't lower this — it would thrash `history.replaceState`).
- The video rAF loop (`video2d.ts`) **early-exits when the modal is closed** (`if (!modal.classList.contains("show")) return`) so there's no background CPU drain. Don't "simplify" it into an always-running loop.

## Conventions

- **DOM IDs are a load-bearing contract.** `index.html` hardcodes ~40 element IDs (`#c3d`, `#sSep`, `#selMode`, `#modal`, `#mclose`, `#videoModal`, `#vidClose`, `#bVidAutoTune`, …). `main.ts`, `depth2d.ts`, `video2d.ts`, and every Playwright test in `tests/smoke.spec.ts` all reach for these by string. TypeScript can't catch a rename — a stale selector fails silently in tests or at runtime. If you rename a control, grep `index.html`, `src/`, and `tests/` together before committing.
- **TypeScript is strict** with `noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax`, `isolatedModules`. Use `import type` for type-only imports (it's enforced). `tsc --noEmit` runs as part of `npm run build`.
- **Canvas 2D contexts opt into `willReadFrequently: true`** in both `depth2d.ts` and `video2d.ts`. The buffers are read every frame; dropping this flag regresses performance.
- **Interactive non-button elements use `pointerup`** (not `click`/`mouseup`) so they work on touch/stylus. Toggles also bind `keydown` for <kbd>Space</kbd>/<kbd>Enter</kbd>. Both modals implement a manual focus trap (Tab/Shift+Tab cycling, <kbd>Esc</kbd> to close, focus restore on close).
- **Tests live next to source** as `src/*.test.ts`. Vitest's `include` is `src/**/*.test.ts`. Coverage excludes `main.ts`, `scene.ts`, `depth2d.ts` (DOM-heavy entry points that aren't unit-testable without a real browser).
- **Playwright runs headless Chromium with software WebGL** (`--use-gl=swiftshader` etc. in `playwright.config.ts`). Without these flags, Three.js fails to initialise under headless Chromium — don't remove them.
- **Gitignore covers `test-results/` and `dist/`** — never commit Playwright artifacts or build output.
