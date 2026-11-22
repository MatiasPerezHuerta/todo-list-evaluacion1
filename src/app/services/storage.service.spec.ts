import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { CAPACITOR_PREFERENCES, PreferencesPluginAdapter } from './capacitor-adapters';
import { StorageService } from './storage.service';

describe('StorageService', () => {
  let service: StorageService;
  let mockPreferences: PreferencesPluginAdapter;

  beforeEach(() => {
    mockPreferences = {
      get: vi.fn(),
      set: vi.fn(),
      remove: vi.fn(),
    };

    TestBed.configureTestingModule({
      providers: [{ provide: CAPACITOR_PREFERENCES, useValue: mockPreferences }],
    });
    service = TestBed.inject(StorageService);
  });

  it('should read and parse valid JSON from Capacitor Preferences', async () => {
    vi.mocked(mockPreferences.get).mockResolvedValue({ value: '{"count":3}' });

    const data = await service.getJson('test_key', { count: 0 });
    expect(data).toEqual({ count: 3 });
  });

  it('should return fallback when stored JSON is corrupted', async () => {
    vi.mocked(mockPreferences.get).mockResolvedValue({ value: '{broken-json' });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const data = await service.getJson('bad_key', ['default']);
    expect(data).toEqual(['default']);
  });

  it('should return false without throwing when Preferences.set fails (quota/error)', async () => {
    vi.mocked(mockPreferences.set).mockRejectedValue(new Error('QuotaExceededError'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const saved = await service.setJson('quota_key', { ok: true });
    expect(saved).toBe(false);
  });

  it('should call Preferences.remove safely', async () => {
    vi.mocked(mockPreferences.remove).mockResolvedValue();

    await service.remove('obsolete_key');
    expect(mockPreferences.remove).toHaveBeenCalledWith({ key: 'obsolete_key' });
  });
});
