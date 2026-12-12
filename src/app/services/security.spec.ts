import { TestBed } from '@angular/core/testing';
import { RouterModule } from '@angular/router';
import { AlertController, provideIonicAngular, ToastController } from '@ionic/angular';
import { vi } from 'vitest';
import { HomePageModule } from '../home/home.module';
import { HomePage } from '../home/home.page';
import { AuthService } from './auth.service';
import { CAPACITOR_PREFERENCES, PreferencesPluginAdapter } from './capacitor-adapters';
import { TaskService } from './task.service';

describe('Auditoría de Seguridad Automatizada (EV3)', () => {
  let memoryStore: Map<string, string>;
  let authService: AuthService;
  let taskService: TaskService;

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
      imports: [HomePageModule, RouterModule.forRoot([])],
      providers: [
        provideIonicAngular(),
        { provide: CAPACITOR_PREFERENCES, useValue: mockPreferences },
      ],
    });
    authService = TestBed.inject(AuthService);
    taskService = TestBed.inject(TaskService);
  });

  it('should store user accounts, active session and tasks encrypted without plaintext leakage', async () => {
    const reg = await authService.register('Auditor IPSS', 'auditor@ipss.cl', 'ClaveSegura2026');
    expect(reg.ok).toBe(true);
    await taskService.refreshTasks();

    await taskService.addTask({
      title: 'Credencial Confidencial Bodega',
      description: 'Código secreto interno 9988',
      location: {
        latitude: -33.44889,
        longitude: -70.669265,
        accuracy: 10,
        capturedAt: '2026-12-06T12:00:00.000Z',
        source: 'gps',
      },
    });

    const rawUsers = memoryStore.get('ipss_todo_users_v1') ?? '';
    const rawSession = memoryStore.get('ipss_todo_session_v1') ?? '';
    const rawTasks = memoryStore.get(`ipss_todo_tasks_v2_${reg.session?.userId}`) ?? '';

    expect(rawUsers).toContain('AES-GCM-256');
    expect(rawUsers).not.toContain('auditor@ipss.cl');
    expect(rawUsers).not.toContain('ClaveSegura2026');

    expect(rawSession).toContain('AES-GCM-256');
    expect(rawSession).not.toContain('auditor@ipss.cl');

    expect(rawTasks).toContain('AES-GCM-256');
    expect(rawTasks).not.toContain('Credencial Confidencial Bodega');
    expect(rawTasks).not.toContain('-33.44889');
  });

  it('should enforce deterministic brute-force lockout after 5 failed login attempts', async () => {
    await authService.register('Usuario Protegido', 'protegido@ipss.cl', 'ClaveReal123');
    await authService.logout();

    let t = 1_000_000;
    for (let attempt = 1; attempt <= 4; attempt++) {
      const res = await authService.login('protegido@ipss.cl', 'incorrecta', t);
      expect(res.ok).toBe(false);
      expect(authService.getRemainingLockoutSeconds('protegido@ipss.cl', t)).toBe(0);
    }

    const fifth = await authService.login('protegido@ipss.cl', 'incorrecta', t);
    expect(fifth.ok).toBe(false);
    expect(fifth.message).toContain('Demasiados intentos');
    expect(authService.getRemainingLockoutSeconds('protegido@ipss.cl', t)).toBe(30);

    // Incluso con la clave correcta debe bloquear mientras siga dentro de la ventana de 30s
    const blockedValid = await authService.login('protegido@ipss.cl', 'ClaveReal123', t + 10_000);
    expect(blockedValid.ok).toBe(false);

    // Tras expirar el bloqueo (t + 31s), el acceso válido vuelve a permitirse
    const recovered = await authService.login('protegido@ipss.cl', 'ClaveReal123', t + 31_000);
    expect(recovered.ok).toBe(true);
  });

  it('should prevent cross-user task modification (broken object level authorization)', async () => {
    const userA = await authService.register('Usuario A', 'usera@ipss.cl', 'ClaveA123');
    await taskService.refreshTasks();
    const taskA = await taskService.addTask({ title: 'Tarea privada A', description: 'Solo A' });
    expect(taskA).not.toBeNull();

    await authService.logout();
    await authService.register('Usuario B', 'userb@ipss.cl', 'ClaveB123');
    await taskService.refreshTasks();

    if (!taskA || !userA.session) {
      return;
    }

    const hijackAttempt = await taskService.updateTask({
      ...taskA,
      title: 'Modificada por B',
    });
    expect(hijackAttempt).toBe(false);
  });

  it('should neutralize Stored XSS payloads inside AlertController delete confirmation', async () => {
    const fixture = TestBed.createComponent(HomePage);
    const home = fixture.componentInstance;
    const alertCtrl = TestBed.inject(AlertController);
    const toastCtrl = TestBed.inject(ToastController);
    vi.spyOn(toastCtrl, 'create').mockResolvedValue({
      present: async () => undefined,
    } as unknown as HTMLIonToastElement);
    const createSpy = vi.spyOn(alertCtrl, 'create').mockResolvedValue({
      present: async () => undefined,
    } as unknown as HTMLIonAlertElement);

    await home.confirmDelete({
      id: 'xss-1',
      userId: 'u1',
      title: '<script>alert("xss")</script>',
      description: 'payload',
      completed: false,
      createdAt: new Date().toISOString(),
    });

    const alertConfig = createSpy.mock.calls[0]?.[0];
    expect(alertConfig?.message).not.toContain('<script>');
    expect(alertConfig?.message).toContain('&lt;script&gt;');
  });
});
