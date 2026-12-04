const test = require("node:test");
const assert = require("node:assert/strict");

const {
  DEFAULT_GEOFENCE_RADIUS_METERS,
  clampDefaultGeofenceRadius,
  parseGeofenceRadiusOverride,
  clampMaxAccuracyMeters,
  clampDwellMinutes,
  findMatchingGeofenceGym,
  isDwellSatisfied,
} = require("../dist/lib/geofence");

test("geofence radius defaults to 30m and clamps custom overrides to 10m–200m", () => {
  assert.equal(DEFAULT_GEOFENCE_RADIUS_METERS, 30);
  assert.equal(clampDefaultGeofenceRadius(undefined), 30);
  assert.equal(clampDefaultGeofenceRadius(3), 10);
  assert.equal(clampDefaultGeofenceRadius(500), 200);
  assert.equal(parseGeofenceRadiusOverride(""), null);
  assert.equal(parseGeofenceRadiusOverride(null), null);
  assert.equal(parseGeofenceRadiusOverride("25"), 25);
});

test("accuracy & dwell clamping honor defaults and bounds", () => {
  assert.equal(clampMaxAccuracyMeters(undefined), 35);
  assert.equal(clampMaxAccuracyMeters(0), 0);
  assert.equal(clampMaxAccuracyMeters(5), 10);
  assert.equal(clampDwellMinutes(undefined), 10);
  assert.equal(clampDwellMinutes(0), 0);
  assert.equal(clampDwellMinutes(120), 60);
});

test("findMatchingGeofenceGym respects 30m default and per-gym override", () => {
  const gyms = [
    { id: "g1", lat: 24.5854, lng: 73.7125, geofenceRadiusMeters: null },
    { id: "g2", lat: 24.59, lng: 73.72, geofenceRadiusMeters: 60 },
  ];

  // ~50m north of g1 (outside 30m default!)
  const outsideG1 = findMatchingGeofenceGym(24.58585, 73.7125, gyms, 30);
  assert.equal(outsideG1.matchedGym, null);
  assert.equal(outsideG1.closestGym.id, "g1");

  // ~18m north of g1 (inside 30m default!)
  const insideG1 = findMatchingGeofenceGym(24.58556, 73.7125, gyms, 30);
  assert.equal(insideG1.matchedGym.id, "g1");
  assert.equal(insideG1.matchedRadiusMeters, 30);

  // ~45m north of g2 (inside g2's 60m override!)
  const insideG2 = findMatchingGeofenceGym(24.5904, 73.72, gyms, 30);
  assert.equal(insideG2.matchedGym.id, "g2");
  assert.equal(insideG2.matchedRadiusMeters, 60);
});

test("isDwellSatisfied requires sustained stay and resets stale dwells", () => {
  const t0 = new Date("2026-12-04T10:00:00.000Z");
  const t5 = new Date("2026-12-04T10:05:00.000Z");
  const t11 = new Date("2026-12-04T10:11:00.000Z");
  const t60 = new Date("2026-12-04T11:00:00.000Z");

  assert.deepEqual(
    isDwellSatisfied({ dwellMinutes: 10, firstSeenAt: t0, lastSeenAt: t0, now: t5 }),
    { stale: false, satisfied: false, elapsedMinutes: 5 }
  );
  assert.deepEqual(
    isDwellSatisfied({ dwellMinutes: 10, firstSeenAt: t0, lastSeenAt: t5, now: t11 }),
    { stale: false, satisfied: true, elapsedMinutes: 11 }
  );
  assert.deepEqual(
    isDwellSatisfied({ dwellMinutes: 10, firstSeenAt: t0, lastSeenAt: t5, now: t60 }),
    { stale: true, satisfied: false, elapsedMinutes: 0 }
  );
});
