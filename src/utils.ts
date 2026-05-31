export function debounce<A extends unknown[]>(
  fn: (...args: A) => void,
  wait: number,
): (...args: A) => void {
  let timer: number | null = null;
  return (...args: A) => {
    if (timer !== null) clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = null;
      fn(...args);
    }, wait);
  };
}

/** Throttle a zero-argument callback to at most once per animation frame. */
export function throttleRaf(fn: () => void): () => void {
  let rafId: number | null = null;
  return () => {
    if (rafId !== null) return;
    rafId = requestAnimationFrame(() => {
      rafId = null;
      fn();
    });
  };
}
