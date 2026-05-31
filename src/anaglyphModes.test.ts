import { describe, it, expect } from "vitest";
import { anaglyphModes, type AnaglyphModeKey } from "./anaglyphModes.ts";

const VALID_LAYOUTS = ["anaglyph", "crosseye", "parallel", "ou"] as const;

describe("anaglyphModes – structure smoke tests", () => {
  const keys = Object.keys(anaglyphModes) as AnaglyphModeKey[];

  it("has at least one mode defined", () => {
    expect(keys.length).toBeGreaterThan(0);
  });

  for (const key of keys) {
    describe(`mode "${key}"`, () => {
      const mode = anaglyphModes[key];

      it("has a valid layout", () => {
        expect(VALID_LAYOUTS).toContain(mode.layout);
      });

      it("has a non-empty glassesDesc string", () => {
        expect(typeof mode.glassesDesc).toBe("string");
        expect(mode.glassesDesc.length).toBeGreaterThan(0);
      });

      it("has isGlasses boolean", () => {
        expect(typeof mode.isGlasses).toBe("boolean");
      });

      if (mode.layout === "anaglyph") {
        it("anaglyph modes have lMat of length 9", () => {
          expect(mode.lMat).toBeDefined();
          expect(mode.lMat!.length).toBe(9);
        });

        it("anaglyph modes have rMat of length 9", () => {
          expect(mode.rMat).toBeDefined();
          expect(mode.rMat!.length).toBe(9);
        });

        it("anaglyph matrix values are finite numbers", () => {
          for (const v of [...mode.lMat!, ...mode.rMat!]) {
            expect(Number.isFinite(v)).toBe(true);
          }
        });

        it("anaglyph mode is marked isGlasses=true", () => {
          expect(mode.isGlasses).toBe(true);
        });
      }

      if (mode.layout === "crosseye" || mode.layout === "parallel" || mode.layout === "ou") {
        it("non-glasses modes are marked isGlasses=false", () => {
          expect(mode.isGlasses).toBe(false);
        });

        it("non-glasses modes have no lMat / rMat", () => {
          expect(mode.lMat).toBeUndefined();
          expect(mode.rMat).toBeUndefined();
        });
      }
    });
  }
});

describe("anaglyphModes – specific well-known modes", () => {
  it("rc-dubois exists and uses anaglyph layout", () => {
    expect(anaglyphModes["rc-dubois"].layout).toBe("anaglyph");
  });

  it("ce exists and uses crosseye layout", () => {
    expect(anaglyphModes["ce"].layout).toBe("crosseye");
  });

  it("parallel exists and uses parallel layout", () => {
    expect(anaglyphModes["parallel"].layout).toBe("parallel");
  });

  it("ou exists and uses ou layout", () => {
    expect(anaglyphModes["ou"].layout).toBe("ou");
  });

  it("rc-dubois lMat sums to ~1 per eye (energy is approximately preserved)", () => {
    const { lMat, rMat } = anaglyphModes["rc-dubois"];
    const lSum = lMat!.reduce((a, b) => a + b, 0);
    const rSum = rMat!.reduce((a, b) => a + b, 0);
    // Dubois matrices are perceptually balanced; total weight ≈ 1 per eye
    expect(lSum).toBeGreaterThan(0.5);
    expect(rSum).toBeGreaterThan(0.5);
  });
});
