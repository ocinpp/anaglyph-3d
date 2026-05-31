import type { AnaglyphModeKey } from "./anaglyphModes.ts";

export interface Config {
  eyeSep: number;
  fov: number;
  mode: AnaglyphModeKey;
  autoRotate: boolean;
  grid: boolean;
  particles: boolean;
  renderScale: number;
  useHalfFloat: boolean;
}

export const cfg: Config = {
  eyeSep: 0.32,
  fov: 65,
  mode: "rc-dubois",
  autoRotate: true,
  grid: true,
  particles: true,
  renderScale: 1.0,
  useHalfFloat: true,
};
