import "./style.css";
import { cfg } from "./config.ts";
import { anaglyphModes, type AnaglyphModeKey } from "./anaglyphModes.ts";
import { initScene } from "./scene.ts";
import { initDepth2D } from "./depth2d.ts";

const canvas3d = document.getElementById("c3d") as HTMLCanvasElement;
const api = initScene(canvas3d);

/* ══════════════════════════════════════
   3D UI Controls
   ══════════════════════════════════════ */
const panel = document.getElementById("panel") as HTMLDivElement;
let collapsed = false;
const ptoggle = document.getElementById("ptoggle") as HTMLButtonElement;
ptoggle.addEventListener("click", () => {
  collapsed = !collapsed;
  panel.classList.toggle("collapsed", collapsed);
  (ptoggle.querySelector("i") as HTMLElement).className = collapsed
    ? "fas fa-chevron-right"
    : "fas fa-chevron-left";
});

const sSep = document.getElementById("sSep") as HTMLInputElement;
sSep.addEventListener("input", (e) => {
  cfg.eyeSep = parseFloat((e.target as HTMLInputElement).value);
  document.getElementById("vSep")!.textContent = cfg.eyeSep.toFixed(2);
});

const sFov = document.getElementById("sFov") as HTMLInputElement;
sFov.addEventListener("input", (e) => {
  cfg.fov = parseInt((e.target as HTMLInputElement).value);
  document.getElementById("vFov")!.textContent = String(cfg.fov);
  api.setFov(cfg.fov);
});

const sRenderScale = document.getElementById(
  "sRenderScale",
) as HTMLInputElement;
sRenderScale.addEventListener("input", (e) => {
  const v = parseFloat((e.target as HTMLInputElement).value);
  document.getElementById("vRenderScale")!.textContent = v.toFixed(1);
  api.setRenderScale(v);
});

const infobarMode = document.getElementById("infobarMode") as HTMLSpanElement;
function apply3dMode(modeKey: AnaglyphModeKey): void {
  api.setMode(modeKey);
  infobarMode.innerHTML = anaglyphModes[modeKey].glassesDesc;
}
const selMode = document.getElementById("selMode") as HTMLSelectElement;
selMode.addEventListener("change", (e) =>
  apply3dMode((e.target as HTMLSelectElement).value as AnaglyphModeKey),
);
apply3dMode(cfg.mode);

function bindToggle<K extends keyof typeof cfg>(
  id: string,
  key: K,
  cb: (v: boolean) => void,
): void {
  const el = document.getElementById(id) as HTMLDivElement;
  const flip = (): void => {
    (cfg[key] as boolean) = !(cfg[key] as boolean);
    const v = cfg[key] as boolean;
    el.classList.toggle("on", v);
    el.setAttribute("aria-checked", String(v));
    cb(v);
  };
  el.addEventListener("pointerup", flip);
  el.addEventListener("keydown", (e) => {
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      flip();
    }
  });
}
bindToggle("tRotate", "autoRotate", (v) => api.setAutoRotate(v));
bindToggle("tGrid", "grid", (v) => api.setGridVisible(v));
bindToggle("tParticles", "particles", (v) => api.setParticlesVisible(v));

document.getElementById("bReset")!.addEventListener("click", () => {
  api.resetView();
  sFov.value = "65";
  document.getElementById("vFov")!.textContent = "65";
  cfg.fov = 65;
});

initDepth2D();
