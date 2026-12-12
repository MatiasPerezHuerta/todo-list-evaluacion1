import { TestBed } from '@angular/core/testing';
import { AuthService } from './auth.service';
import { CAPACITOR_PREFERENCES, PreferencesPluginAdapter } from './capacitor-adapters';
import { TaskService } from './task.service';

const SAMPLE_PHOTO = {
  dataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA==',
  format: 'jpeg',
  capturedAt: '2026-11-21T16:00:00.000Z',
  sizeBytes: 1200,
};

const SAMPLE_LOCATION = {
  latitude: -33.44889,
  longitude: -70.669265,
  accuracy: 15,
  capturedAt: '2026-11-21T16:00:00.000Z',
  source: 'gps' as const,
};

describe('TaskService (Integración multiusuario y periféricos)', () => {
  let memoryStore: Map<string, string>;
  let authService: AuthService;
  let taskService: TaskService;

  beforeEach(() => {
    memoryStore = new Map<string, string>();
    localStorage.clear();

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
    authService = TestBed.inject(AuthService);
    taskService = TestBed.inject(TaskService);
  });

  it('should isolate tasks strictly between different authenticated users', async () => {
    await authService.register('Usuario Uno', 'u1@ipss.cl', 'Clave123');
    await taskService.refreshTasks();

    const created = await taskService.addTask({
      title: 'Inspección terreno usuario 1',
      description: 'Con foto y GPS',
      photo: SAMPLE_PHOTO,
      location: SAMPLE_LOCATION,
    });

    expect(created).not.toBeNull();
    expect(taskService.getTasks().length).toBe(1);
    expect(taskService.getTasks()[0].photo?.format).toBe('jpeg');
    expect(taskService.getTasks()[0].location?.latitude).toBe(-33.44889);

    await authService.logout();
    expect(taskService.getTasks().length).toBe(0);

    await authService.register('Usuario Dos', 'u2@ipss.cl', 'Clave456');
    await taskService.refreshTasks();
    expect(taskService.getTasks().length).toBe(0);

    await authService.login('u1@ipss.cl', 'Clave123');
    await taskService.refreshTasks();
    expect(taskService.getTasks().length).toBe(1);
    expect(taskService.getTasks()[0].title).toBe('Inspección terreno usuario 1');
  });

  it('should sanitize invalid coordinates/images when loading corrupted storage', async () => {
    const reg = await authService.register('Usuario Tres', 'u3@ipss.cl', 'Clave789');
    await taskService.refreshTasks();
    const userId = reg.session?.userId ?? '';

    memoryStore.set(
      `ipss_todo_tasks_v2_${userId}`,
      JSON.stringify([
        {
          id: 't1',
          userId,
          title: '  Tarea válida con adjuntos corruptos  ',
          description: 'Descripción',
          completed: false,
          createdAt: '2026-11-21T16:00:00.000Z',
          photo: { dataUrl: 'javascript:alert(1)', format: 'png', capturedAt: '', sizeBytes: 10 },
          location: { latitude: 999, longitude: -70, accuracy: 5, capturedAt: '', source: 'gps' },
        },
      ])
    );

    await taskService.refreshTasks();
    const loaded = taskService.getTasks();
    expect(loaded.length).toBe(1);
    expect(loaded[0].title).toBe('Tarea válida con adjuntos corruptos');
    expect(loaded[0].photo).toBeUndefined();
    expect(loaded[0].location).toBeUndefined();
  });

  it('should support toggleComplete, updateTask and deleteTask', async () => {
    await authService.register('Usuario Cuatro', 'u4@ipss.cl', 'Clave999');
    await taskService.refreshTasks();

    const task = await taskService.addTask({
      title: 'Revisar rack',
      description: 'Sala TI',
    });
    expect(task).not.toBeNull();

    if (!task) {
      return;
    }

    await taskService.toggleComplete(task.id);
    expect(taskService.getTasks()[0].completed).toBe(true);

    await taskService.updateTask({
      ...taskService.getTasks()[0],
      title: 'Revisar rack actualizado',
      location: SAMPLE_LOCATION,
    });
    expect(taskService.getTasks()[0].title).toBe('Revisar rack actualizado');
    expect(taskService.getTasks()[0].location?.accuracy).toBe(15);

    await taskService.deleteTask(task.id);
    expect(taskService.getTasks().length).toBe(0);
  });

  it('should migrate legacy EV1 tasks once for demo user and keep empty state after clearAllTasks', async () => {
    localStorage.setItem(
      'ciisa_todo_tasks',
      JSON.stringify([
        {
          id: 'ev1-1',
          title: 'Tarea heredada EV1',
          description: 'Migración automática',
          completed: true,
          createdAt: '2026-11-01T12:00:00.000Z',
        },
      ])
    );

    await authService.login('matias.perez@ipss.cl', 'Ipss2026!');
    await taskService.refreshTasks();
    expect(taskService.getTasks().length).toBe(1);
    expect(taskService.getTasks()[0].title).toBe('Tarea heredada EV1');

    await taskService.clearAllTasks();
    expect(taskService.getTasks().length).toBe(0);

    await taskService.refreshTasks();
    expect(taskService.getTasks().length).toBe(0);
  });
});
