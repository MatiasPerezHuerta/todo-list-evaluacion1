import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import {
  CameraPluginAdapter,
  CAPACITOR_CAMERA,
  CAPACITOR_GEOLOCATION,
  GeolocationPluginAdapter,
} from './capacitor-adapters';
import { PermissionService } from './permission.service';

describe('PermissionService', () => {
  let service: PermissionService;
  let mockCamera: CameraPluginAdapter;
  let mockGeolocation: GeolocationPluginAdapter;

  beforeEach(() => {
    mockCamera = {
      checkPermissions: vi.fn(),
      requestPermissions: vi.fn(),
      getPhoto: vi.fn(),
    };
    mockGeolocation = {
      checkPermissions: vi.fn(),
      requestPermissions: vi.fn(),
      getCurrentPosition: vi.fn(),
    };

    TestBed.configureTestingModule({
      providers: [
        { provide: CAPACITOR_CAMERA, useValue: mockCamera },
        { provide: CAPACITOR_GEOLOCATION, useValue: mockGeolocation },
      ],
    });
    service = TestBed.inject(PermissionService);
  });

  it('should normalize Capacitor permission states accurately', () => {
    expect(service.normalizeStatus('granted')).toBe('granted');
    expect(service.normalizeStatus('limited')).toBe('granted');
    expect(service.normalizeStatus('denied')).toBe('denied');
    expect(service.normalizeStatus('prompt')).toBe('prompt');
    expect(service.normalizeStatus('prompt-with-rationale')).toBe('prompt');
    expect(service.normalizeStatus(undefined)).toBe('prompt');
  });

  it('should check and request camera permission', async () => {
    vi.mocked(mockCamera.checkPermissions).mockResolvedValue({
      camera: 'prompt',
      photos: 'prompt',
    });
    vi.mocked(mockCamera.requestPermissions).mockResolvedValue({
      camera: 'granted',
      photos: 'granted',
    });

    expect(await service.getCameraPermissionStatus()).toBe('prompt');
    expect(await service.requestCameraPermission()).toBe('granted');
  });

  it('should handle unimplemented web checkPermissions fallback safely', async () => {
    vi.mocked(mockCamera.checkPermissions).mockRejectedValue(new Error('Not implemented on web'));
    vi.mocked(mockCamera.requestPermissions).mockRejectedValue(new Error('Not implemented on web'));

    const status = await service.getCameraPermissionStatus();
    expect(['prompt', 'granted', 'denied']).toContain(status);
    expect(await service.requestCameraPermission()).toBe('granted');
  });

  it('should treat coarseLocation granted as usable location permission', async () => {
    vi.mocked(mockGeolocation.checkPermissions).mockResolvedValue({
      location: 'denied',
      coarseLocation: 'granted',
    });

    expect(await service.getLocationPermissionStatus()).toBe('granted');
  });

  it('should return denied when both fine and coarse location are denied', async () => {
    vi.mocked(mockGeolocation.checkPermissions).mockResolvedValue({
      location: 'denied',
      coarseLocation: 'denied',
    });

    expect(await service.getLocationPermissionStatus()).toBe('denied');
  });
});
