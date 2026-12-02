/**
 * Pure Factory Geofence & Attendance Policy Helpers
 * Shared across Next.js API routes, React UI, and Node.js unit tests.
 */

const EARTH_RADIUS_METERS = 6371000;

function toRadians(deg) {
  return (deg * Math.PI) / 180;
}

function isPresentCoord(v) {
  return v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
}

export function haversineDistanceMeters(lat1, lng1, lat2, lng2) {
  if (
    !isPresentCoord(lat1) ||
    !isPresentCoord(lng1) ||
    !isPresentCoord(lat2) ||
    !isPresentCoord(lng2)
  ) {
    return null;
  }

  const aLat = Number(lat1);
  const aLng = Number(lng1);
  const bLat = Number(lat2);
  const bLng = Number(lng2);

  const dLat = toRadians(bLat - aLat);
  const dLng = toRadians(bLng - aLng);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);

  const a =
    sinDLat * sinDLat +
    Math.cos(toRadians(aLat)) * Math.cos(toRadians(bLat)) * sinDLng * sinDLng;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_METERS * c);
}

export function getDefaultAttendanceMode({ department, employmentType }) {
  if (department === 'sales_field') return 'gps_selfie_required';
  if (employmentType && employmentType !== 'piece_rate') return 'gps_selfie_required';
  return 'standard';
}

export function evaluateAttendanceGeofence({
  department,
  factoryLat,
  factoryLng,
  radiusMeters = 300,
  gpsLat,
  gpsLng,
}) {
  if (!isPresentCoord(gpsLat) || !isPresentCoord(gpsLng)) {
    return { distanceMeters: null, geofenceStatus: 'no_gps' };
  }

  const distanceMeters = haversineDistanceMeters(factoryLat, factoryLng, gpsLat, gpsLng);

  if (department === 'sales_field') {
    return { distanceMeters, geofenceStatus: 'field_duty' };
  }

  if (distanceMeters === null) {
    return { distanceMeters: null, geofenceStatus: 'no_gps' };
  }

  const allowedRadius = Math.max(50, Number(radiusMeters || 300));
  return {
    distanceMeters,
    geofenceStatus: distanceMeters <= allowedRadius ? 'inside_factory' : 'outside_factory',
  };
}
