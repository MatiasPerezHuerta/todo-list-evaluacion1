import { TestBed } from '@angular/core/testing';
import { AuthService } from './auth.service';
import { CAPACITOR_PREFERENCES, PreferencesPluginAdapter } from './capacitor-adapters';

describe('AuthService', () => {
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
  });

  it('should seed demo account and allow login with hashed verification', async () => {
    const service = TestBed.inject(AuthService);
    const okResult = await service.login('matias.perez@ipss.cl', 'Ipss2026!');

    expect(okResult.ok).toBe(true);
    expect(okResult.session?.email).toBe('matias.perez@ipss.cl');
    expect(await service.isAuthenticated()).toBe(true);

    const wrongResult = await service.login('matias.perez@ipss.cl', 'clave_erronea');
    expect(wrongResult.ok).toBe(false);
  });

  it('should register new user with salted hash (never plaintext) and reject duplicates', async () => {
    const service = TestBed.inject(AuthService);

    const reg1 = await service.register('Usuario Dos', 'usuario2@ipss.cl', 'Segura123');
    expect(reg1.ok).toBe(true);
    expect(reg1.session?.email).toBe('usuario2@ipss.cl');

    const storedUsers = memoryStore.get('ipss_todo_users_v1') ?? '';
    expect(storedUsers).not.toContain('Segura123');

    const duplicate = await service.register('Otro Nombre', 'USUARIO2@ipss.cl', 'OtraClave123');
    expect(duplicate.ok).toBe(false);
  });

  it('should clear active session on logout', async () => {
    const service = TestBed.inject(AuthService);
    await service.login('matias.perez@ipss.cl', 'Ipss2026!');
    expect(service.getCurrentSession()).not.toBeNull();

    await service.logout();
    expect(service.getCurrentSession()).toBeNull();
    expect(await service.isAuthenticated()).toBe(false);
  });
});
