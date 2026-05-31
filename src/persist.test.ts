/**
 * Unit tests for src/persist.ts
 *
 * happy-dom provides window.location, localStorage, history, and
 * URLSearchParams — no manual mocks required.
 */
import { beforeEach, describe, it, expect } from "vitest";

// Each import must happen inside tests so the module re-initialises its `current`
// state between suites. We use vi.resetModules() in beforeEach.
import { vi } from "vitest";

// ─── helpers ──────────────────────────────────────────────────────────────────

async function freshPersist() {
  vi.resetModules();
  return import("./persist.ts");
}

function setHash(hash: string) {
  // happy-dom exposes history.pushState, so we can update the URL.
  window.history.pushState({}, "", hash ? `#${hash}` : window.location.pathname);
}

// ─── loadInitial ──────────────────────────────────────────────────────────────

describe("loadInitial", () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.pushState({}, "", window.location.pathname);
  });

  it("returns empty object when nothing is stored", async () => {
    const { loadInitial } = await freshPersist();
    expect(loadInitial()).toEqual({});
  });

  it("reads numeric values from localStorage", async () => {
    localStorage.setItem("anaglyph3d:v1", JSON.stringify({ eyeSep: 0.5, fov: 90 }));
    const { loadInitial } = await freshPersist();
    const state = loadInitial();
    expect(state.eyeSep).toBeCloseTo(0.5);
    expect(state.fov).toBe(90);
  });

  it("reads boolean values from localStorage", async () => {
    localStorage.setItem("anaglyph3d:v1", JSON.stringify({ autoRotate: false, grid: true }));
    const { loadInitial } = await freshPersist();
    const state = loadInitial();
    expect(state.autoRotate).toBe(false);
    expect(state.grid).toBe(true);
  });

  it("reads string (mode) values from localStorage", async () => {
    localStorage.setItem("anaglyph3d:v1", JSON.stringify({ mode: "ce", mode2d: "rc-half" }));
    const { loadInitial } = await freshPersist();
    const state = loadInitial();
    expect(state.mode).toBe("ce");
    expect(state.mode2d).toBe("rc-half");
  });

  it("URL hash overrides localStorage values", async () => {
    localStorage.setItem("anaglyph3d:v1", JSON.stringify({ fov: 65 }));
    setHash("f=90");
    const { loadInitial } = await freshPersist();
    const state = loadInitial();
    expect(state.fov).toBe(90);
  });

  it("ignores unknown keys in localStorage", async () => {
    localStorage.setItem("anaglyph3d:v1", JSON.stringify({ unknown: 999, fov: 70 }));
    const { loadInitial } = await freshPersist();
    const state = loadInitial();
    expect((state as Record<string, unknown>)["unknown"]).toBeUndefined();
    expect(state.fov).toBe(70);
  });

  it("handles corrupted localStorage JSON gracefully", async () => {
    localStorage.setItem("anaglyph3d:v1", "not-json{{");
    const { loadInitial } = await freshPersist();
    expect(() => loadInitial()).not.toThrow();
  });
});

// ─── getShareUrl / notifyChange ───────────────────────────────────────────────

describe("getShareUrl", () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.pushState({}, "", window.location.pathname);
  });

  it("returns base URL with empty hash when nothing notified", async () => {
    const { loadInitial, getShareUrl } = await freshPersist();
    loadInitial();
    const url = getShareUrl();
    // Should at least be a valid URL string starting with the origin
    expect(url).toContain(window.location.origin);
  });

  it("encodes notified values into the URL hash", async () => {
    const { loadInitial, notifyChange, getShareUrl } = await freshPersist();
    loadInitial();
    notifyChange({ fov: 90, eyeSep: 0.5 });
    const url = getShareUrl();
    expect(url).toContain("f=90");
    expect(url).toContain("s=0.5");
  });

  it("round-trips numeric precision correctly", async () => {
    const { loadInitial, notifyChange, getShareUrl } = await freshPersist();
    loadInitial();
    notifyChange({ convergence2d: 0.333 });
    const url = getShareUrl();
    const hash = url.split("#")[1] ?? "";
    const params = new URLSearchParams(hash);
    const v = parseFloat(params.get("c")!);
    expect(v).toBeCloseTo(0.333, 2);
  });

  it("encodes boolean flags as 1/0", async () => {
    const { loadInitial, notifyChange, getShareUrl } = await freshPersist();
    loadInitial();
    notifyChange({ autoRotate: false, grid: true });
    const url = getShareUrl();
    expect(url).toContain("ar=0");
    expect(url).toContain("g=1");
  });
});

// ─── clearPersisted ───────────────────────────────────────────────────────────

describe("clearPersisted", () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.pushState({}, "", window.location.pathname);
  });

  it("removes localStorage key", async () => {
    localStorage.setItem("anaglyph3d:v1", JSON.stringify({ fov: 90 }));
    const { loadInitial, clearPersisted } = await freshPersist();
    loadInitial();
    clearPersisted();
    expect(localStorage.getItem("anaglyph3d:v1")).toBeNull();
  });

  it("clears current state so getShareUrl has no keys", async () => {
    const { loadInitial, notifyChange, clearPersisted, getShareUrl } = await freshPersist();
    loadInitial();
    notifyChange({ fov: 90 });
    clearPersisted();
    const url = getShareUrl();
    // After clear, hash should be empty or contain no key=value pairs
    const hash = url.split("#")[1] ?? "";
    expect(hash).toBe("");
  });
});
