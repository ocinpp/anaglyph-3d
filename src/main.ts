import "./style.css";
import { cfg, defaultCfg } from "./config.ts";
import { anaglyphModes, type AnaglyphModeKey } from "./anaglyphModes.ts";
import type { Depth2DAPI } from "./depth2d.ts";
import type { VideoSandboxAPI } from "./video2d.ts";
import {
  clearPersisted,
  getShareUrl,
  loadInitial,
  notifyChange,
} from "./persist.ts";
import { initPerf } from "./perf.ts";
import { showToast } from "./toast.ts";

initPerf();

const initial = loadInitial();
if (initial.eyeSep !== undefined) cfg.eyeSep = initial.eyeSep;
if (initial.fov !== undefined) cfg.fov = initial.fov;
if (initial.mode !== undefined) cfg.mode = initial.mode;
if (initial.autoRotate !== undefined) cfg.autoRotate = initial.autoRotate;
if (initial.grid !== undefined) cfg.grid = initial.grid;
if (initial.particles !== undefined) cfg.particles = initial.particles;
if (initial.renderScale !== undefined) cfg.renderScale = initial.renderScale;

const canvas3d = document.getElementById("c3d") as HTMLCanvasElement;
const { initScene } = await import("./scene.ts");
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
sSep.value = String(cfg.eyeSep);
document.getElementById("vSep")!.textContent = cfg.eyeSep.toFixed(2);
sSep.addEventListener("input", (e) => {
  cfg.eyeSep = parseFloat((e.target as HTMLInputElement).value);
  document.getElementById("vSep")!.textContent = cfg.eyeSep.toFixed(2);
  notifyChange({ eyeSep: cfg.eyeSep });
});

const sFov = document.getElementById("sFov") as HTMLInputElement;
sFov.value = String(cfg.fov);
document.getElementById("vFov")!.textContent = String(cfg.fov);
api.setFov(cfg.fov);
sFov.addEventListener("input", (e) => {
  cfg.fov = parseInt((e.target as HTMLInputElement).value);
  document.getElementById("vFov")!.textContent = String(cfg.fov);
  api.setFov(cfg.fov);
  notifyChange({ fov: cfg.fov });
});

const sRenderScale = document.getElementById(
  "sRenderScale",
) as HTMLInputElement;
sRenderScale.value = String(cfg.renderScale);
document.getElementById("vRenderScale")!.textContent = cfg.renderScale.toFixed(1);
api.setRenderScale(cfg.renderScale);
sRenderScale.addEventListener("input", (e) => {
  const v = parseFloat((e.target as HTMLInputElement).value);
  cfg.renderScale = v;
  document.getElementById("vRenderScale")!.textContent = v.toFixed(1);
  api.setRenderScale(v);
  notifyChange({ renderScale: v });
});

const infobarMode = document.getElementById("infobarMode") as HTMLSpanElement;
function apply3dMode(modeKey: AnaglyphModeKey): void {
  api.setMode(modeKey);
  infobarMode.innerHTML = anaglyphModes[modeKey].glassesDesc;
}
const selMode = document.getElementById("selMode") as HTMLSelectElement;
selMode.value = cfg.mode;
selMode.addEventListener("change", (e) => {
  const key = (e.target as HTMLSelectElement).value as AnaglyphModeKey;
  apply3dMode(key);
  notifyChange({ mode: key });
});
apply3dMode(cfg.mode);

function syncToggleUI(id: string, v: boolean): void {
  const el = document.getElementById(id) as HTMLDivElement;
  el.classList.toggle("on", v);
  el.setAttribute("aria-checked", String(v));
}

function bindToggle<K extends keyof typeof cfg>(
  id: string,
  key: K,
  cb: (v: boolean) => void,
): void {
  const el = document.getElementById(id) as HTMLDivElement;
  syncToggleUI(id, cfg[key] as boolean);
  cb(cfg[key] as boolean);
  const flip = (): void => {
    (cfg[key] as boolean) = !(cfg[key] as boolean);
    const v = cfg[key] as boolean;
    syncToggleUI(id, v);
    cb(v);
    notifyChange({ [key]: v } as Partial<import("./persist.ts").PersistedState>);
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
  sFov.value = String(defaultCfg.fov);
  document.getElementById("vFov")!.textContent = String(defaultCfg.fov);
  cfg.fov = defaultCfg.fov;
  notifyChange({ fov: cfg.fov });
});

let depth2dApi: Depth2DAPI | null = null;
document.getElementById("b2d")!.addEventListener("click", async () => {
  if (!depth2dApi) {
    const { initDepth2D } = await import("./depth2d.ts");
    depth2dApi = initDepth2D(initial);
  }
  depth2dApi.open();
});

let videoApi: VideoSandboxAPI | null = null;
document.getElementById("bVid")!.addEventListener("click", async () => {
  if (!videoApi) {
    const { initVideoSandbox } = await import("./video2d.ts");
    videoApi = initVideoSandbox();
  }
  videoApi.open();
});

document.getElementById("bShare")!.addEventListener("click", () => {
  const url = getShareUrl();
  navigator.clipboard
    ?.writeText(url)
    .then(() => showToast("Share link copied"))
    .catch(() => {
      window.prompt("Copy share link:", url);
    });
});

document.getElementById("bResetAll")!.addEventListener("click", () => {
  cfg.eyeSep = defaultCfg.eyeSep;
  cfg.fov = defaultCfg.fov;
  cfg.mode = defaultCfg.mode;
  cfg.autoRotate = defaultCfg.autoRotate;
  cfg.grid = defaultCfg.grid;
  cfg.particles = defaultCfg.particles;
  cfg.renderScale = defaultCfg.renderScale;
  sSep.value = String(cfg.eyeSep);
  document.getElementById("vSep")!.textContent = cfg.eyeSep.toFixed(2);
  sFov.value = String(cfg.fov);
  document.getElementById("vFov")!.textContent = String(cfg.fov);
  sRenderScale.value = String(cfg.renderScale);
  document.getElementById("vRenderScale")!.textContent =
    cfg.renderScale.toFixed(1);
  selMode.value = cfg.mode;
  api.setFov(cfg.fov);
  api.setRenderScale(cfg.renderScale);
  api.setAutoRotate(cfg.autoRotate);
  api.setGridVisible(cfg.grid);
  api.setParticlesVisible(cfg.particles);
  syncToggleUI("tRotate", cfg.autoRotate);
  syncToggleUI("tGrid", cfg.grid);
  syncToggleUI("tParticles", cfg.particles);
  apply3dMode(cfg.mode);
  api.resetView();
  depth2dApi?.reset();
  videoApi?.reset();
  clearPersisted();
  showToast("All settings reset");
});
