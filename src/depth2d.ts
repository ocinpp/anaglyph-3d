import { anaglyphModes, type AnaglyphModeKey } from "./anaglyphModes.ts";
import { showToast } from "./toast.ts";
import { throttleRaf } from "./utils.ts";

export function initDepth2D(): void {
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
  let offset2d = 12;
  let convergence2d = 0.3;
  let previewDepth = false;
  let mode2d: AnaglyphModeKey = "rc-dubois";

  const recOff = document.getElementById("recOff") as HTMLSpanElement;
  const recConv = document.getElementById("recConv") as HTMLSpanElement;

  function update2dRecommendations(): void {
    const mode = anaglyphModes[mode2d];
    if (mode.isCrossEye) {
      recOff.textContent = "(Cross-Eye: 4-8px)";
      recConv.textContent = "(Cross-Eye: 0.20-0.35)";
    } else {
      recOff.textContent = "(Glasses: 10-20px)";
      recConv.textContent = "(Glasses: 0.25-0.40)";
    }
  }
  update2dRecommendations();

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

  document.getElementById("b2d")!.addEventListener("click", openModal);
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
  sOff.addEventListener("input", (e) => {
    offset2d = parseInt((e.target as HTMLInputElement).value);
    document.getElementById("vOff")!.textContent = offset2d + "px";
    apply2DThrottled();
  });
  const sConv = document.getElementById("sConv") as HTMLInputElement;
  sConv.addEventListener("input", (e) => {
    convergence2d = parseFloat((e.target as HTMLInputElement).value);
    document.getElementById("vConv")!.textContent = convergence2d.toFixed(2);
    apply2DThrottled();
  });

  const sel2d = document.getElementById("sel2dMode") as HTMLSelectElement;
  sel2d.addEventListener("change", (e) => {
    mode2d = (e.target as HTMLSelectElement).value as AnaglyphModeKey;
    update2dRecommendations();
    if (srcPixels) apply2D();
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
    try {
      c2d.toBlob((blob) => {
        if (!blob) {
          openInNewTab();
          return;
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.style.display = "none";
        a.href = url;
        a.download = "anaglyph-depth-3d.png";
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
        }, 200);
        showToast("Downloading...");
      }, "image/png");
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
    generateAutoDepthMap();
    apply2D();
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
    apply2D();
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
    generateAutoDepthMap();
    apply2D();
  }

  function apply2D(): void {
    if (!srcPixels || !depthPixels) return;

    const w = srcW;
    const h = srcH;
    const mode = anaglyphModes[mode2d];
    const isCrossEye = mode.isCrossEye;
    const outW = isCrossEye ? w * 2 : w;
    c2d.width = outW;
    c2d.height = h;

    const src = srcPixels;
    const depth = depthPixels;
    const dst = ctx2d.createImageData(outW, h);
    const out = dst.data;
    const maxOff = offset2d;
    const conv = convergence2d;

    if (previewDepth) {
      if (isCrossEye) {
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < outW; x++) {
            const i = (y * outW + x) * 4;
            const localX = x < w ? x : x - w;
            const si = (y * w + localX) * 4;
            out[i] = depth[si]!;
            out[i + 1] = depth[si + 1]!;
            out[i + 2] = depth[si + 2]!;
            out[i + 3] = 255;
          }
        }
        for (let y = 0; y < h; y++) {
          const gi = (y * outW + w) * 4;
          out[gi] = Math.min(255, out[gi]! + 80);
          out[gi + 1] = Math.min(255, out[gi + 1]! + 80);
          out[gi + 2] = Math.min(255, out[gi + 2]! + 80);
        }
      } else {
        for (let i = 0; i < depth.length; i += 4) {
          out[i] = depth[i]!;
          out[i + 1] = depth[i + 1]!;
          out[i + 2] = depth[i + 2]!;
          out[i + 3] = 255;
        }
      }
      ctx2d.putImageData(dst, 0, 0);
      return;
    }

    if (isCrossEye) {
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < outW; x++) {
          const i = (y * outW + x) * 4;
          const isLeftHalf = x < w;
          const localX = isLeftHalf ? x : x - w;
          const depthI = (y * w + localX) * 4;
          const d = depth[depthI]! / 255;
          const dx = Math.round((d - conv) * maxOff);
          let srcX = isLeftHalf ? localX + dx : localX - dx;
          srcX = Math.min(w - 1, Math.max(0, srcX));
          const srcI = (y * w + srcX) * 4;
          out[i] = src[srcI]!;
          out[i + 1] = src[srcI + 1]!;
          out[i + 2] = src[srcI + 2]!;
          out[i + 3] = 255;
        }
      }
      for (let y = 0; y < h; y++) {
        const gi = (y * outW + w) * 4;
        out[gi] = Math.min(255, out[gi]! + 60);
        out[gi + 1] = Math.min(255, out[gi + 1]! + 60);
        out[gi + 2] = Math.min(255, out[gi + 2]! + 60);
        out[gi + 3] = 255;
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

          const lR = src[li]!,
            lG = src[li + 1]!,
            lB = src[li + 2]!;
          const rR = src[ri]!,
            rG = src[ri + 1]!,
            rB = src[ri + 2]!;

          const oR =
            lM[0] * lR + lM[3] * lG + lM[6] * lB +
            rM[0] * rR + rM[3] * rG + rM[6] * rB;
          const oG =
            lM[1] * lR + lM[4] * lG + lM[7] * lB +
            rM[1] * rR + rM[4] * rG + rM[7] * rB;
          const oB =
            lM[2] * lR + lM[5] * lG + lM[8] * lB +
            rM[2] * rR + rM[5] * rG + rM[8] * rB;

          out[i] = Math.max(0, Math.min(255, oR));
          out[i + 1] = Math.max(0, Math.min(255, oG));
          out[i + 2] = Math.max(0, Math.min(255, oB));
          out[i + 3] = 255;
        }
      }
    }
    ctx2d.putImageData(dst, 0, 0);
  }
}
