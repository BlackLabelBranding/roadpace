import assert from "node:assert/strict";
import test from "node:test";
import { loadSettings, loadTrips, saveTrips } from "./storage.ts";
import type { CompletedTrip } from "./types.ts";

class MemoryStorage implements Storage {
  private values = new Map<string, string>();
  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  key(index: number) { return Array.from(this.values.keys())[index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

const trip: CompletedTrip = {
  id: "trip_1",
  source: "gps",
  startedAt: 1,
  endedAt: 2,
  miles: 100,
  gross: 80,
  durationMs: 1,
  points: [{
    id: "point_1",
    lat: 39,
    lng: -88,
    accuracy: 10,
    speed: 25,
    heading: 90,
    timestamp: 1,
    distanceFromPreviousMiles: 0
  }]
};

test("completed trips persist as compact records and load again", () => {
  const localStorage = new MemoryStorage();
  Object.assign(globalThis, { window: { localStorage } });

  assert.equal(saveTrips([trip]), true);
  assert.deepEqual(loadTrips(), [{ ...trip, gpsPointCount: 1, points: [] }]);
});

test("storage failures are reported instead of crashing", () => {
  const localStorage = new MemoryStorage();
  localStorage.setItem = () => { throw new Error("quota exceeded"); };
  Object.assign(globalThis, { window: { localStorage } });

  assert.equal(saveTrips([trip]), false);
});

test("legacy loose GPS settings migrate to driving-grade defaults", () => {
  const localStorage = new MemoryStorage();
  localStorage.setItem("roadpace.settings.v1", JSON.stringify({ payPerMile: 0.9, maxAccuracyMeters: 200 }));
  Object.assign(globalThis, { window: { localStorage } });

  const settings = loadSettings();
  assert.equal(settings.payPerMile, 0.9);
  assert.equal(settings.maxAccuracyMeters, 35);
  assert.equal(settings.minSpeedMph, 5);
});
