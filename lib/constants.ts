import type { RoadPaceSettings } from "./types.ts";

export const DEFAULT_SETTINGS: RoadPaceSettings = {
  payPerMile: 0.8,
  dailyGoalMiles: 582,
  weeklyGoalMiles: 3750,
  maxAccuracyMeters: 35,
  minSpeedMph: 5,
  maxSpeedMph: 95
};

// The route is not displayed, so retaining thousands of raw points only risks
// filling mobile-browser storage. This is enough context to resume accurately.
export const MAX_ACTIVE_GPS_POINTS = 250;

export const STORAGE_KEYS = {
  settings: "roadpace.settings.v1",
  trips: "roadpace.trips.v1",
  activeTrip: "roadpace.activeTrip.v1"
} as const;
