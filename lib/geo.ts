import type { GpsPoint } from "./types";

const EARTH_RADIUS_MILES = 3958.7613;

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

export function sumPointMiles(points: GpsPoint[]): number {
  return points.reduce((total, point) => total + point.distanceFromPreviousMiles, 0);
}
