import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { CameraService } from './camera.service';
import { CameraPluginAdapter, CAPACITOR_CAMERA } from './capacitor-adapters';
import { PermissionService } from './permission.service';

const SAMPLE_JPEG_DATA_URL = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA==';

describe('CameraService', () => {
  let service: CameraService;
  let permissionService: PermissionService;
  let mockCamera: CameraPluginAdapter;

  beforeEach(() => {
    mockCamera = {
      checkPermissions: vi.fn(),
      requestPermissions: vi.fn(),
      getPhoto: vi.fn(),
    };

    TestBed.configureTestingModule({
      providers: [{ provide: CAPACITOR_CAMERA, useValue: mockCamera }],
    });
    service = TestBed.inject(CameraService);
    permissionService = TestBed.inject(PermissionService);
  });

  it('should capture and validate a photo when camera permission is granted', async () => {
    vi.spyOn(permissionService, 'getCameraPermissionStatus').mockResolvedValue('granted');
    vi.mocked(mockCamera.getPhoto).mockResolvedValue({
      dataUrl: SAMPLE_JPEG_DATA_URL,
      format: 'jpeg',
      saved: false,
    });

    const result = await service.captureTaskPhoto();

    expect(result.ok).toBe(true);
    expect(result.photo).toBeDefined();
    expect(result.photo?.format).toBe('jpeg');
    expect(result.photo?.dataUrl).toBe(SAMPLE_JPEG_DATA_URL);
    expect(result.photo?.sizeBytes).toBeGreaterThan(0);
  });

  it('should request permission incrementally when status is prompt and capture upon approval', async () => {
    vi.spyOn(permissionService, 'getCameraPermissionStatus').mockResolvedValue('prompt');
    const requestSpy = vi.spyOn(permissionService, 'requestCameraPermission').mockResolvedValue('granted');
    vi.mocked(mockCamera.getPhoto).mockResolvedValue({
      dataUrl: SAMPLE_JPEG_DATA_URL,
      format: 'jpeg',
      saved: false,
    });

    const result = await service.captureTaskPhoto();

    expect(requestSpy).toHaveBeenCalledTimes(1);
    expect(result.ok).toBe(true);
  });

  it('should abort capture and return PERMISSION_DENIED when permission is denied', async () => {
    vi.spyOn(permissionService, 'getCameraPermissionStatus').mockResolvedValue('denied');

    const result = await service.captureTaskPhoto();

    expect(result.ok).toBe(false);
    expect(result.errorCode).toBe('PERMISSION_DENIED');
    expect(mockCamera.getPhoto).not.toHaveBeenCalled();
  });

  it('should map user cancellation without throwing errors', async () => {
    vi.spyOn(permissionService, 'getCameraPermissionStatus').mockResolvedValue('granted');
    vi.mocked(mockCamera.getPhoto).mockRejectedValue(new Error('User cancelled photos app'));

    const result = await service.captureTaskPhoto();

    expect(result.ok).toBe(false);
    expect(result.errorCode).toBe('CANCELLED');
  });

  it('should reject invalid or non-image DataURL payloads', async () => {
    vi.spyOn(permissionService, 'getCameraPermissionStatus').mockResolvedValue('granted');
    vi.mocked(mockCamera.getPhoto).mockResolvedValue({
      dataUrl: 'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==',
      format: 'html',
      saved: false,
    });

    const result = await service.captureTaskPhoto();

    expect(result.ok).toBe(false);
    expect(result.errorCode).toBe('INVALID_DATA');
  });

  it('should handle rejected prompt permission, hardware errors and format sizes cleanly', async () => {
    vi.spyOn(permissionService, 'getCameraPermissionStatus').mockResolvedValueOnce('prompt');
    vi.spyOn(permissionService, 'requestCameraPermission').mockResolvedValueOnce('denied');
    const deniedPrompt = await service.captureTaskPhoto();
    expect(deniedPrompt.ok).toBe(false);
    expect(deniedPrompt.errorCode).toBe('PERMISSION_DENIED');

    vi.spyOn(permissionService, 'getCameraPermissionStatus').mockResolvedValueOnce('granted');
    vi.mocked(mockCamera.getPhoto).mockRejectedValueOnce(new Error('Camera hardware unavailable'));
    const unavailable = await service.captureTaskPhoto();
    expect(unavailable.ok).toBe(false);
    expect(unavailable.errorCode).toBe('UNAVAILABLE');

    expect(service.formatPhotoSize(0)).toBe('0 KB');
    expect(service.formatPhotoSize(512)).toBe('512 B');
    expect(service.formatPhotoSize(2048)).toBe('2 KB');
  });
});
