import type { RoadPaceSettings } from "./types";

export const DEFAULT_SETTINGS: RoadPaceSettings = {
  payPerMile: 0.8,
  dailyGoalMiles: 582,
  weeklyGoalMiles: 3750,
  maxAccuracyMeters: 200,
  maxSpeedMph: 95
};

export const STORAGE_KEYS = {
  settings: "roadpace.settings.v1",
  trips: "roadpace.trips.v1",
  activeTrip: "roadpace.activeTrip.v1"
} as const;
