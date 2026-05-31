import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { debounce, throttleRaf } from "./utils.ts";

// ─── debounce ─────────────────────────────────────────────────────────────────

describe("debounce", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("does not call fn immediately", () => {
    const fn = vi.fn();
    const d = debounce(fn, 100);
    d();
    expect(fn).not.toHaveBeenCalled();
  });

  it("calls fn once after the wait period", () => {
    const fn = vi.fn();
    const d = debounce(fn, 100);
    d();
    vi.advanceTimersByTime(100);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("resets the timer on each call — only the last invocation fires", () => {
    const fn = vi.fn();
    const d = debounce(fn, 100);
    d();
    vi.advanceTimersByTime(50);
    d();
    vi.advanceTimersByTime(50);
    d();
    vi.advanceTimersByTime(100);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("passes the latest arguments to fn", () => {
    const fn = vi.fn();
    const d = debounce(fn, 100);
    d("first");
    d("second");
    vi.advanceTimersByTime(100);
    expect(fn).toHaveBeenCalledWith("second");
  });

  it("fires again after a new call following the wait", () => {
    const fn = vi.fn();
    const d = debounce(fn, 100);
    d();
    vi.advanceTimersByTime(100);
    d();
    vi.advanceTimersByTime(100);
    expect(fn).toHaveBeenCalledTimes(2);
  });
});

// ─── throttleRaf ─────────────────────────────────────────────────────────────

describe("throttleRaf", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("does not call fn synchronously", () => {
    const fn = vi.fn();
    const t = throttleRaf(fn);
    t();
    expect(fn).not.toHaveBeenCalled();
  });

  it("calls fn on the next animation frame", () => {
    const fn = vi.fn();
    const t = throttleRaf(fn);
    t();
    vi.runAllTimers(); // fake-timers also advances rAF callbacks
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("deduplications multiple calls before the frame fires", () => {
    const fn = vi.fn();
    const t = throttleRaf(fn);
    t();
    t();
    t();
    vi.runAllTimers();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("allows a second call after the first frame resolves", () => {
    const fn = vi.fn();
    const t = throttleRaf(fn);
    t();
    vi.runAllTimers();
    t();
    vi.runAllTimers();
    expect(fn).toHaveBeenCalledTimes(2);
  });
});
