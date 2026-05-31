import type { AnaglyphModeKey } from "./anaglyphModes.ts";
import { debounce } from "./utils.ts";

const STORAGE_KEY = "anaglyph3d:v1";

export interface PersistedState {
  eyeSep: number;
  fov: number;
  mode: AnaglyphModeKey;
  autoRotate: boolean;
  grid: boolean;
  particles: boolean;
  renderScale: number;
  mode2d: AnaglyphModeKey;
  offset2d: number;
  convergence2d: number;
}

const KEY_MAP: Record<keyof PersistedState, string> = {
  eyeSep: "s",
  fov: "f",
  mode: "m",
  autoRotate: "ar",
  grid: "g",
  particles: "p",
  renderScale: "rs",
  mode2d: "m2",
  offset2d: "o",
  convergence2d: "c",
};
const REVERSE_KEY_MAP = Object.fromEntries(
  Object.entries(KEY_MAP).map(([k, v]) => [v, k]),
) as Record<string, keyof PersistedState>;

const NUMBER_KEYS = new Set<keyof PersistedState>([
  "eyeSep",
  "fov",
  "renderScale",
  "offset2d",
  "convergence2d",
]);
const BOOL_KEYS = new Set<keyof PersistedState>([
  "autoRotate",
  "grid",
  "particles",
]);

let current: Partial<PersistedState> = {};

function coerce<K extends keyof PersistedState>(
  key: K,
  raw: unknown,
): PersistedState[K] | undefined {
  if (NUMBER_KEYS.has(key)) {
    const n = typeof raw === "number" ? raw : parseFloat(String(raw));
    return Number.isFinite(n) ? (n as PersistedState[K]) : undefined;
  }
  if (BOOL_KEYS.has(key)) {
    if (typeof raw === "boolean") return raw as PersistedState[K];
    return (raw === "1" || raw === "true") as PersistedState[K];
  }
  return String(raw) as PersistedState[K];
}

function readParams(params: URLSearchParams): Partial<PersistedState> {
  const out: Partial<PersistedState> = {};
  for (const [k, v] of params) {
    const full = REVERSE_KEY_MAP[k];
    if (!full) continue;
    const parsed = coerce(full, v);
    if (parsed !== undefined) (out as Record<string, unknown>)[full] = parsed;
  }
  return out;
}

function writeParams(state: Partial<PersistedState>): URLSearchParams {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(state)) {
    if (v === undefined || v === null) continue;
    const short = KEY_MAP[k as keyof PersistedState];
    if (!short) continue;
    let s: string;
    if (typeof v === "boolean") s = v ? "1" : "0";
    else if (typeof v === "number") s = String(Math.round(v * 1000) / 1000);
    else s = String(v);
    params.set(short, s);
  }
  return params;
}

export function loadInitial(): Partial<PersistedState> {
  let state: Partial<PersistedState> = {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      for (const [k, v] of Object.entries(parsed)) {
        if (!(k in KEY_MAP)) continue;
        const coerced = coerce(k as keyof PersistedState, v);
        if (coerced !== undefined) {
          (state as Record<string, unknown>)[k] = coerced;
        }
      }
    }
  } catch {
    /* corrupted JSON or denied access — ignore */
  }
  const hashRaw = window.location.hash.replace(/^#/, "");
  if (hashRaw) {
    const hashState = readParams(new URLSearchParams(hashRaw));
    state = { ...state, ...hashState };
  }
  current = { ...state };
  return state;
}

const writeStorage = debounce((s: Partial<PersistedState>) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    /* quota / private mode — ignore */
  }
}, 300);

const writeHash = debounce((s: Partial<PersistedState>) => {
  const params = writeParams(s);
  const next = "#" + params.toString();
  if (window.location.hash !== next) {
    history.replaceState(
      null,
      "",
      window.location.pathname + window.location.search + next,
    );
  }
}, 300);

export function notifyChange(patch: Partial<PersistedState>): void {
  current = { ...current, ...patch };
  writeStorage(current);
  writeHash(current);
}

export function getShareUrl(): string {
  const params = writeParams(current);
  return (
    window.location.origin + window.location.pathname + "#" + params.toString()
  );
}

export function clearPersisted(): void {
  current = {};
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
  history.replaceState(
    null,
    "",
    window.location.pathname + window.location.search,
  );
}
