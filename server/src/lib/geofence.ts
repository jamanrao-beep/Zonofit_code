export const DEFAULT_GEOFENCE_RADIUS_METERS = 30;
export const MIN_GEOFENCE_RADIUS_METERS = 10;
export const MAX_GEOFENCE_RADIUS_METERS = 200;

export const DEFAULT_GEOFENCE_MAX_ACCURACY_METERS = 35;
export const DEFAULT_GEOFENCE_DWELL_MINUTES = 10;
export const STALE_DWELL_MS = 30 * 60 * 1000;

export function parseGeofenceRadiusOverride(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const num = typeof value === "number" ? value : parseInt(String(value).trim(), 10);
  if (!Number.isFinite(num)) return null;
  return Math.max(MIN_GEOFENCE_RADIUS_METERS, Math.min(MAX_GEOFENCE_RADIUS_METERS, Math.round(num)));
}

export function clampDefaultGeofenceRadius(value: unknown): number {
  const parsed = parseGeofenceRadiusOverride(value);
  return parsed ?? DEFAULT_GEOFENCE_RADIUS_METERS;
}

export function clampMaxAccuracyMeters(value: unknown): number {
  if (value === null || value === undefined || value === "") return DEFAULT_GEOFENCE_MAX_ACCURACY_METERS;
  const num = typeof value === "number" ? value : parseInt(String(value).trim(), 10);
  if (!Number.isFinite(num)) return DEFAULT_GEOFENCE_MAX_ACCURACY_METERS;
  if (num <= 0) return 0; // 0 disables accuracy gate
  return Math.max(10, Math.min(200, Math.round(num)));
}

export function clampDwellMinutes(value: unknown): number {
  if (value === null || value === undefined || value === "") return DEFAULT_GEOFENCE_DWELL_MINUTES;
  const num = typeof value === "number" ? value : parseInt(String(value).trim(), 10);
  if (!Number.isFinite(num)) return DEFAULT_GEOFENCE_DWELL_MINUTES;
  return Math.max(0, Math.min(60, Math.round(num)));
}

export function haversineDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371e3;
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const dPhi = ((lat2 - lat1) * Math.PI) / 180;
  const dLambda = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(dPhi / 2) * Math.sin(dPhi / 2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda / 2) * Math.sin(dLambda / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}

export interface GeofenceCandidate {
  id: string;
  lat: number;
  lng: number;
  geofenceRadiusMeters?: number | null;
}

export function findMatchingGeofenceGym<T extends GeofenceCandidate>(
  lat: number,
  lng: number,
  gyms: T[],
  defaultRadiusMeters: number
): {
  matchedGym: T | null;
  matchedDistanceMeters: number;
  matchedRadiusMeters: number;
  closestGym: T | null;
  closestDistanceMeters: number;
} {
  let closestGym: T | null = null;
  let closestDistance = Infinity;
  let matchedGym: T | null = null;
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

export function isDwellSatisfied(params: {
  dwellMinutes: number;
  firstSeenAt: Date;
  lastSeenAt: Date;
  now: Date;
}): { stale: boolean; satisfied: boolean; elapsedMinutes: number } {
  const { dwellMinutes, firstSeenAt, lastSeenAt, now } = params;
  if (dwellMinutes <= 0) {
    return { stale: false, satisfied: true, elapsedMinutes: 0 };
  }
  const nowMs = now.getTime();
  if (nowMs - lastSeenAt.getTime() > STALE_DWELL_MS) {
    return { stale: true, satisfied: false, elapsedMinutes: 0 };
  }
  const elapsedMs = Math.max(0, nowMs - firstSeenAt.getTime());
  return {
    stale: false,
    satisfied: elapsedMs >= dwellMinutes * 60 * 1000,
    elapsedMinutes: Math.floor(elapsedMs / 60_000),
  };
}
