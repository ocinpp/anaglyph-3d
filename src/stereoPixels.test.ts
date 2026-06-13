import { describe, it, expect } from "vitest";
import { computeStereo, analyzeDepth } from "./stereoPixels.ts";
import { anaglyphModes } from "./anaglyphModes.ts";

// ─── helpers ──────────────────────────────────────────────────────────────────

/** Build a flat RGBA Uint8ClampedArray for a 1×1 image. */
function pixel(r: number, g: number, b: number, a = 255): Uint8ClampedArray {
  return new Uint8ClampedArray([r, g, b, a]);
}

/** Build a solid-colour image of size w×h. */
function solidRGBA(w: number, h: number, r: number, g: number, b: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; buf[i + 3] = 255;
  }
  return buf;
}

/** Return the RGBA tuple at pixel (x, y) in `data` with stride `stride`. */
function px(data: Uint8ClampedArray, stride: number, x: number, y: number): [number, number, number, number] {
  const i = (y * stride + x) * 4;
  return [data[i]!, data[i + 1]!, data[i + 2]!, data[i + 3]!];
}

// ─── output dimensions ────────────────────────────────────────────────────────

describe("computeStereo – output dimensions", () => {
  const src = solidRGBA(4, 4, 200, 100, 50);
  const depth = solidRGBA(4, 4, 128, 128, 128);
  const base = { src, depth, srcW: 4, srcH: 4, offset2d: 0, convergence2d: 0.5 };

  it("anaglyph → same dimensions as source", () => {
    const { outW, outH } = computeStereo({ ...base, mode: anaglyphModes["rc-dubois"] });
    expect(outW).toBe(4);
    expect(outH).toBe(4);
  });

  it("crosseye → double width, same height", () => {
    const { outW, outH } = computeStereo({ ...base, mode: anaglyphModes["ce"] });
    expect(outW).toBe(8);
    expect(outH).toBe(4);
  });

  it("parallel → double width, same height", () => {
    const { outW, outH } = computeStereo({ ...base, mode: anaglyphModes["parallel"] });
    expect(outW).toBe(8);
    expect(outH).toBe(4);
  });

  it("over/under → same width, double height", () => {
    const { outW, outH } = computeStereo({ ...base, mode: anaglyphModes["ou"] });
    expect(outW).toBe(4);
    expect(outH).toBe(8);
  });
});

// ─── output alpha channel ─────────────────────────────────────────────────────

describe("computeStereo – alpha is always 255", () => {
  const src = solidRGBA(2, 2, 0, 0, 0);
  const depth = solidRGBA(2, 2, 0, 0, 0);

  for (const key of ["rc-dubois", "ce", "parallel", "ou"] as const) {
    it(`alpha=255 for mode ${key}`, () => {
      const { data, outW, outH } = computeStereo({
        src, depth, srcW: 2, srcH: 2, mode: anaglyphModes[key],
        offset2d: 0, convergence2d: 0,
      });
      for (let i = 3; i < data.length; i += 4) {
        expect(data[i]).toBe(255);
      }
      expect(outW).toBeGreaterThan(0);
      expect(outH).toBeGreaterThan(0);
    });
  }
});

// ─── zero-shift (offset2d = 0) ────────────────────────────────────────────────

describe("computeStereo – zero shift copies source unaltered", () => {
  it("anaglyph true-color with zero offset copies colour channels", () => {
    // rc-true: left eye = red-only, right eye = cyan-only
    // With zero shift both eyes sample the same pixel.
    // A red pixel (255,0,0) → lM * (255,0,0) + rM * (255,0,0)
    // rc-true lMat[0]=1 (R channel only for left), rM keeps G+B for right
    const src = pixel(100, 150, 200);
    const depth = pixel(128, 128, 128);
    const { data } = computeStereo({
      src, depth, srcW: 1, srcH: 1,
      mode: anaglyphModes["rc-true"],
      offset2d: 0, convergence2d: 0.5,
    });
    // rc-true: out.R = src.R (left), out.G = src.G (right), out.B = src.B (right)
    expect(data[0]).toBe(100); // R from left eye
    expect(data[1]).toBe(150); // G from right eye
    expect(data[2]).toBe(200); // B from right eye
    expect(data[3]).toBe(255);
  });
});

// ─── previewDepth ────────────────────────────────────────────────────────────

describe("computeStereo – previewDepth", () => {
  it("anaglyph previewDepth renders depth map RGB instead of shifted source", () => {
    const src = solidRGBA(2, 2, 255, 0, 0);   // red source
    const depth = solidRGBA(2, 2, 0, 200, 100);  // teal depth
    const { data } = computeStereo({
      src, depth, srcW: 2, srcH: 2, mode: anaglyphModes["rc-dubois"],
      offset2d: 0, convergence2d: 0.5, previewDepth: true,
    });
    // Every pixel should show depth values, not source values
    expect(data[0]).toBe(0);
    expect(data[1]).toBe(200);
    expect(data[2]).toBe(100);
  });

  it("crosseye previewDepth renders depth on both halves", () => {
    const src = solidRGBA(2, 2, 255, 0, 0);
    const depth = solidRGBA(2, 2, 50, 60, 70);
    const { data, outW } = computeStereo({
      src, depth, srcW: 2, srcH: 2, mode: anaglyphModes["ce"],
      offset2d: 0, convergence2d: 0.5, previewDepth: true,
    });
    // Left half pixel (0,0) and right half pixel (2,0) should both be depth
    const [lr, lg, lb] = px(data, outW, 0, 0);
    const [rr, rg, rb] = px(data, outW, 2, 0);
    expect(lr).toBe(50); expect(lg).toBe(60); expect(lb).toBe(70);
    expect(rr).toBe(50); expect(rg).toBe(60); expect(rb).toBe(70);
  });
});

// ─── crosseye vs parallel eye assignment ─────────────────────────────────────

describe("computeStereo – crosseye vs parallel eye sign", () => {
  // Use a depth pixel > convergence so that shift is positive → eyes go to different sides
  // depth=255 (d=1.0), conv=0, offset=10 → dx=10
  // crosseye:  left half = right eye (+1 sign), right half = left eye (-1 sign)
  //   pixel at x=0,y=0, rightEye: srcX = 0+10 = 10 (clamped to srcW-1=1 for a 2×1 image)
  // parallel:  left half = left eye (-1 sign), right half = right eye (+1 sign)
  it("crosseye left-half samples with +1 eye-sign", () => {
    // 3-wide image, depth=255 → dx=5 at offset=5
    const W = 3, H = 1;
    // distinct colours per column: col0=R, col1=G, col2=B
    const src = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255]);
    const depth = solidRGBA(W, H, 255, 255, 255); // d=1.0
    const { data, outW } = computeStereo({
      src, depth, srcW: W, srcH: H,
      mode: anaglyphModes["ce"], offset2d: 5, convergence2d: 0.0,
    });
    // x=0, eyeSign=+1, dx=5 → srcX=min(2,0+5)=2 → blue
    const [r] = px(data, outW, 0, 0);
    expect(r).toBe(0); // blue: R=0

    // x=0, parallel left half, eyeSign=-1, dx=5 → srcX=max(0,0-5)=0 → red
    const { data: pd, outW: pow } = computeStereo({
      src, depth, srcW: W, srcH: H,
      mode: anaglyphModes["parallel"], offset2d: 5, convergence2d: 0.0,
    });
    const [pr] = px(pd, pow, 0, 0);
    expect(pr).toBe(255); // red
  });
});

// ─── analyzeDepth ─────────────────────────────────────────────────────────────

/** Build an RGBA depth buffer where every pixel has the same raw value. */
function uniformDepth(w: number, h: number, val: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = val; buf[i + 1] = val; buf[i + 2] = val; buf[i + 3] = 255;
  }
  return buf;
}

/** Build a depth buffer that ramps linearly from `lo` to `hi` left-to-right. */
function rampDepth(w: number, h: number, lo: number, hi: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = Math.round(lo + (hi - lo) * (x / (w - 1)));
      const i = (y * w + x) * 4;
      buf[i] = v; buf[i + 1] = v; buf[i + 2] = v; buf[i + 3] = 255;
    }
  }
  return buf;
}

describe("analyzeDepth – uniform map fallback", () => {
  it("returns safe defaults when all pixels are the same depth", () => {
    const depth = uniformDepth(4, 4, 128);
    const result = analyzeDepth(depth, 4, 4, "anaglyph", "range", 60);
    expect(result.dMin).toBe(0);
    expect(result.dMax).toBe(1);
    expect(result.convergence).toBe(0.5);
    expect(result.offset).toBe(1);
  });
});

describe("analyzeDepth – active depth range", () => {
  it("reports correct dMin and dMax from a ramp buffer", () => {
    // ramp from 51 to 204 (0.2 to 0.8 in normalised space)
    const depth = rampDepth(10, 10, 51, 204);
    const result = analyzeDepth(depth, 10, 10, "anaglyph", "range", 60);
    expect(result.dMin).toBeCloseTo(51 / 255, 2);
    expect(result.dMax).toBeCloseTo(204 / 255, 2);
  });
});

describe("analyzeDepth – convergence strategies", () => {
  it("'range' strategy places convergence 1/3 into the active range", () => {
    // full range 0→255 → dMin=0, dMax=1, conv = 0 + 1/3 = 0.333 → rounds to 0.33
    const depth = rampDepth(10, 4, 0, 255);
    const { convergence, dMin, dMax } = analyzeDepth(depth, 10, 4, "anaglyph", "range", 60);
    const expected = dMin + (dMax - dMin) / 3;
    expect(convergence).toBeCloseTo(expected, 2);
  });

  it("'subject' strategy derives convergence from the centre-region median, then applies safety margin", () => {
    // Build a 10×10 map: border pixels = 10, centre pixels = 200
    const W = 10, H = 10;
    const depth = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const inCentre = x >= 3 && x < 7 && y >= 3 && y < 7;
        const v = inCentre ? 200 : 10;
        const i = (y * W + x) * 4;
        depth[i] = v; depth[i + 1] = v; depth[i + 2] = v; depth[i + 3] = 255;
      }
    }
    const { convergence } = analyzeDepth(depth, W, H, "anaglyph", "subject", 60);
    // dMin≈0.039, dMax≈0.784.  Centre median = 200/255 ≈ 0.784 (raw).
    // margin = (dMax-dMin)*0.15 ≈ 0.112  →  relative clamp pushes conv to dMax-margin ≈ 0.672.
    // Absolute cap [0.10, 0.80] is not hit.  Rounded to 2dp → 0.67.
    expect(convergence).toBeCloseTo(0.67, 2);
    // Must always be strictly below the raw median (margin guard worked).
    expect(convergence).toBeLessThan(200 / 255);
    // Must always respect the hard cap.
    expect(convergence).toBeLessThanOrEqual(0.80);
  });
});

describe("analyzeDepth – offset capping per layout", () => {
  // Full-range map (0→255) with "range" strategy on a 1000px-wide buffer:
  //   dMin=0, dMax=1, conv=1/3
  //   range = max(1/3-0, 1-1/3) = 2/3
  //   totalThresh = fraction × 1000 → reproduces the legacy absolute caps:
  //     anaglyph 0.030×1000 = 30 → halfThresh = 15 → offset = 15/(2/3) = 22.5 → 22
  //     crosseye 0.012×1000 = 12 → halfThresh =  6 → offset =  6/(2/3) = 9   → 9
  //     parallel/ou 0.024×1000 = 24 → halfThresh = 12 → offset = 12/(2/3)=18 → 18
  const W = 1000;
  const depth = rampDepth(W, 4, 0, 255);

  it("anaglyph: offset respects glasses comfort cap", () => {
    const { offset } = analyzeDepth(depth, W, 4, "anaglyph", "range", 60);
    expect(offset).toBeGreaterThanOrEqual(1);
    expect(offset).toBeLessThanOrEqual(60);
    // halfThresh=15, range=2/3 in float64 → 15/(2/3)=22.4999…→ Math.round=22
    expect(offset).toBe(22);
  });

  it("crosseye: offset respects cross-eye comfort cap", () => {
    const { offset } = analyzeDepth(depth, W, 4, "crosseye", "range", 60);
    expect(offset).toBeGreaterThanOrEqual(1);
    expect(offset).toBeLessThanOrEqual(60);
    // round(6 / (2/3)) = round(9) = 9
    expect(offset).toBe(9);
  });

  it("parallel: offset uses VR cap", () => {
    const { offset } = analyzeDepth(depth, W, 4, "parallel", "range", 60);
    // round(12 / (2/3)) = round(18) = 18
    expect(offset).toBe(18);
  });

  it("over-under: offset uses VR cap", () => {
    const { offset } = analyzeDepth(depth, W, 4, "ou", "range", 60);
    expect(offset).toBe(18);
  });

  it("offset scales with image width (fraction-based cap)", () => {
    // Doubling the width should double the suggested offset for the same depth
    // distribution, keeping the on-screen separation a constant % of the image.
    const narrow = rampDepth(500, 4, 0, 255);
    const wide = rampDepth(1000, 4, 0, 255);
    const oNarrow = analyzeDepth(narrow, 500, 4, "anaglyph", "range", 200).offset;
    const oWide = analyzeDepth(wide, 1000, 4, "anaglyph", "range", 200).offset;
    expect(oWide).toBe(oNarrow * 2);
  });

  it("offset is clamped to offsetSliderMax", () => {
    // Narrow depth map (100→110) on a wide buffer → very large raw offset.
    const narrow = rampDepth(1000, 10, 100, 110);
    const { offset } = analyzeDepth(narrow, 1000, 10, "anaglyph", "range", 60);
    expect(offset).toBe(60);
  });

  it("video slider max (40) is respected", () => {
    const { offset } = analyzeDepth(depth, W, 4, "anaglyph", "range", 40);
    expect(offset).toBeLessThanOrEqual(40);
  });
});
