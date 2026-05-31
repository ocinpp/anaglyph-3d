/**
 * Pure pixel-processing logic for 2D stereo rendering.
 * No DOM, no canvas — takes typed arrays, returns a typed array.
 * This keeps the logic testable without any browser environment.
 */
import type { AnaglyphMode, Layout } from "./anaglyphModes.ts";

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
          out[i]     = Math.max(0, Math.min(255, oR));
          out[i + 1] = Math.max(0, Math.min(255, oG));
          out[i + 2] = Math.max(0, Math.min(255, oB));
          out[i + 3] = 255;
        }
      }
    }
  } else if (splitV) {
    // Cross-eye: left half = right eye (+1), right half = left eye (-1).
    // Parallel:  left half = left eye  (-1), right half = right eye (+1).
    const leftEyeSign  = layout === "crosseye" ? +1 : -1;
    const rightEyeSign = -leftEyeSign;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        sampleEye(x, y, leftEyeSign,  (y * outW + x) * 4);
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
