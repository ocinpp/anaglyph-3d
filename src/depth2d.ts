import { anaglyphModes, type AnaglyphModeKey } from "./anaglyphModes.ts";
import { defaultDepth2D } from "./config.ts";
import { showToast } from "./toast.ts";
import { throttleRaf } from "./utils.ts";
import { notifyChange, type PersistedState } from "./persist.ts";
import { recordApply2d } from "./perf.ts";
import { computeStereo, analyzeDepth, type AutoTuneStrategy } from "./stereoPixels.ts";

export interface Depth2DAPI {
  reset(): void;
  open(): void;
}

type DownloadFormat = "png" | "jpeg" | "webp";

export function initDepth2D(initial?: Partial<PersistedState>): Depth2DAPI {
  const modal = document.getElementById("modal") as HTMLDivElement;
  const c2d = document.getElementById("c2d") as HTMLCanvasElement;
  // willReadFrequently forces a software-backed canvas; kept because apply2D
  // reads the full pixel buffer on every parameter change.
  const ctx2d = c2d.getContext("2d", {
    willReadFrequently: true,
  }) as CanvasRenderingContext2D;
  const depthBadge = document.getElementById("depthBadge") as HTMLDivElement;

  let srcPixels: Uint8ClampedArray | null = null;
  let depthPixels: Uint8ClampedArray | null = null;
  let srcW = 0;
  let srcH = 0;
  let offset2d = initial?.offset2d ?? defaultDepth2D.offset2d;
  let convergence2d = initial?.convergence2d ?? defaultDepth2D.convergence2d;
  let previewDepth = false;
  let mode2d: AnaglyphModeKey = initial?.mode2d ?? defaultDepth2D.mode2d;
  let downloadFormat: DownloadFormat = "png";
  /** True when the user has uploaded a real depth map (vs. procedural fallback). */
  let hasCustomDepth = false;

  const recOff = document.getElementById("recOff") as HTMLSpanElement;
  const recConv = document.getElementById("recConv") as HTMLSpanElement;

  function update2dRecommendations(): void {
    const layout = anaglyphModes[mode2d].layout;
    if (layout === "crosseye") {
      recOff.textContent = "(Cross-Eye: 4-8px)";
      recConv.textContent = "(Cross-Eye: 0.20-0.35)";
    } else if (layout === "parallel" || layout === "ou") {
      recOff.textContent = "(VR: 8-16px)";
      recConv.textContent = "(VR: 0.25-0.40)";
    } else {
      recOff.textContent = "(Glasses: 10-20px)";
      recConv.textContent = "(Glasses: 0.25-0.40)";
    }
  }
  update2dRecommendations();

  /** Apply the auto-tune result from analyzeDepth to the sliders + state. */
  function runAutoTune(strategy: AutoTuneStrategy): void {
    if (!depthPixels) return;
    const layout = anaglyphModes[mode2d].layout;
    const result = analyzeDepth(depthPixels, srcW, srcH, layout, strategy, 60);
    offset2d = result.offset;
    convergence2d = result.convergence;
    sOff.value = String(offset2d);
    document.getElementById("vOff")!.textContent = offset2d + "px";
    sConv.value = String(convergence2d);
    document.getElementById("vConv")!.textContent = convergence2d.toFixed(2);
    notifyChange({ offset2d, convergence2d });
    apply2D();
    showToast("Auto-Tune applied");
  }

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
    if (!srcPixels) drawProcedural();
    const first = focusables()[0];
    if (first) first.focus();
  }

  function closeModal(): void {
    modal.classList.remove("show");
    modal.setAttribute("aria-hidden", "true");
    if (lastFocused) lastFocused.focus();
  }

  document.getElementById("mclose")!.addEventListener("click", closeModal);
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

  const apply2DThrottled = throttleRaf(() => {
    if (srcPixels) apply2D();
  });

  const sOff = document.getElementById("sOff") as HTMLInputElement;
  sOff.value = String(offset2d);
  document.getElementById("vOff")!.textContent = offset2d + "px";
  sOff.addEventListener("input", (e) => {
    offset2d = parseInt((e.target as HTMLInputElement).value);
    document.getElementById("vOff")!.textContent = offset2d + "px";
    apply2DThrottled();
    notifyChange({ offset2d });
  });
  const sConv = document.getElementById("sConv") as HTMLInputElement;
  sConv.value = String(convergence2d);
  document.getElementById("vConv")!.textContent = convergence2d.toFixed(2);
  sConv.addEventListener("input", (e) => {
    convergence2d = parseFloat((e.target as HTMLInputElement).value);
    document.getElementById("vConv")!.textContent = convergence2d.toFixed(2);
    apply2DThrottled();
    notifyChange({ convergence2d });
  });

  const sel2d = document.getElementById("sel2dMode") as HTMLSelectElement;
  sel2d.value = mode2d;
  sel2d.addEventListener("change", (e) => {
    mode2d = (e.target as HTMLSelectElement).value as AnaglyphModeKey;
    update2dRecommendations();
    if (srcPixels) apply2D();
    notifyChange({ mode2d });
  });

  const selFormat = document.getElementById("selFormat") as HTMLSelectElement;
  const bDownloadLabel = document.getElementById(
    "bDownloadLabel",
  ) as HTMLSpanElement;
  selFormat.addEventListener("change", (e) => {
    downloadFormat = (e.target as HTMLSelectElement).value as DownloadFormat;
    bDownloadLabel.textContent = "Download " + downloadFormat.toUpperCase();
  });

  const tDepth = document.getElementById("tDepth") as HTMLDivElement;
  const flipDepth = (): void => {
    previewDepth = !previewDepth;
    tDepth.classList.toggle("on", previewDepth);
    tDepth.setAttribute("aria-checked", String(previewDepth));
    depthBadge.classList.toggle("show", previewDepth);
    if (srcPixels) apply2D();
  };
  tDepth.addEventListener("pointerup", flipDepth);
  tDepth.addEventListener("keydown", (e) => {
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      flipDepth();
    }
  });

  const fSourceInput = document.getElementById(
    "fSourceInput",
  ) as HTMLInputElement;
  const fDepthInput = document.getElementById(
    "fDepthInput",
  ) as HTMLInputElement;
  document
    .getElementById("bUpload")!
    .addEventListener("click", () => fSourceInput.click());
  document
    .getElementById("bUploadDepth")!
    .addEventListener("click", () => fDepthInput.click());
  document.getElementById("bAutoTune")!.addEventListener("click", () => {
    if (!depthPixels) {
      showToast("Load an image first");
      return;
    }
    runAutoTune(hasCustomDepth ? "subject" : "range");
  });

  fSourceInput.addEventListener("change", (e) => {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        loadSourceFromImage(img);
        showToast("Image loaded");
      };
      img.src = ev.target!.result as string;
    };
    r.readAsDataURL(f);
    input.value = "";
  });
  fDepthInput.addEventListener("change", (e) => {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        loadDepthMap(img);
        showToast("Custom depth map applied");
      };
      img.src = ev.target!.result as string;
    };
    r.readAsDataURL(f);
    input.value = "";
  });

  document.getElementById("bDownload")!.addEventListener("click", () => {
    if (!srcPixels) {
      showToast("No image yet");
      return;
    }
    apply2D();
    const mime =
      downloadFormat === "png"
        ? "image/png"
        : downloadFormat === "jpeg"
          ? "image/jpeg"
          : "image/webp";
    const quality = downloadFormat === "png" ? undefined : 0.92;
    try {
      c2d.toBlob(
        (blob) => {
          if (!blob) {
            openInNewTab();
            return;
          }
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.style.display = "none";
          a.href = url;
          a.download = "anaglyph-depth-3d." + downloadFormat;
          document.body.appendChild(a);
          a.click();
          setTimeout(() => {
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
          }, 200);
          showToast("Downloading...");
        },
        mime,
        quality,
      );
    } catch {
      openInNewTab();
    }
  });

  function openInNewTab(): void {
    try {
      const d = c2d.toDataURL("image/png");
      const html =
        '<html><head><title>Anaglyph</title></head><body style="margin:0;background:#111;display:flex;align-items:center;justify-content:center;min-height:100vh;"><img src="' +
        d +
        '" style="max-width:100%;max-height:100vh;"/></body></html>';
      const blob = new Blob([html], { type: "text/html" });
      const url = URL.createObjectURL(blob);
      const w = window.open(url);
      if (!w) {
        URL.revokeObjectURL(url);
        showToast("Popup blocked");
        return;
      }
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      showToast("Download failed");
    }
  }

  function loadSourceFromImage(img: HTMLImageElement): void {
    const maxDim = 1200;
    let w = img.naturalWidth || img.width;
    let h = img.naturalHeight || img.height;
    if (w > maxDim || h > maxDim) {
      const s = maxDim / Math.max(w, h);
      w = Math.round(w * s);
      h = Math.round(h * s);
    }
    srcPixels = null;
    depthPixels = null;
    const tmp = document.createElement("canvas");
    tmp.width = w;
    tmp.height = h;
    const tctx = tmp.getContext("2d")!;
    tctx.drawImage(img, 0, 0, w, h);
    srcPixels = tctx.getImageData(0, 0, w, h).data;
    srcW = w;
    srcH = h;
    hasCustomDepth = false;
    generateAutoDepthMap();
    // Auto-tune with "range" strategy for procedural depth maps.
    runAutoTune("range");
  }

  function loadDepthMap(img: HTMLImageElement): void {
    if (!srcPixels) {
      showToast("Upload a source image first");
      return;
    }
    depthPixels = null;
    const tmp = document.createElement("canvas");
    tmp.width = srcW;
    tmp.height = srcH;
    const tctx = tmp.getContext("2d")!;
    tctx.drawImage(img, 0, 0, srcW, srcH);
    depthPixels = tctx.getImageData(0, 0, srcW, srcH).data;
    hasCustomDepth = true;
    // Auto-tune with "subject" strategy for real depth maps.
    runAutoTune("subject");
  }

  function generateAutoDepthMap(): void {
    if (!srcPixels) return;
    const w = srcW;
    const h = srcH;
    depthPixels = new Uint8ClampedArray(w * h * 4);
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
          (srcPixels[i]! * 0.299 +
            srcPixels[i + 1]! * 0.587 +
            srcPixels[i + 2]! * 0.114) /
          255;
        const d = Math.min(1, r * 0.15 + lum * 0.85);
        const val = Math.round(d * 255);
        depthPixels[i] = val;
        depthPixels[i + 1] = val;
        depthPixels[i + 2] = val;
        depthPixels[i + 3] = 255;
      }
    }
  }

  function drawProcedural(): void {
    const W = 800;
    const H = 500;
    c2d.width = W;
    c2d.height = H;
    const bg = ctx2d.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#0c0c1e");
    bg.addColorStop(1, "#1e0c2a");
    ctx2d.fillStyle = bg;
    ctx2d.fillRect(0, 0, W, H);
    for (let i = 0; i < 120; i++) {
      ctx2d.beginPath();
      ctx2d.arc(
        Math.random() * W,
        Math.random() * 300,
        Math.random() * 1.5 + 0.3,
        0,
        Math.PI * 2,
      );
      ctx2d.fillStyle = `rgba(200,210,255,${Math.random() * 0.5 + 0.2})`;
      ctx2d.fill();
    }
    ctx2d.beginPath();
    ctx2d.moveTo(0, 400);
    for (let x = 0; x <= W; x += 15)
      ctx2d.lineTo(
        x,
        340 - Math.sin(x * 0.012) * 65 - Math.sin(x * 0.028) * 30,
      );
    ctx2d.lineTo(W, H);
    ctx2d.lineTo(0, H);
    ctx2d.closePath();
    const mg = ctx2d.createLinearGradient(0, 260, 0, H);
    mg.addColorStop(0, "#2a3a4e");
    mg.addColorStop(1, "#0a1420");
    ctx2d.fillStyle = mg;
    ctx2d.fill();
    const sg = ctx2d.createRadialGradient(400, 240, 8, 400, 240, 85);
    sg.addColorStop(0, "#ffffff");
    sg.addColorStop(0.45, "#aaaaaa");
    sg.addColorStop(1, "#222222");
    ctx2d.beginPath();
    ctx2d.arc(400, 240, 85, 0, Math.PI * 2);
    ctx2d.fillStyle = sg;
    ctx2d.fill();
    ctx2d.fillStyle = "#cc4444";
    ctx2d.fillRect(90, 350, 65, 65);
    ctx2d.fillStyle = "#44cc88";
    ctx2d.beginPath();
    ctx2d.arc(660, 380, 42, 0, Math.PI * 2);
    ctx2d.fill();
    ctx2d.fillStyle = "#4488cc";
    ctx2d.beginPath();
    ctx2d.moveTo(340, 430);
    ctx2d.lineTo(370, 365);
    ctx2d.lineTo(400, 430);
    ctx2d.closePath();
    ctx2d.fill();
    ctx2d.fillStyle = "#cc88dd";
    ctx2d.beginPath();
    ctx2d.arc(180, 300, 25, 0, Math.PI * 2);
    ctx2d.fill();
    ctx2d.fillStyle = "#88ddaa";
    ctx2d.beginPath();
    ctx2d.arc(600, 260, 30, 0, Math.PI * 2);
    ctx2d.fill();
    ctx2d.font = "bold 40px Space Grotesk, sans-serif";
    ctx2d.fillStyle = "#ffffff";
    ctx2d.textAlign = "center";
    ctx2d.fillText("ANAGLYPH 3D", 400, 140);
    ctx2d.font = "16px Space Grotesk, sans-serif";
    ctx2d.fillStyle = "#888899";
    ctx2d.fillText("Dubois algorithm — dramatically less ghosting", 400, 170);
    srcPixels = ctx2d.getImageData(0, 0, W, H).data;
    srcW = W;
    srcH = H;
    hasCustomDepth = false;
    generateAutoDepthMap();
    runAutoTune("range");
  }

  function apply2D(): void {
    if (!srcPixels || !depthPixels) return;
    const t0 = performance.now();
    const { data, outW, outH } = computeStereo({
      src: srcPixels,
      depth: depthPixels,
      srcW,
      srcH,
      mode: anaglyphModes[mode2d],
      offset2d,
      convergence2d,
      previewDepth,
    });
    c2d.width = outW;
    c2d.height = outH;
    const dst = ctx2d.createImageData(outW, outH);
    dst.data.set(data);
    ctx2d.putImageData(dst, 0, 0);
    recordApply2d(performance.now() - t0);
  }

  function reset(): void {
    mode2d = defaultDepth2D.mode2d;
    offset2d = defaultDepth2D.offset2d;
    convergence2d = defaultDepth2D.convergence2d;
    previewDepth = false;
    sel2d.value = mode2d;
    sOff.value = String(offset2d);
    sConv.value = String(convergence2d);
    document.getElementById("vOff")!.textContent = offset2d + "px";
    document.getElementById("vConv")!.textContent = convergence2d.toFixed(2);
    tDepth.classList.remove("on");
    tDepth.setAttribute("aria-checked", "false");
    depthBadge.classList.remove("show");
    update2dRecommendations();
    if (srcPixels) apply2D();
  }

  return { reset, open: openModal };
}
