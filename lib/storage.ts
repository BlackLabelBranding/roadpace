import { DEFAULT_SETTINGS, STORAGE_KEYS } from "./constants";
import type { ActiveTrip, CompletedTrip, RoadPaceSettings } from "./types";

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(key, JSON.stringify(value));
}

export function loadSettings(): RoadPaceSettings {
  const saved = readJson<Partial<RoadPaceSettings>>(STORAGE_KEYS.settings, {});
  return { ...DEFAULT_SETTINGS, ...saved };
}

export function saveSettings(settings: RoadPaceSettings): void {
  writeJson(STORAGE_KEYS.settings, settings);
}

export function loadTrips(): CompletedTrip[] {
  return readJson<CompletedTrip[]>(STORAGE_KEYS.trips, []);
}

export function saveTrips(trips: CompletedTrip[]): void {
  writeJson(STORAGE_KEYS.trips, trips);
}

export function loadActiveTrip(): ActiveTrip | null {
  return readJson<ActiveTrip | null>(STORAGE_KEYS.activeTrip, null);
}

export function saveActiveTrip(activeTrip: ActiveTrip | null): void {
  if (typeof window === "undefined") return;
  if (!activeTrip) {
    window.localStorage.removeItem(STORAGE_KEYS.activeTrip);
    return;
  }
  writeJson(STORAGE_KEYS.activeTrip, activeTrip);
}

export function exportRoadPaceJson(settings: RoadPaceSettings, trips: CompletedTrip[], activeTrip: ActiveTrip | null): void {
  const payload = {
    exportedAt: new Date().toISOString(),
    settings,
    trips,
    activeTrip
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `roadpace-export-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
