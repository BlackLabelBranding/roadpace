import assert from "node:assert/strict";
import test from "node:test";
import { evaluateGpsSegment } from "./geo.ts";
import type { GpsPoint } from "./types.ts";

const options = { maxAccuracyMeters: 35, minSpeedMph: 5, maxSpeedMph: 95 };

function point(overrides: Partial<GpsPoint> = {}): GpsPoint {
  return {
    id: "point",
    lat: 39.1200,
    lng: -88.5434,
    accuracy: 10,
    speed: null,
    heading: null,
    timestamp: 1_000_000,
    distanceFromPreviousMiles: 0,
    ...overrides
  };
}

test("rejects an inaccurate indoor GPS fix", () => {
  const result = evaluateGpsSegment(point(), point({ lat: 39.122, accuracy: 80, timestamp: 1_010_000 }), options);
  assert.deepEqual(result, { accepted: false, reason: "accuracy" });
});

test("rejects walking speed even when coordinates change", () => {
  const result = evaluateGpsSegment(point(), point({ lat: 39.1201, speed: 1.4, timestamp: 1_010_000 }), options);
  assert.deepEqual(result, { accepted: false, reason: "too-slow" });
});

test("rejects small movement inside the GPS uncertainty envelope", () => {
  const result = evaluateGpsSegment(
    point({ accuracy: 25 }),
    point({ lat: 39.1201, accuracy: 25, speed: 25, timestamp: 1_010_000 }),
    options
  );
  assert.deepEqual(result, { accepted: false, reason: "drift" });
});

test("accepts believable highway travel", () => {
  const result = evaluateGpsSegment(
    point(),
    point({ lat: 39.1218, speed: 27, timestamp: 1_008_000 }),
    options
  );
  assert.equal(result.accepted, true);
  if (result.accepted) {
    assert.ok(result.distanceMiles > 0.1);
    assert.ok(result.speedMph > 60);
  }
});

test("rejects impossible jumps", () => {
  const result = evaluateGpsSegment(point(), point({ lat: 39.13, speed: 30, timestamp: 1_005_000 }), options);
  assert.deepEqual(result, { accepted: false, reason: "too-fast" });
});

test("rejects stale segments after the browser was suspended", () => {
  const result = evaluateGpsSegment(point(), point({ lat: 39.13, speed: 20, timestamp: 1_180_001 }), options);
  assert.deepEqual(result, { accepted: false, reason: "timestamp" });
});
