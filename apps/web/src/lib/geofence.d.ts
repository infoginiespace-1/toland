export function haversineDistanceMeters(
  lat1: number | string | null | undefined,
  lng1: number | string | null | undefined,
  lat2: number | string | null | undefined,
  lng2: number | string | null | undefined
): number | null;

export function getDefaultAttendanceMode(params: {
  department?: string | null;
  employmentType?: string | null;
}): 'standard' | 'gps_selfie_required' | 'geofence_required';

export function evaluateAttendanceGeofence(params: {
  department?: string | null;
  factoryLat?: number | string | null;
  factoryLng?: number | string | null;
  radiusMeters?: number | string | null;
  gpsLat?: number | string | null;
  gpsLng?: number | string | null;
}): {
  distanceMeters: number | null;
  geofenceStatus: 'inside_factory' | 'outside_factory' | 'field_duty' | 'no_gps';
};
