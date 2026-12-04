export declare const DEFAULT_GEOFENCE_RADIUS_METERS = 30;
export declare const MIN_GEOFENCE_RADIUS_METERS = 10;
export declare const MAX_GEOFENCE_RADIUS_METERS = 200;
export declare const DEFAULT_GEOFENCE_MAX_ACCURACY_METERS = 35;
export declare const DEFAULT_GEOFENCE_DWELL_MINUTES = 10;
export declare const STALE_DWELL_MS: number;
export declare function parseGeofenceRadiusOverride(value: unknown): number | null;
export declare function clampDefaultGeofenceRadius(value: unknown): number;
export declare function clampMaxAccuracyMeters(value: unknown): number;
export declare function clampDwellMinutes(value: unknown): number;
export declare function haversineDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number;
export interface GeofenceCandidate {
    id: string;
    lat: number;
    lng: number;
    geofenceRadiusMeters?: number | null;
}
export declare function findMatchingGeofenceGym<T extends GeofenceCandidate>(lat: number, lng: number, gyms: T[], defaultRadiusMeters: number): {
    matchedGym: T | null;
    matchedDistanceMeters: number;
    matchedRadiusMeters: number;
    closestGym: T | null;
    closestDistanceMeters: number;
};
export declare function isDwellSatisfied(params: {
    dwellMinutes: number;
    firstSeenAt: Date;
    lastSeenAt: Date;
    now: Date;
}): {
    stale: boolean;
    satisfied: boolean;
    elapsedMinutes: number;
};
//# sourceMappingURL=geofence.d.ts.map