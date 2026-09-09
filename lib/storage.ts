import { DEFAULT_SETTINGS, STORAGE_KEYS } from "./constants.ts";
import type { ActiveTrip, CompletedTrip, RoadPaceSettings } from "./types.ts";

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

function writeJson<T>(key: string, value: T): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadSettings(): RoadPaceSettings {
  const saved = readJson<Partial<RoadPaceSettings>>(STORAGE_KEYS.settings, {});
  // V1 shipped with a 200m accuracy limit, which is loose enough to count
  // indoor GPS wander. The missing speed setting identifies that old shape.
  if (saved.minSpeedMph === undefined) {
    return {
      ...DEFAULT_SETTINGS,
      ...saved,
      maxAccuracyMeters: Math.min(saved.maxAccuracyMeters ?? DEFAULT_SETTINGS.maxAccuracyMeters, DEFAULT_SETTINGS.maxAccuracyMeters),
      minSpeedMph: DEFAULT_SETTINGS.minSpeedMph
    };
  }
  return { ...DEFAULT_SETTINGS, ...saved };
}

export function saveSettings(settings: RoadPaceSettings): boolean {
  return writeJson(STORAGE_KEYS.settings, settings);
}

export function loadTrips(): CompletedTrip[] {
  return readJson<CompletedTrip[]>(STORAGE_KEYS.trips, []);
}

export function saveTrips(trips: CompletedTrip[]): boolean {
  // Completed-trip routes are not used by the UI. Store durable summaries so
  // months of driving records stay comfortably below localStorage quotas.
  const compactTrips = trips.map((trip) => ({
    ...trip,
    gpsPointCount: trip.gpsPointCount ?? trip.points.length,
    points: []
  }));
  return writeJson(STORAGE_KEYS.trips, compactTrips);
}

export function loadActiveTrip(): ActiveTrip | null {
  return readJson<ActiveTrip | null>(STORAGE_KEYS.activeTrip, null);
}

export function saveActiveTrip(activeTrip: ActiveTrip | null): boolean {
  if (typeof window === "undefined") return false;
  if (!activeTrip) {
    try {
      window.localStorage.removeItem(STORAGE_KEYS.activeTrip);
      return true;
    } catch {
      return false;
    }
  }
  return writeJson(STORAGE_KEYS.activeTrip, activeTrip);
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
