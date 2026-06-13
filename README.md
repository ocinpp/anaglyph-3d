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
- **Auto-Tune** — runs automatically on every upload (depth map upload uses a subject-in-centre heuristic; procedural maps use a range heuristic) and via a manual button to reset to an optimal baseline after manual adjustments. Analyses the active depth range and picks convergence + parallax strength so the maximum on-screen stereo separation never exceeds a layout-aware comfort threshold expressed as a percentage of image width (3.0% total for glasses, 1.2% for Cross-Eye, 2.4% for VR layouts ≈ 30/12/24 px on a 1000 px-wide image). Using a width-fraction rather than absolute pixels keeps the perceived strength constant across resolutions
- **Parallax Strength** and **Convergence** sliders update the canvas on every animation frame via `requestAnimationFrame` throttling — no stutter
- **Preview Depth** toggle swaps the canvas to show the depth map directly
- Download as **PNG** (lossless), **JPEG** (smaller, quality 0.92), or **WebP** (quality 0.92) via `canvas.toBlob`

### 3D Video Sandbox _(experimental)_

- Upload any browser-supported video (`.mp4`, `.webm`, `.mov`) and get a **live anaglyph preview** — no backend, no upload, all in-browser
- Each frame is drawn to a hidden `<canvas>`, a **procedural luminance + radial depth map** is generated on the fly, and `computeStereo` renders the result to the output canvas at up to 60 fps
- Source video is auto-scaled to a **640 px wide internal resolution** for smooth playback; a live stats readout shows `WIDTH×HEIGHT · ms/frame · ~fps`
- All **7 stereo layouts** are available (Dubois anaglyph, Half-Color, True Color, Amber/Blue, Cross-Eye, Parallel SBS, Over/Under) via the same mode dropdown as the 2D converter
- **Auto-Tune** — fires once on the first decoded frame after a video loads and is also available as a manual button. Uses the range heuristic (no semantic subject in procedural depth); does not re-run per-frame to avoid parallax jitter
- **Parallax Strength** and **Convergence** sliders update the output immediately (re-renders the current paused frame if the video is paused)
- **Preview Depth Map** toggle shows the procedural depth that drives the parallax shift
- The `requestAnimationFrame` loop **stops automatically** when the modal is closed — no background CPU drain
- Quality note: procedural depth works best on stylised or high-contrast content; real-world footage will show luminance-based artefacts — this sandbox lets you judge in seconds whether a full AI-depth upgrade (Scope B) is worthwhile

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
- Both the 2D modal and the Video Sandbox modal have `role="dialog"`, `aria-modal`, and a **focus trap** — Tab/Shift+Tab cycle within the modal; <kbd>Esc</kbd> closes it
- All range inputs carry `aria-label`; interactive elements have a visible `focus-visible` outline
- Non-button clickable elements use **pointer events** (`pointerup`) so they work on touch and stylus without needing `mouseup`

---

## Tech Stack

| Layer        | Technology                                                                                |
| ------------ | ----------------------------------------------------------------------------------------- |
| Build        | [Vite 8](https://vitejs.dev)                                                              |
| Language     | TypeScript 6 (strict, `noEmit`)                                                           |
| Styling      | [Tailwind CSS v4](https://tailwindcss.com) via `@tailwindcss/vite`                        |
| 3D engine    | [Three.js 0.184](https://threejs.org)                                                     |
| Unit testing | [Vitest 4](https://vitest.dev) + [happy-dom](https://github.com/nicolo-ribaudo/happy-dom) |
| E2E testing  | [Playwright 1.60](https://playwright.dev) (Chromium, headless SwiftShader WebGL)          |

---

## Project Structure

```
src/
├── main.ts           — Entry point: loads persisted state, wires all 3D UI controls
├── scene.ts          — Three.js scene, shader material, SceneAPI (setMode, setFov, …)  [lazy chunk]
├── depth2d.ts        — 2D modal UI: file upload, sliders, download, focus trap          [lazy chunk]
├── video2d.ts        — Video Sandbox: rAF loop, procedural depth, live perf readout     [lazy chunk]
├── stereoPixels.ts   — Pure pixel-processing function (computeStereo) — no DOM
├── anaglyphModes.ts  — Mode registry (Layout, AnaglyphMode, matrices)
├── config.ts         — Default values (defaultCfg, defaultDepth2D) and live cfg object
├── persist.ts        — localStorage + URL-hash encode/decode, notifyChange, clearPersisted
├── perf.ts           — Optional FPS/draw-time overlay (?debug)                          [lazy chunk]
├── toast.ts          — Lightweight toast notification                                    [lazy chunk]
├── utils.ts          — debounce, throttleRaf
└── style.css         — Tailwind base + custom layout helpers, modal, HUD, focus-visible

tests/
└── smoke.spec.ts     — Playwright E2E smoke suite (16 tests, Chromium headless)

playwright.config.ts  — Playwright config: Vite dev server auto-start, SwiftShader WebGL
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
npm run e2e          # run Playwright E2E smoke suite (headless Chromium)
npm run e2e:ui       # open Playwright UI mode for interactive debugging
```

---

## Stereo Layouts

| Key                                                                | Layout     | Canvas size | Viewing method          |
| ------------------------------------------------------------------ | ---------- | ----------- | ----------------------- |
| `rc-dubois`, `rc-half`, `rc-true`, `ab-half`, `rg-true`, `rb-true` | `anaglyph` | W × H       | Colour-filter glasses   |
| `ce`                                                               | `crosseye` | 2W × H      | Cross your eyes         |
| `parallel`                                                         | `parallel` | 2W × H      | VR headset / Cardboard  |
| `ou`                                                               | `ou`       | W × 2H      | VR headset (over/under) |

The **3D renderer** encodes layout as a GLSL `uMode` uniform (0–3) and uses a single full-screen quad shader to produce the correct split. The **2D converter** uses the pure `computeStereo` function in `stereoPixels.ts` that works on `Uint8ClampedArray` buffers — no GPU.

---

## URL Hash Parameters

| Short key | Full field      | Type          |
| --------- | --------------- | ------------- |
| `m`       | `mode` (3D)     | string        |
| `s`       | `eyeSep`        | number        |
| `f`       | `fov`           | number        |
| `ar`      | `autoRotate`    | boolean (1/0) |
| `g`       | `grid`          | boolean (1/0) |
| `p`       | `particles`     | boolean (1/0) |
| `rs`      | `renderScale`   | number        |
| `m2`      | `mode2d`        | string        |
| `o`       | `offset2d`      | number        |
| `c`       | `convergence2d` | number        |

Example: `http://localhost:5173/#m=ce&s=0.50&f=80&m2=rc-dubois&o=15&c=0.30`

---

## Testing

### Unit Tests (Vitest)

Tests live alongside source files (`src/*.test.ts`) and run under **Vitest** with a **happy-dom** environment so browser globals (`localStorage`, `window.location`, `history`) are available without manual mocks.

| File                    | What is tested                                                                                                                                                                                                                                                                                            |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `stereoPixels.test.ts`  | Output dimensions for all 4 layouts; alpha channel is always 255; anaglyph zero-shift pixel math; `previewDepth` renders depth not source; cross-eye vs parallel eye-sign assignment; `analyzeDepth`: uniform-map fallback, active range, convergence strategies, per-layout offset caps, slider clamping |
| `persist.test.ts`       | `loadInitial` from localStorage and hash (with hash override); unknown key rejection; corrupted JSON recovery; `notifyChange` → `getShareUrl` round-trip; boolean 1/0 encoding; `clearPersisted` wipes storage and resets share URL                                                                       |
| `utils.test.ts`         | `debounce`: no immediate call, fires after wait, deduplicates rapid calls, passes latest args, fires again after cooldown; `throttleRaf`: defers to rAF, deduplicates, re-fires after frame resolves                                                                                                      |
| `anaglyphModes.test.ts` | Every mode has a valid layout, non-empty `glassesDesc`, and correct `isGlasses` flag; anaglyph modes have 9-element finite `lMat`/`rMat`; non-glasses modes have no matrices; Dubois energy check                                                                                                         |

### E2E Smoke Tests (Playwright)

26 end-to-end tests in `tests/smoke.spec.ts` drive real Chromium (headless, SwiftShader WebGL) against the Vite dev server. `playwright.config.ts` starts the server automatically before the run and retries each test once on failure.

| Test                           | What is verified                                                           |
| ------------------------------ | -------------------------------------------------------------------------- |
| Page title                     | `<title>` is "Anaglyph 3D Studio"                                          |
| 3D canvas visible              | `#c3d` is in the DOM and visible                                           |
| Side panel visible             | `#panel` is visible                                                        |
| Infobar visible                | `#infobar` is visible                                                      |
| 2D modal hidden by default     | `#modal` has no `.show` class and `aria-hidden="true"`                     |
| Panel toggle                   | Clicking `#ptoggle` adds/removes `.collapsed` on `#panel`                  |
| Eye-separation slider          | Setting `#sSep` updates `#vSep` display text                               |
| FOV slider                     | Setting `#sFov` updates `#vFov` display text                               |
| Render-scale slider            | Setting `#sRenderScale` updates `#vRenderScale` display text               |
| Mode selector                  | Switching `#selMode` to `ce` removes "Red" from `#infobarMode`             |
| URL hash persistence           | Eye-sep change → hash contains `s=0.6` after 300 ms debounce               |
| Reset All                      | `#bResetAll` restores `#vSep` to `0.32` and shows `#toast`                 |
| 2D modal opens                 | Clicking `#b2d` lazy-loads `depth2d.ts` and adds `.show` to `#modal`       |
| 2D modal closes (X)            | Clicking `#mclose` removes `.show` and sets `aria-hidden="true"`           |
| 2D modal closes (Esc)          | `Escape` key removes `.show` from `#modal`                                 |
| Debug HUD                      | `?debug` flag mounts `#perf` overlay in the DOM                            |
| Video Sandbox button visible   | `#bVid` is present and visible in the side panel                           |
| Video modal hidden by default  | `#videoModal` has no `.show` class and `aria-hidden="true"`                |
| Video modal opens              | Clicking `#bVid` lazy-loads `video2d.ts` and adds `.show` to `#videoModal` |
| Video modal closes (X)         | Clicking `#vidClose` removes `.show` and sets `aria-hidden="true"`         |
| Video modal closes (Esc)       | `Escape` key removes `.show` from `#videoModal`                            |
| Video parallax slider          | Setting `#sVidOff` updates `#vVidOff` display text                         |
| Video convergence slider       | Setting `#sVidConv` updates `#vVidConv` display text                       |
| Video mode selector options    | `#selVidMode` has 7 options covering all layouts incl. Dubois, Cross-Eye   |
| 2D Auto-Tune button present    | `#bAutoTune` is visible inside `#modal` after opening                      |
| Video Auto-Tune button present | `#bVidAutoTune` is visible inside `#videoModal` after opening              |
