/**
 * Lightweight perf HUD enabled via `?debug` URL query.
 * Tracks rolling frame time + last 2D draw cost.
 */
let enabled = false;
let el: HTMLDivElement | null = null;
const frameTimes: number[] = [];
let apply2dMs = 0;
let lastFrameTs = 0;
let lastUpdate = 0;

export function initPerf(): boolean {
  enabled = new URLSearchParams(window.location.search).has("debug");
  if (!enabled) return false;
  el = document.createElement("div");
  el.id = "perf";
  el.setAttribute("aria-hidden", "true");
  el.textContent = "— fps";
  document.body.appendChild(el);
  return true;
}

export function isPerfEnabled(): boolean {
  return enabled;
}

export function recordFrame(): void {
  if (!enabled || !el) return;
  const now = performance.now();
  if (lastFrameTs > 0) {
    frameTimes.push(now - lastFrameTs);
    if (frameTimes.length > 60) frameTimes.shift();
  }
  lastFrameTs = now;
  if (now - lastUpdate < 250) return;
  lastUpdate = now;
  if (frameTimes.length === 0) return;
  const avg = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
  const fps = 1000 / avg;
  const extra = apply2dMs > 0 ? ` · 2D ${apply2dMs.toFixed(1)}ms` : "";
  el.textContent = `${fps.toFixed(0)} fps · ${avg.toFixed(1)}ms${extra}`;
}

export function recordApply2d(ms: number): void {
  if (!enabled) return;
  apply2dMs = ms;
}
