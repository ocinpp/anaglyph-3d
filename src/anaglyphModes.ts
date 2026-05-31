export type Mat9 = readonly [
  number, number, number,
  number, number, number,
  number, number, number,
];

export type Layout = "anaglyph" | "crosseye" | "parallel" | "ou";

export interface AnaglyphMode {
  layout: Layout;
  isGlasses: boolean;
  glassesDesc: string;
  lMat?: Mat9;
  rMat?: Mat9;
}

export type AnaglyphModeKey =
  | "rc-true"
  | "rc-half"
  | "rc-dubois"
  | "ab-half"
  | "rg-true"
  | "rb-true"
  | "ce"
  | "parallel"
  | "ou";

/* ══════════════════════════════════════
   Anaglyph Algorithms & Matrices
   Column-major for WebGL & Canvas
   ══════════════════════════════════════ */
export const anaglyphModes: Record<AnaglyphModeKey, AnaglyphMode> = {
  "rc-true": {
    layout: "anaglyph",
    isGlasses: true,
    glassesDesc:
      'Left eye = <span class="a">Red</span> &bull; Right eye = <span class="a">Cyan</span>',
    lMat: [1, 0, 0, 0, 0, 0, 0, 0, 0],
    rMat: [0, 0, 0, 0, 1, 0, 0, 0, 1],
  },
  "rc-half": {
    layout: "anaglyph",
    isGlasses: true,
    glassesDesc:
      'Left eye = <span class="a">Red (Luma)</span> &bull; Right eye = <span class="a">Cyan</span>',
    lMat: [0.299, 0, 0, 0.587, 0, 0, 0.114, 0, 0],
    rMat: [0, 0, 0, 0, 1, 0, 0, 0, 1],
  },
  "rc-dubois": {
    layout: "anaglyph",
    isGlasses: true,
    glassesDesc:
      'Left eye = <span class="a">Red (Dubois)</span> &bull; Right eye = <span class="a">Cyan (Dubois)</span>',
    lMat: [0.437, -0.062, -0.048, 0.449, -0.062, -0.049, 0.164, -0.024, -0.018],
    rMat: [-0.011, 0.377, 0.026, -0.032, 0.761, 0.093, -0.007, 0.009, 0.812],
  },
  "ab-half": {
    layout: "anaglyph",
    isGlasses: true,
    glassesDesc:
      'Left eye = <span class="a">Amber (Luma)</span> &bull; Right eye = <span class="a">Blue</span>',
    lMat: [0.299, 0.299, 0, 0.587, 0.587, 0, 0.114, 0.114, 0],
    rMat: [0, 0, 0, 0, 0, 0, 0, 0, 1],
  },
  "rg-true": {
    layout: "anaglyph",
    isGlasses: true,
    glassesDesc:
      'Left eye = <span class="a">Red</span> &bull; Right eye = <span class="a">Green</span>',
    lMat: [1, 0, 0, 0, 0, 0, 0, 0, 0],
    rMat: [0, 0, 0, 0, 1, 0, 0, 0, 0],
  },
  "rb-true": {
    layout: "anaglyph",
    isGlasses: true,
    glassesDesc:
      'Left eye = <span class="a">Red</span> &bull; Right eye = <span class="a">Blue</span>',
    lMat: [1, 0, 0, 0, 0, 0, 0, 0, 0],
    rMat: [0, 0, 0, 0, 0, 0, 0, 0, 1],
  },
  ce: {
    layout: "crosseye",
    isGlasses: false,
    glassesDesc:
      'Cross your eyes to see 3D — <span class="a">No glasses needed</span>',
  },
  parallel: {
    layout: "parallel",
    isGlasses: false,
    glassesDesc:
      'Side-by-side parallel (VR / Cardboard) &bull; <span class="a">No glasses</span>',
  },
  ou: {
    layout: "ou",
    isGlasses: false,
    glassesDesc:
      'Over/under stereo (VR headset) &bull; <span class="a">No glasses</span>',
  },
};
