import { describe, it, expect } from "vitest";
import { computeStereo } from "./stereoPixels.ts";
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
  const src   = solidRGBA(4, 4, 200, 100, 50);
  const depth = solidRGBA(4, 4, 128, 128, 128);
  const base  = { src, depth, srcW: 4, srcH: 4, offset2d: 0, convergence2d: 0.5 };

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
  const src   = solidRGBA(2, 2, 0, 0, 0);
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
    const src   = pixel(100, 150, 200);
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
    const src   = solidRGBA(2, 2, 255, 0, 0);   // red source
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
    const src   = solidRGBA(2, 2, 255, 0, 0);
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
    const src = new Uint8ClampedArray([255, 0, 0, 255,  0, 255, 0, 255,  0, 0, 255, 255]);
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
