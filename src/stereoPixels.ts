/**
 * Pure pixel-processing logic for 2D stereo rendering.
 * No DOM, no canvas — takes typed arrays, returns a typed array.
 * This keeps the logic testable without any browser environment.
 */
import type { AnaglyphMode, Layout } from "./anaglyphModes.ts";

// ─── Auto-Tune ────────────────────────────────────────────────────────────────

/**
 * "subject" — take the median depth in the centre 40% region (best for real
 *             depth maps where the subject is roughly centred).
 * "range"   — place convergence 1/3 into the active depth range (best for
 *             procedural / video depth, which has no semantic subject).
 */
export type AutoTuneStrategy = "subject" | "range";

export interface AutoTuneResult {
  /** Normalised active depth minimum [0..1], rounded to 3 dp. */
  dMin: number;
  /** Normalised active depth maximum [0..1], rounded to 3 dp. */
  dMax: number;
  /** Suggested convergence [0..1], rounded to 2 dp. */
  convergence: number;
  /** Suggested offset2d (integer px, clamped to [1..offsetSliderMax]). */
  offset: number;
}

/**
 * Total on-screen separation caps per layout, expressed as a FRACTION of the
 * image width.  "Total" = distance between the left-eye and right-eye
 * projections of the same world point, which equals 2 × per-eye shift.
 *
 * Using a fraction (rather than an absolute pixel count) keeps the perceived
 * stereo strength constant across resolutions — an absolute cap of e.g. 30px is
 * far too strong on a 600px image yet too weak on a 3000px one.  The values are
 * calibrated so a 1000px-wide image reproduces the previous absolute caps
 * (30 / 12 / 24 / 24 px).
 */
const TOTAL_SEP_FRACTION: Record<Layout, number> = {
  anaglyph: 0.030, // glasses viewers      (≈30px @1000px wide)
  crosseye: 0.012, // cross-eye free-viewing (≈12px @1000px wide)
  parallel: 0.024, // parallel / VR SBS    (≈24px @1000px wide)
  ou: 0.024,       // over-under VR        (≈24px @1000px wide)
};

/**
 * Analyses a depth buffer and suggests optimal convergence + parallax offset.
 *
 * Reads only the red channel (stride 4) — all depth buffers in this app store
 * identical values in R, G, B.
 *
 * @param depth           RGBA depth buffer.
 * @param w               Buffer width (pixels).
 * @param h               Buffer height (pixels).
 * @param layout          Current stereo layout (selects comfort threshold).
 * @param strategy        Convergence heuristic ("subject" or "range").
 * @param offsetSliderMax Upper bound of the offset slider (60 for 2D, 40 for video).
 */
export function analyzeDepth(
  depth: Uint8ClampedArray,
  w: number,
  h: number,
  layout: Layout,
  strategy: AutoTuneStrategy,
  offsetSliderMax: number,
): AutoTuneResult {
  // ── 1. Active depth range ────────────────────────────────────────────────
  let rawMin = 255;
  let rawMax = 0;
  for (let i = 0; i < depth.length; i += 4) {
    const v = depth[i]!;
    if (v < rawMin) rawMin = v;
    if (v > rawMax) rawMax = v;
  }
  // Uniform map → nothing to tune; return safe defaults.
  if (rawMax === rawMin) {
    return { dMin: 0, dMax: 1, convergence: 0.5, offset: 1 };
  }
  const dMin = rawMin / 255;
  const dMax = rawMax / 255;

  // ── 2. Convergence ──────────────────────────────────────────────────────
  let conv: number;
  if (strategy === "subject") {
    // Median of depth samples in the centre 40 % of the frame.
    const x0 = Math.round(w * 0.3);
    const x1 = Math.round(w * 0.7);
    const y0 = Math.round(h * 0.3);
    const y1 = Math.round(h * 0.7);
    const samples: number[] = [];
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        samples.push(depth[(y * w + x) * 4]!);
      }
    }
    samples.sort((a, b) => a - b);
    const mid = Math.floor(samples.length / 2);
    const median =
      samples.length % 2 === 0
        ? ((samples[mid - 1]! + samples[mid]!) / 2)
        : samples[mid]!;
    conv = median / 255;
  } else {
    // 1/3 into the active range — biases toward nearer depth.
    conv = dMin + (dMax - dMin) / 3;
  }
  // Clamp inside [dMin, dMax] as a first guard.
  conv = Math.min(dMax, Math.max(dMin, conv));
  // Keep convergence within the inner 70% of the active depth range — at least
  // 15% of the range away from each extreme.  This prevents "almost everything
  // behind the screen" or "almost everything in front" when the subject depth
  // sits right at a boundary (e.g. a bright face filling the centre → conv≈0.99).
  const margin = Math.max((dMax - dMin) * 0.15, 0.03);
  conv = Math.min(dMax - margin, Math.max(dMin + margin, conv));
  // Hard absolute cap: values above 0.80 or below 0.10 are perceptually
  // uncomfortable regardless of depth distribution.
  conv = Math.min(0.80, Math.max(0.10, conv));

  // ── 3. Parallax offset from total-separation threshold ──────────────────
  // The comfort cap is a fraction of image width, so the absolute pixel
  // threshold scales with resolution.
  // max total separation = 2 × (extremeDepth − conv) × offset ≤ totalThresh
  // ∴ offset = (totalThresh / 2) / max(conv − dMin, dMax − conv)
  const totalThresh = TOTAL_SEP_FRACTION[layout] * w;
  const halfThresh = totalThresh / 2;
  const range = Math.max(conv - dMin, dMax - conv);
  const rawOffset = range > 0 ? halfThresh / range : 1;
  const offset = Math.max(1, Math.min(offsetSliderMax, Math.round(rawOffset)));

  return {
    dMin: Math.round(dMin * 1000) / 1000,
    dMax: Math.round(dMax * 1000) / 1000,
    convergence: Math.round(conv * 100) / 100,
    offset,
  };
}

export interface StereoInput {
  /** RGBA pixels of the source (colour) image. */
  src: Uint8ClampedArray;
  /** RGBA pixels of the depth map (same dimensions as src). */
  depth: Uint8ClampedArray;
  srcW: number;
  srcH: number;
  mode: AnaglyphMode;
  /** Maximum pixel-shift magnitude. */
  offset2d: number;
  /** Convergence point [0..1] — depth value that produces zero shift. */
  convergence2d: number;
  /** When true, render the depth map instead of the shifted source. */
  previewDepth?: boolean;
}

export interface StereoResult {
  data: Uint8ClampedArray;
  outW: number;
  outH: number;
}

export function computeStereo(opts: StereoInput): StereoResult {
  const { src, depth, srcW: w, srcH: h, mode, offset2d: maxOff, convergence2d: conv, previewDepth = false } = opts;
  const layout: Layout = mode.layout;
  const splitV = layout === "crosseye" || layout === "parallel";
  const splitH = layout === "ou";
  const outW = splitV ? w * 2 : w;
  const outH = splitH ? h * 2 : h;
  const out = new Uint8ClampedArray(outW * outH * 4);

  // Sample the shifted pixel for one eye at source coordinate (x, y).
  // eyeSign: -1 = shift left (left eye), +1 = shift right (right eye).
  const sampleEye = (x: number, y: number, eyeSign: number, i: number): void => {
    const depthI = (y * w + x) * 4;
    const d = depth[depthI]! / 255;
    const dx = Math.round((d - conv) * maxOff);
    const srcX = Math.min(w - 1, Math.max(0, x + eyeSign * dx));
    const srcI = (y * w + srcX) * 4;
    if (previewDepth) {
      out[i] = depth[srcI]!;
      out[i + 1] = depth[srcI + 1]!;
      out[i + 2] = depth[srcI + 2]!;
    } else {
      out[i] = src[srcI]!;
      out[i + 1] = src[srcI + 1]!;
      out[i + 2] = src[srcI + 2]!;
    }
    out[i + 3] = 255;
  };

  if (layout === "anaglyph") {
    if (previewDepth) {
      for (let i = 0; i < depth.length; i += 4) {
        out[i] = depth[i]!;
        out[i + 1] = depth[i + 1]!;
        out[i + 2] = depth[i + 2]!;
        out[i + 3] = 255;
      }
    } else {
      const lM = mode.lMat!;
      const rM = mode.rMat!;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const d = depth[i]! / 255;
          const dx = Math.round((d - conv) * maxOff);
          const lx = Math.min(w - 1, Math.max(0, x - dx));
          const rx = Math.min(w - 1, Math.max(0, x + dx));
          const li = (y * w + lx) * 4;
          const ri = (y * w + rx) * 4;
          const lR = src[li]!, lG = src[li + 1]!, lB = src[li + 2]!;
          const rR = src[ri]!, rG = src[ri + 1]!, rB = src[ri + 2]!;
          const oR = lM[0] * lR + lM[3] * lG + lM[6] * lB + rM[0] * rR + rM[3] * rG + rM[6] * rB;
          const oG = lM[1] * lR + lM[4] * lG + lM[7] * lB + rM[1] * rR + rM[4] * rG + rM[7] * rB;
          const oB = lM[2] * lR + lM[5] * lG + lM[8] * lB + rM[2] * rR + rM[5] * rG + rM[8] * rB;
          out[i] = Math.max(0, Math.min(255, oR));
          out[i + 1] = Math.max(0, Math.min(255, oG));
          out[i + 2] = Math.max(0, Math.min(255, oB));
          out[i + 3] = 255;
        }
      }
    }
  } else if (splitV) {
    // Cross-eye: left half = right eye (+1), right half = left eye (-1).
    // Parallel:  left half = left eye  (-1), right half = right eye (+1).
    const leftEyeSign = layout === "crosseye" ? +1 : -1;
    const rightEyeSign = -leftEyeSign;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        sampleEye(x, y, leftEyeSign, (y * outW + x) * 4);
        sampleEye(x, y, rightEyeSign, (y * outW + (w + x)) * 4);
      }
    }
  } else {
    // Over/under: top half = left eye (-1), bottom half = right eye (+1).
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        sampleEye(x, y, -1, (y * outW + x) * 4);
        sampleEye(x, y, +1, ((h + y) * outW + x) * 4);
      }
    }
  }

  return { data: out, outW, outH };
}
