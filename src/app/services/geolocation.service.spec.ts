import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { CAPACITOR_GEOLOCATION, GeolocationPluginAdapter } from './capacitor-adapters';
import { GeolocationService } from './geolocation.service';
import { PermissionService } from './permission.service';

describe('GeolocationService', () => {
  let service: GeolocationService;
  let permissionService: PermissionService;
  let mockGeolocation: GeolocationPluginAdapter;

  beforeEach(() => {
    mockGeolocation = {
      checkPermissions: vi.fn(),
      requestPermissions: vi.fn(),
      getCurrentPosition: vi.fn(),
    };

    TestBed.configureTestingModule({
      providers: [{ provide: CAPACITOR_GEOLOCATION, useValue: mockGeolocation }],
    });
    service = TestBed.inject(GeolocationService);
    permissionService = TestBed.inject(PermissionService);
  });

  it('should capture, normalize and classify valid GPS coordinates', async () => {
    vi.spyOn(permissionService, 'getLocationPermissionStatus').mockResolvedValue('granted');
    vi.mocked(mockGeolocation.getCurrentPosition).mockResolvedValue({
      timestamp: 1732210000000,
      coords: {
        latitude: -33.4488897,
        longitude: -70.6692654,
        accuracy: 12.4,
        altitude: null,
        altitudeAccuracy: null,
        heading: null,
        speed: null,
        magneticHeading: null,
        trueHeading: null,
        headingAccuracy: null,
        course: null,
      },
    });

    const result = await service.captureCurrentLocation();

    expect(result.ok).toBe(true);
    expect(result.quality).toBe('high');
    expect(service.classifyAccuracy(15)).toBe('high');
    expect(service.classifyAccuracy(60)).toBe('medium');
    expect(service.classifyAccuracy(180)).toBe('low');
    expect(service.getAccuracyLabel(12)).toBe('Alta (±12 m)');
    expect(service.getAccuracyLabel(60)).toBe('Media (±60 m)');
    expect(service.getAccuracyLabel(180)).toBe('Baja (±180 m)');
    expect(result.location).toEqual({
      latitude: -33.44889,
      longitude: -70.669265,
      accuracy: 12,
      capturedAt: new Date(1732210000000).toISOString(),
      source: 'gps',
    });
  });

  it('should block GPS query and return PERMISSION_DENIED when denied', async () => {
    vi.spyOn(permissionService, 'getLocationPermissionStatus').mockResolvedValue('prompt');
    vi.spyOn(permissionService, 'requestLocationPermission').mockResolvedValue('denied');

    const result = await service.captureCurrentLocation();

    expect(result.ok).toBe(false);
    expect(result.errorCode).toBe('PERMISSION_DENIED');
    expect(mockGeolocation.getCurrentPosition).not.toHaveBeenCalled();
  });

  it('should reject out-of-range or NaN coordinates to guarantee data precision', async () => {
    vi.spyOn(permissionService, 'getLocationPermissionStatus').mockResolvedValue('granted');
    vi.mocked(mockGeolocation.getCurrentPosition).mockResolvedValue({
      timestamp: Date.now(),
      coords: {
        latitude: 125.5,
        longitude: -70.66,
        accuracy: 10,
        altitude: null,
        altitudeAccuracy: null,
        heading: null,
        speed: null,
        magneticHeading: null,
        trueHeading: null,
        headingAccuracy: null,
        course: null,
      },
    });

    const result = await service.captureCurrentLocation();

    expect(result.ok).toBe(false);
    expect(result.errorCode).toBe('INVALID_DATA');
    expect(service.areCoordinatesValid(Number.NaN, -70, 5)).toBe(false);
    expect(service.areCoordinatesValid(-33, -181, 5)).toBe(false);
    expect(service.areCoordinatesValid(-33, -70, -1)).toBe(false);
  });

  it('should map GPS timeout errors gracefully', async () => {
    vi.spyOn(permissionService, 'getLocationPermissionStatus').mockResolvedValue('granted');
    vi.mocked(mockGeolocation.getCurrentPosition).mockRejectedValue({
      code: 3,
      message: 'Location request timeout',
    });

    const result = await service.captureCurrentLocation();

    expect(result.ok).toBe(false);
    expect(result.errorCode).toBe('TIMEOUT');
  });
});
