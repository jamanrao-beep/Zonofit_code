"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.STALE_DWELL_MS = exports.DEFAULT_GEOFENCE_DWELL_MINUTES = exports.DEFAULT_GEOFENCE_MAX_ACCURACY_METERS = exports.MAX_GEOFENCE_RADIUS_METERS = exports.MIN_GEOFENCE_RADIUS_METERS = exports.DEFAULT_GEOFENCE_RADIUS_METERS = void 0;
exports.parseGeofenceRadiusOverride = parseGeofenceRadiusOverride;
exports.clampDefaultGeofenceRadius = clampDefaultGeofenceRadius;
exports.clampMaxAccuracyMeters = clampMaxAccuracyMeters;
exports.clampDwellMinutes = clampDwellMinutes;
exports.haversineDistanceMeters = haversineDistanceMeters;
exports.findMatchingGeofenceGym = findMatchingGeofenceGym;
exports.isDwellSatisfied = isDwellSatisfied;
exports.DEFAULT_GEOFENCE_RADIUS_METERS = 30;
exports.MIN_GEOFENCE_RADIUS_METERS = 10;
exports.MAX_GEOFENCE_RADIUS_METERS = 200;
exports.DEFAULT_GEOFENCE_MAX_ACCURACY_METERS = 35;
exports.DEFAULT_GEOFENCE_DWELL_MINUTES = 10;
exports.STALE_DWELL_MS = 30 * 60 * 1000;
function parseGeofenceRadiusOverride(value) {
    if (value === null || value === undefined || value === "")
        return null;
    const num = typeof value === "number" ? value : parseInt(String(value).trim(), 10);
    if (!Number.isFinite(num))
        return null;
    return Math.max(exports.MIN_GEOFENCE_RADIUS_METERS, Math.min(exports.MAX_GEOFENCE_RADIUS_METERS, Math.round(num)));
}
function clampDefaultGeofenceRadius(value) {
    const parsed = parseGeofenceRadiusOverride(value);
    return parsed ?? exports.DEFAULT_GEOFENCE_RADIUS_METERS;
}
function clampMaxAccuracyMeters(value) {
    if (value === null || value === undefined || value === "")
        return exports.DEFAULT_GEOFENCE_MAX_ACCURACY_METERS;
    const num = typeof value === "number" ? value : parseInt(String(value).trim(), 10);
    if (!Number.isFinite(num))
        return exports.DEFAULT_GEOFENCE_MAX_ACCURACY_METERS;
    if (num <= 0)
        return 0; // 0 disables accuracy gate
    return Math.max(10, Math.min(200, Math.round(num)));
}
function clampDwellMinutes(value) {
    if (value === null || value === undefined || value === "")
        return exports.DEFAULT_GEOFENCE_DWELL_MINUTES;
    const num = typeof value === "number" ? value : parseInt(String(value).trim(), 10);
    if (!Number.isFinite(num))
        return exports.DEFAULT_GEOFENCE_DWELL_MINUTES;
    return Math.max(0, Math.min(60, Math.round(num)));
}
function haversineDistanceMeters(lat1, lon1, lat2, lon2) {
    const R = 6371e3;
    const phi1 = (lat1 * Math.PI) / 180;
    const phi2 = (lat2 * Math.PI) / 180;
    const dPhi = ((lat2 - lat1) * Math.PI) / 180;
    const dLambda = ((lon2 - lon1) * Math.PI) / 180;
    const a = Math.sin(dPhi / 2) * Math.sin(dPhi / 2) +
        Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda / 2) * Math.sin(dLambda / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
}
function findMatchingGeofenceGym(lat, lng, gyms, defaultRadiusMeters) {
    let closestGym = null;
    let closestDistance = Infinity;
    let matchedGym = null;
    let matchedDistance = Infinity;
    let matchedRadius = defaultRadiusMeters;
    for (const gym of gyms) {
        const dist = haversineDistanceMeters(lat, lng, gym.lat, gym.lng);
        if (dist < closestDistance) {
            closestDistance = dist;
            closestGym = gym;
        }
        const radius = gym.geofenceRadiusMeters ?? defaultRadiusMeters;
        if (dist <= radius && dist < matchedDistance) {
            matchedDistance = dist;
            matchedGym = gym;
            matchedRadius = radius;
        }
    }
    return {
        matchedGym,
        matchedDistanceMeters: matchedDistance,
        matchedRadiusMeters: matchedRadius,
        closestGym,
        closestDistanceMeters: closestDistance,
    };
}
function isDwellSatisfied(params) {
    const { dwellMinutes, firstSeenAt, lastSeenAt, now } = params;
    if (dwellMinutes <= 0) {
        return { stale: false, satisfied: true, elapsedMinutes: 0 };
    }
    const nowMs = now.getTime();
    if (nowMs - lastSeenAt.getTime() > exports.STALE_DWELL_MS) {
        return { stale: true, satisfied: false, elapsedMinutes: 0 };
    }
    const elapsedMs = Math.max(0, nowMs - firstSeenAt.getTime());
    return {
        stale: false,
        satisfied: elapsedMs >= dwellMinutes * 60 * 1000,
        elapsedMinutes: Math.floor(elapsedMs / 60_000),
    };
}
//# sourceMappingURL=geofence.js.map