# Anaglyph 3D Studio

A browser-based stereoscopic rendering studio built with **Vite**, **TypeScript (strict)**, **Tailwind CSS v4**, and **Three.js**. It supports real-time 3D anaglyph rendering, a 2D depth-map anaglyph converter, multiple stereo layouts, and shareable URLs — all with no backend.

---

## Features

### 3D Renderer
- **Four stereo layouts** — Anaglyph (red/cyan, amber/blue, red/green, red/blue), Cross-Eye SBS, Parallel SBS (VR/Cardboard), Over/Under (VR headset)
- **Dubois algorithm** — perceptually optimised colour matrices that dramatically reduce retinal rivalry and ghosting compared to true-color or half-color methods
- **Adjustable eye separation** and **field of view** via live sliders
- **Render-scale slider** — undersample (0.5×) for speed or oversample (2.0×) for sharper output; resizes render targets without reloading
- **Auto-rotate**, **depth grid**, and **particle system** toggles
- **Reset Camera** — restores orbit position and FOV to defaults
- **WebGL context-loss recovery** — re-renders automatically after GPU reset

### 2D Depth-Map Anaglyph Converter
- Upload any image and an optional greyscale depth map; a procedural luminance+radial depth map is generated automatically when none is provided
- Pixel-shift stereo rendered in `<canvas>` using the Dubois or half-color matrix (same algorithms as the 3D view), or the splitscreen layouts (Cross-Eye, Parallel SBS, Over/Under)
- **Parallax Strength** and **Convergence** sliders update the canvas on every animation frame via `requestAnimationFrame` throttling — no stutter
- **Preview Depth** toggle swaps the canvas to show the depth map directly
- Download as **PNG** (lossless), **JPEG** (smaller, quality 0.92), or **WebP** (quality 0.92) via `canvas.toBlob`

### Persistence & Sharing
- All 3D and 2D settings are saved to `localStorage` automatically (debounced 300 ms) under the key `anaglyph3d:v1`
- Settings are also encoded into the **URL hash** (`#m=rc-dubois&s=0.32&f=65&…`) so state survives page refresh and can be shared
- On load the hash takes precedence over `localStorage`; both fall back to hard-coded defaults
- **Copy Share Link** button copies the full URL to the clipboard (falls back to `window.prompt` if the Clipboard API is blocked)
- **Reset All** button clears `localStorage`, removes the hash, and returns every control to its default value

### Debug / Performance Overlay
- Append `?debug` to the URL to display a small HUD in the top-right corner showing **rolling average FPS**, **frame time (ms)**, and the **last `apply2D` cost** in milliseconds
- The overlay is injected dynamically and never exists in the DOM without `?debug`

### Accessibility
- All toggles have `role="switch"` and `aria-checked`; operable with <kbd>Space</kbd> / <kbd>Enter</kbd>
- The 2D modal has `role="dialog"`, `aria-modal`, and a **focus trap** — Tab/Shift+Tab cycle within the modal; <kbd>Esc</kbd> closes it
- All range inputs carry `aria-label`; interactive elements have a visible `focus-visible` outline
- Non-button clickable elements use **pointer events** (`pointerup`) so they work on touch and stylus without needing `mouseup`

---

## Tech Stack

| Layer | Technology |
|---|---|
| Build | [Vite 8](https://vitejs.dev) |
| Language | TypeScript 6 (strict, `noEmit`) |
| Styling | [Tailwind CSS v4](https://tailwindcss.com) via `@tailwindcss/vite` |
| 3D engine | [Three.js 0.184](https://threejs.org) |
| Testing | [Vitest 4](https://vitest.dev) + [happy-dom](https://github.com/nicolo-ribaudo/happy-dom) |

---

## Project Structure

```
src/
├── main.ts           — Entry point: loads persisted state, wires all 3D UI controls
├── scene.ts          — Three.js scene, shader material, SceneAPI (setMode, setFov, …)
├── depth2d.ts        — 2D modal UI: file upload, sliders, download, focus trap
├── stereoPixels.ts   — Pure pixel-processing function (computeStereo) — no DOM
├── anaglyphModes.ts  — Mode registry (Layout, AnaglyphMode, matrices)
├── config.ts         — Default values (defaultCfg, defaultDepth2D) and live cfg object
├── persist.ts        — localStorage + URL-hash encode/decode, notifyChange, clearPersisted
├── perf.ts           — Optional FPS/draw-time overlay (?debug)
├── toast.ts          — Lightweight toast notification
├── utils.ts          — debounce, throttleRaf
└── style.css         — Tailwind base + custom layout helpers, modal, HUD, focus-visible
```

---

## Development

```bash
npm install          # install dependencies
npm run dev          # start Vite dev server at http://localhost:5173
npm run build        # TypeScript type-check + production bundle → dist/
npm run typecheck    # type-check only (no emit)
npm test             # run all unit tests once
npm run test:watch   # re-run on file change
npm run coverage     # generate V8 coverage report
```

---

## Stereo Layouts

| Key | Layout | Canvas size | Viewing method |
|---|---|---|---|
| `rc-dubois`, `rc-half`, `rc-true`, `ab-half`, `rg-true`, `rb-true` | `anaglyph` | W × H | Colour-filter glasses |
| `ce` | `crosseye` | 2W × H | Cross your eyes |
| `parallel` | `parallel` | 2W × H | VR headset / Cardboard |
| `ou` | `ou` | W × 2H | VR headset (over/under) |

The **3D renderer** encodes layout as a GLSL `uMode` uniform (0–3) and uses a single full-screen quad shader to produce the correct split. The **2D converter** uses the pure `computeStereo` function in `stereoPixels.ts` that works on `Uint8ClampedArray` buffers — no GPU.

---

## URL Hash Parameters

| Short key | Full field | Type |
|---|---|---|
| `m` | `mode` (3D) | string |
| `s` | `eyeSep` | number |
| `f` | `fov` | number |
| `ar` | `autoRotate` | boolean (1/0) |
| `g` | `grid` | boolean (1/0) |
| `p` | `particles` | boolean (1/0) |
| `rs` | `renderScale` | number |
| `m2` | `mode2d` | string |
| `o` | `offset2d` | number |
| `c` | `convergence2d` | number |

Example: `http://localhost:5173/#m=ce&s=0.50&f=80&m2=rc-dubois&o=15&c=0.30`

---

## Unit Tests

Tests live alongside source files (`src/*.test.ts`) and run under **Vitest** with a **happy-dom** environment so browser globals (`localStorage`, `window.location`, `history`) are available without manual mocks.

| File | What is tested |
|---|---|
| `stereoPixels.test.ts` | Output dimensions for all 4 layouts; alpha channel is always 255; anaglyph zero-shift pixel math; `previewDepth` renders depth not source; cross-eye vs parallel eye-sign assignment |
| `persist.test.ts` | `loadInitial` from localStorage and hash (with hash override); unknown key rejection; corrupted JSON recovery; `notifyChange` → `getShareUrl` round-trip; boolean 1/0 encoding; `clearPersisted` wipes storage and resets share URL |
| `utils.test.ts` | `debounce`: no immediate call, fires after wait, deduplicates rapid calls, passes latest args, fires again after cooldown; `throttleRaf`: defers to rAF, deduplicates, re-fires after frame resolves |
| `anaglyphModes.test.ts` | Every mode has a valid layout, non-empty `glassesDesc`, and correct `isGlasses` flag; anaglyph modes have 9-element finite `lMat`/`rMat`; non-glasses modes have no matrices; Dubois energy check |
