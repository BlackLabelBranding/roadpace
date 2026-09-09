export type TripSource = "gps" | "manual";
export type ActiveTripStatus = "running" | "paused";

export type GpsPoint = {
  id: string;
  lat: number;
  lng: number;
  accuracy: number | null;
  speed: number | null;
  heading: number | null;
  timestamp: number;
  distanceFromPreviousMiles: number;
};

export type CompletedTrip = {
  id: string;
  source: TripSource;
  startedAt: number;
  endedAt: number;
  miles: number;
  gross: number;
  durationMs: number;
  points: GpsPoint[];
  note?: string;
};

export type ActiveTrip = {
  id: string;
  startedAt: number;
  status: ActiveTripStatus;
  pausedMs: number;
  lastPausedAt?: number;
  miles: number;
  points: GpsPoint[];
};

export type RoadPaceSettings = {
  payPerMile: number;
  dailyGoalMiles: number;
  weeklyGoalMiles: number;
  maxAccuracyMeters: number;
  maxSpeedMph: number;
};

export type RoadPaceData = {
  settings: RoadPaceSettings;
  trips: CompletedTrip[];
  activeTrip: ActiveTrip | null;
};

export type PeriodTotals = {
  miles: number;
  gross: number;
  trips: number;
  durationMs: number;
};
