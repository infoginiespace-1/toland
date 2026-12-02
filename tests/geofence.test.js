import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  haversineDistanceMeters,
  getDefaultAttendanceMode,
  evaluateAttendanceGeofence,
} from '../apps/web/src/lib/geofence.mjs';

describe('Factory Geofence & Attendance Policy Suite', () => {
  test('haversineDistanceMeters accurately calculates zero distance and known meter deltas', () => {
    assert.equal(haversineDistanceMeters(25.1982, 85.5236, 25.1982, 85.5236), 0);
    // ~111m per 0.001 degree latitude
    const d = haversineDistanceMeters(25.1982, 85.5236, 25.1992, 85.5236);
    assert.ok(d !== null && d >= 105 && d <= 120, `Expected ~111m, got ${d}`);
    assert.equal(haversineDistanceMeters(null, 85.5, 25.2, 85.5), null);
  });

  test('getDefaultAttendanceMode enforces gps_selfie_required for field/salaried and standard for piece_rate karigars', () => {
    assert.equal(
      getDefaultAttendanceMode({ department: 'sales_field', employmentType: 'monthly_salary' }),
      'gps_selfie_required'
    );
    assert.equal(
      getDefaultAttendanceMode({ department: 'accounts', employmentType: 'monthly_salary' }),
      'gps_selfie_required'
    );
    assert.equal(
      getDefaultAttendanceMode({ department: 'stitching', employmentType: 'piece_rate' }),
      'standard'
    );
  });

  test('evaluateAttendanceGeofence detects inside_factory, outside_factory, field_duty, and no_gps', () => {
    const inside = evaluateAttendanceGeofence({
      department: 'qc',
      factoryLat: 25.1982,
      factoryLng: 85.5236,
      radiusMeters: 300,
      gpsLat: 25.199,
      gpsLng: 85.5236,
    });
    assert.equal(inside.geofenceStatus, 'inside_factory');
    assert.ok(inside.distanceMeters !== null && inside.distanceMeters <= 300);

    const outside = evaluateAttendanceGeofence({
      department: 'warehouse_dispatch',
      factoryLat: 25.1982,
      factoryLng: 85.5236,
      radiusMeters: 300,
      gpsLat: 25.25,
      gpsLng: 85.55,
    });
    assert.equal(outside.geofenceStatus, 'outside_factory');
    assert.ok(outside.distanceMeters !== null && outside.distanceMeters > 300);

    const field = evaluateAttendanceGeofence({
      department: 'sales_field',
      factoryLat: 25.1982,
      factoryLng: 85.5236,
      radiusMeters: 300,
      gpsLat: 25.5941,
      gpsLng: 85.1376,
    });
    assert.equal(field.geofenceStatus, 'field_duty');

    const missing = evaluateAttendanceGeofence({
      department: 'qc',
      factoryLat: 25.1982,
      factoryLng: 85.5236,
      gpsLat: null,
      gpsLng: null,
    });
    assert.equal(missing.geofenceStatus, 'no_gps');
    assert.equal(missing.distanceMeters, null);
  });
});
