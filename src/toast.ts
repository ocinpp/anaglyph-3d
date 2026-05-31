const toastEl = document.getElementById("toast") as HTMLDivElement;
let toastTimer: number | null = null;

export function showToast(msg: string): void {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  if (toastTimer !== null) clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove("show"), 3000);
}
