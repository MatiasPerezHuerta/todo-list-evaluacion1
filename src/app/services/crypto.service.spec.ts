import { TestBed } from '@angular/core/testing';
import { CAPACITOR_PREFERENCES, PreferencesPluginAdapter } from './capacitor-adapters';
import { CryptoService } from './crypto.service';

describe('CryptoService (AES-GCM-256 y PBKDF2-SHA256)', () => {
  let service: CryptoService;
  let memoryStore: Map<string, string>;

  beforeEach(() => {
    memoryStore = new Map<string, string>();
    const mockPreferences: PreferencesPluginAdapter = {
      get: async ({ key }) => ({ value: memoryStore.get(key) ?? null }),
      set: async ({ key, value }) => {
        memoryStore.set(key, value);
      },
      remove: async ({ key }) => {
        memoryStore.delete(key);
      },
    };

    TestBed.configureTestingModule({
      providers: [{ provide: CAPACITOR_PREFERENCES, useValue: mockPreferences }],
    });
    service = TestBed.inject(CryptoService);
  });

  it('should encrypt and decrypt sensitive JSON with unique IVs per write', async () => {
    const payload = { secretNote: 'Coordenada confidencial', coords: [-33.45, -70.66] };

    const encryptedA = await service.encryptJson('tasks:u1', payload);
    const encryptedB = await service.encryptJson('tasks:u1', payload);

    expect(encryptedA).not.toBeNull();
    expect(encryptedB).not.toBeNull();
    expect(encryptedA).not.toContain('Coordenada confidencial');
    expect(encryptedA).not.toEqual(encryptedB);

    const parsed = JSON.parse(encryptedA ?? '{}');
    expect(parsed.v).toBe(1);
    expect(parsed.alg).toBe('AES-GCM-256');

    const decrypted = await service.decryptJson('tasks:u1', encryptedA ?? '', null);
    expect(decrypted.needsReencrypt).toBe(false);
    expect(decrypted.data).toEqual(payload);
  });

  it('should detect ciphertext tampering and return fallback safely', async () => {
    const encrypted = await service.encryptJson('tasks:u1', [{ id: '1', title: 'Protegida' }]);
    const envelope = JSON.parse(encrypted ?? '{}');
    const originalCt = String(envelope.ct);
    const flippedChar = originalCt.charAt(0) === 'A' ? 'B' : 'A';
    envelope.ct = `${flippedChar}${originalCt.slice(1)}`;

    const result = await service.decryptJson('tasks:u1', JSON.stringify(envelope), []);
    expect(result.data).toEqual([]);
    expect(result.needsReencrypt).toBe(false);
  });

  it('should read legacy EV2 plaintext JSON and flag needsReencrypt=true', async () => {
    const legacyPlain = JSON.stringify([{ id: 'legacy-1', title: 'Tarea EV2' }]);
    const result = await service.decryptJson('tasks:demo', legacyPlain, []);

    expect(result.needsReencrypt).toBe(true);
    expect(result.data).toEqual([{ id: 'legacy-1', title: 'Tarea EV2' }]);
  });

  it('should derive distinct PBKDF2-SHA256 hashes per salt and verify legacy SHA-256 hashes', async () => {
    const h1 = await service.derivePasswordHash('Ipss2026!', 'salt-a', 1000);
    const h2 = await service.derivePasswordHash('Ipss2026!', 'salt-b', 1000);

    expect(h1.startsWith('pbkdf2$1000$')).toBe(true);
    expect(h1).not.toBe(h2);

    const legacy = await service.deriveLegacySha256Hash('Ipss2026!', 'ipss2026demo01');
    expect(legacy).toMatch(/^[0-9a-f]{64}$/);
  });
});
