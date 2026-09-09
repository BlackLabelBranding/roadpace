import type { GpsPoint } from "./types";

const EARTH_RADIUS_MILES = 3958.7613;
const METERS_TO_MILES = 0.000621371;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function haversineMiles(a: Pick<GpsPoint, "lat" | "lng">, b: Pick<GpsPoint, "lat" | "lng">): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;

  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.sqrt(h));
}

export function milesPerHour(distanceMiles: number, elapsedMs: number): number {
  if (elapsedMs <= 0) return 0;
  return distanceMiles / (elapsedMs / 1000 / 60 / 60);
}

export type GpsSegmentResult =
  | { accepted: true; distanceMiles: number; speedMph: number }
  | { accepted: false; reason: "accuracy" | "timestamp" | "drift" | "too-slow" | "too-fast" };

/**
 * Conservative driving filter. Browser GPS wanders while a phone is sitting
 * still, especially indoors. Accuracy, uncertainty, and driving-speed gates
 * prevent that wander (and ordinary walking) from becoming paid miles.
 */
export function evaluateGpsSegment(
  previous: Pick<GpsPoint, "lat" | "lng" | "accuracy" | "timestamp">,
  current: Pick<GpsPoint, "lat" | "lng" | "accuracy" | "speed" | "timestamp">,
  options: { maxAccuracyMeters: number; minSpeedMph: number; maxSpeedMph: number }
): GpsSegmentResult {
  if (current.accuracy !== null && current.accuracy > options.maxAccuracyMeters) {
    return { accepted: false, reason: "accuracy" };
  }

  const elapsedMs = current.timestamp - previous.timestamp;
  if (elapsedMs <= 0 || elapsedMs > 120_000) {
    return { accepted: false, reason: "timestamp" };
  }

  const distanceMiles = haversineMiles(previous, current);
  const averageAccuracyMeters = ((previous.accuracy ?? 0) + (current.accuracy ?? 0)) / 2;
  const uncertaintyMiles = Math.min(0.025, averageAccuracyMeters * METERS_TO_MILES * 0.75);
  const minimumDistanceMiles = Math.max(0.003, uncertaintyMiles);
  if (distanceMiles < minimumDistanceMiles) {
    return { accepted: false, reason: "drift" };
  }

  const inferredSpeedMph = milesPerHour(distanceMiles, elapsedMs);
  const reportedSpeedMph = current.speed !== null && Number.isFinite(current.speed)
    ? current.speed * 2.236936
    : null;
  const speedMph = reportedSpeedMph ?? inferredSpeedMph;

  if (speedMph < options.minSpeedMph) return { accepted: false, reason: "too-slow" };
  if (inferredSpeedMph > options.maxSpeedMph || speedMph > options.maxSpeedMph) {
    return { accepted: false, reason: "too-fast" };
  }

  return { accepted: true, distanceMiles, speedMph };
}
