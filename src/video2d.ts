import { anaglyphModes, type AnaglyphModeKey } from "./anaglyphModes.ts";
import { showToast } from "./toast.ts";
import { computeStereo, analyzeDepth } from "./stereoPixels.ts";

export interface VideoSandboxAPI {
  reset(): void;
  open(): void;
}

const MAX_W = 640;
const DEFAULT_OFFSET = 8;
const DEFAULT_CONV = 0.3;
const DEFAULT_MODE: AnaglyphModeKey = "rc-dubois";

export function initVideoSandbox(): VideoSandboxAPI {
  const modal = document.getElementById("videoModal") as HTMLDivElement;
  const video = document.getElementById("vidSrc") as HTMLVideoElement;
  const cOut = document.getElementById("cVid") as HTMLCanvasElement;
  const ctxOut = cOut.getContext("2d", {
    willReadFrequently: true,
  }) as CanvasRenderingContext2D;
  const depthBadge = document.getElementById("vidDepthBadge") as HTMLDivElement;
  const stats = document.getElementById("vidStats") as HTMLDivElement;
  const bPlay = document.getElementById("bVidPlay") as HTMLButtonElement;
  const bPlayLabel = document.getElementById(
    "bVidPlayLabel",
  ) as HTMLSpanElement;

  // Offscreen scratch canvas used to read raw video frames.
  const scratch = document.createElement("canvas");
  const scratchCtx = scratch.getContext("2d", {
    willReadFrequently: true,
  }) as CanvasRenderingContext2D;

  let mode: AnaglyphModeKey = DEFAULT_MODE;
  let offset = DEFAULT_OFFSET;
  let convergence = DEFAULT_CONV;
  let previewDepth = false;
  let scaledW = 0;
  let scaledH = 0;
  let depthBuf: Uint8ClampedArray | null = null;
  let rafId = 0;
  let objectUrl: string | null = null;
  /** True after the first auto-tune has been applied for the current video. */
  let autoTuned = false;

  // Perf rolling average over the last 30 frames.
  const frameTimes: number[] = [];
  let lastDisplayUpdate = 0;

  /** Apply analyzeDepth result to the sliders + local state. */
  function runAutoTune(): void {
    if (!depthBuf) return;
    const layout = anaglyphModes[mode].layout;
    const result = analyzeDepth(depthBuf, scaledW, scaledH, layout, "range", 40);
    offset = result.offset;
    convergence = result.convergence;
    sOff.value = String(offset);
    vOff.textContent = offset + "px";
    sConv.value = convergence.toFixed(2);
    vConv.textContent = convergence.toFixed(2);
  }

  function ensureBuffers(vw: number, vh: number): void {
    const scale = vw > MAX_W ? MAX_W / vw : 1;
    const w = Math.max(2, Math.round(vw * scale));
    const h = Math.max(2, Math.round(vh * scale));
    if (w === scaledW && h === scaledH && depthBuf) return;
    scaledW = w;
    scaledH = h;
    scratch.width = w;
    scratch.height = h;
    depthBuf = new Uint8ClampedArray(w * h * 4);
  }

  function generateProceduralDepth(src: Uint8ClampedArray): void {
    const w = scaledW;
    const h = scaledH;
    if (!depthBuf) return;
    const cx = w / 2;
    const cy = h / 2;
    const maxR = Math.sqrt(cx * cx + cy * cy);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const dx = x - cx;
        const dy = y - cy;
        const r = Math.sqrt(dx * dx + dy * dy) / maxR;
        const lum =
          (src[i]! * 0.299 + src[i + 1]! * 0.587 + src[i + 2]! * 0.114) / 255;
        const d = Math.min(1, r * 0.15 + lum * 0.85);
        const val = Math.round(d * 255);
        depthBuf[i] = val;
        depthBuf[i + 1] = val;
        depthBuf[i + 2] = val;
        depthBuf[i + 3] = 255;
      }
    }
  }

  function renderFrame(): void {
    if (
      video.readyState < 2 ||
      video.videoWidth === 0 ||
      video.videoHeight === 0
    ) {
      return;
    }
    ensureBuffers(video.videoWidth, video.videoHeight);
    if (!depthBuf) return;
    const t0 = performance.now();
    scratchCtx.drawImage(video, 0, 0, scaledW, scaledH);
    const srcImg = scratchCtx.getImageData(0, 0, scaledW, scaledH).data;
    generateProceduralDepth(srcImg);
    // Auto-tune once on the first decoded frame after a video is loaded.
    if (!autoTuned) {
      runAutoTune();
      autoTuned = true;
    }
    const { data, outW, outH } = computeStereo({
      src: srcImg,
      depth: depthBuf,
      srcW: scaledW,
      srcH: scaledH,
      mode: anaglyphModes[mode],
      offset2d: offset,
      convergence2d: convergence,
      previewDepth,
    });
    if (cOut.width !== outW || cOut.height !== outH) {
      cOut.width = outW;
      cOut.height = outH;
    }
    const dst = ctxOut.createImageData(outW, outH);
    dst.data.set(data);
    ctxOut.putImageData(dst, 0, 0);

    const dt = performance.now() - t0;
    frameTimes.push(dt);
    if (frameTimes.length > 30) frameTimes.shift();
    const now = performance.now();
    if (now - lastDisplayUpdate > 250) {
      lastDisplayUpdate = now;
      const avg = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
      const fps = avg > 0 ? Math.min(60, Math.round(1000 / avg)) : 0;
      stats.textContent = `${scaledW}×${scaledH} · ${avg.toFixed(1)} ms/frame · ~${fps} fps`;
    }
  }

  function loop(): void {
    if (!modal.classList.contains("show")) return;
    if (!video.paused && !video.ended) renderFrame();
    rafId = requestAnimationFrame(loop);
  }

  function startLoop(): void {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(loop);
  }

  function stopLoop(): void {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
  }

  function setPlayLabel(): void {
    const playing = !video.paused && !video.ended && video.readyState > 2;
    bPlayLabel.textContent = playing ? "Pause" : "Play";
    const icon = bPlay.querySelector("i") as HTMLElement | null;
    if (icon) icon.className = playing ? "fas fa-pause" : "fas fa-play";
  }

  video.addEventListener("play", setPlayLabel);
  video.addEventListener("pause", setPlayLabel);
  video.addEventListener("ended", setPlayLabel);
  video.addEventListener("loadeddata", () => {
    renderFrame();
    setPlayLabel();
  });

  bPlay.addEventListener("click", () => {
    if (!video.src) {
      showToast("Upload a video first");
      return;
    }
    if (video.paused || video.ended) video.play().catch(() => { });
    else video.pause();
  });

  const selMode = document.getElementById("selVidMode") as HTMLSelectElement;
  selMode.value = mode;
  selMode.addEventListener("change", (e) => {
    mode = (e.target as HTMLSelectElement).value as AnaglyphModeKey;
    if (video.paused) renderFrame();
  });

  const sOff = document.getElementById("sVidOff") as HTMLInputElement;
  const vOff = document.getElementById("vVidOff") as HTMLSpanElement;
  sOff.value = String(offset);
  vOff.textContent = offset + "px";
  sOff.addEventListener("input", (e) => {
    offset = parseInt((e.target as HTMLInputElement).value);
    vOff.textContent = offset + "px";
    if (video.paused) renderFrame();
  });

  const sConv = document.getElementById("sVidConv") as HTMLInputElement;
  const vConv = document.getElementById("vVidConv") as HTMLSpanElement;
  sConv.value = convergence.toFixed(2);
  vConv.textContent = convergence.toFixed(2);
  sConv.addEventListener("input", (e) => {
    convergence = parseFloat((e.target as HTMLInputElement).value);
    vConv.textContent = convergence.toFixed(2);
    if (video.paused) renderFrame();
  });

  const tDepth = document.getElementById("tVidDepth") as HTMLDivElement;
  const flipDepth = (): void => {
    previewDepth = !previewDepth;
    tDepth.classList.toggle("on", previewDepth);
    tDepth.setAttribute("aria-checked", String(previewDepth));
    depthBadge.classList.toggle("show", previewDepth);
    if (video.paused) renderFrame();
  };
  tDepth.addEventListener("pointerup", flipDepth);
  tDepth.addEventListener("keydown", (e) => {
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      flipDepth();
    }
  });

  const fVidInput = document.getElementById("fVidInput") as HTMLInputElement;
  document
    .getElementById("bVidUpload")!
    .addEventListener("click", () => fVidInput.click());
  fVidInput.addEventListener("change", (e) => {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    if (!f) return;
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(f);
    video.src = objectUrl;
    video.load();
    autoTuned = false; // reset so the first decoded frame triggers auto-tune
    stats.textContent = "Loading video…";
    video.play().catch(() => { });
    input.value = "";
  });

  document.getElementById("bVidAutoTune")!.addEventListener("click", () => {
    if (!depthBuf) {
      showToast("Upload a video first");
      return;
    }
    runAutoTune();
    if (video.paused) renderFrame();
    showToast("Auto-Tune applied");
  });

  let lastFocused: HTMLElement | null = null;
  function focusables(): HTMLElement[] {
    return Array.from(
      modal.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((el) => !el.hasAttribute("disabled"));
  }

  function openModal(): void {
    lastFocused = document.activeElement as HTMLElement | null;
    modal.classList.add("show");
    modal.setAttribute("aria-hidden", "false");
    setPlayLabel();
    startLoop();
    const first = focusables()[0];
    if (first) first.focus();
  }

  function closeModal(): void {
    modal.classList.remove("show");
    modal.setAttribute("aria-hidden", "true");
    stopLoop();
    if (!video.paused) video.pause();
    if (lastFocused) lastFocused.focus();
  }

  document.getElementById("vidClose")!.addEventListener("click", closeModal);
  modal.addEventListener("pointerup", (e) => {
    if (e.target === modal) closeModal();
  });
  modal.addEventListener("keydown", (e) => {
    if (!modal.classList.contains("show")) return;
    if (e.key === "Escape") {
      e.preventDefault();
      closeModal();
      return;
    }
    if (e.key === "Tab") {
      const items = focusables();
      if (items.length === 0) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const active = document.activeElement as HTMLElement | null;
      if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  function reset(): void {
    mode = DEFAULT_MODE;
    offset = DEFAULT_OFFSET;
    convergence = DEFAULT_CONV;
    previewDepth = false;
    selMode.value = mode;
    sOff.value = String(offset);
    vOff.textContent = offset + "px";
    sConv.value = convergence.toFixed(2);
    vConv.textContent = convergence.toFixed(2);
    tDepth.classList.remove("on");
    tDepth.setAttribute("aria-checked", "false");
    depthBadge.classList.remove("show");
    if (video.paused) renderFrame();
  }

  return { reset, open: openModal };
}
