import { inject, Injectable, OnDestroy } from '@angular/core';
import { BehaviorSubject, Observable, Subscription } from 'rxjs';
import { Task, TaskLocation, TaskPhoto } from '../models/task.model';
import { AuthService } from './auth.service';
import { DiagnosticsService } from './diagnostics.service';
import { StorageService } from './storage.service';

const STORAGE_PREFIX = 'ipss_todo_tasks_v2_';
const LEGACY_EV1_STORAGE_KEY = 'ciisa_todo_tasks';
const MIGRATION_FLAG_KEY = 'ipss_todo_migrated_ev1_v1';
const VALID_DATA_URL_REGEX = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i;

export interface CreateTaskInput {
  title: string;
  description: string;
  photo?: TaskPhoto;
  location?: TaskLocation;
}

@Injectable({
  providedIn: 'root',
})
export class TaskService implements OnDestroy {
  private storageService = inject(StorageService);
  private authService = inject(AuthService);
  private diagnostics = inject(DiagnosticsService);

  private tasksSubject = new BehaviorSubject<Task[]>([]);
  public tasks$: Observable<Task[]> = this.tasksSubject.asObservable();

  private activeUserId: string | null = null;
  private pendingLoadPromise: Promise<void> = Promise.resolve();
  private sessionSubscription: Subscription;

  constructor() {
    this.sessionSubscription = this.authService.session$.subscribe((session) => {
      const nextUserId = session?.userId ?? null;
      if (nextUserId === this.activeUserId) {
        return;
      }
      this.activeUserId = nextUserId;
      this.pendingLoadPromise = this.loadTasksForActiveUser(nextUserId);
    });
  }

  ngOnDestroy(): void {
    this.sessionSubscription.unsubscribe();
  }

  public getTasks(): Task[] {
    return [...this.tasksSubject.getValue()];
  }

  /**
   * Fuerza la recarga de tareas del usuario autenticado (útil en pruebas e inicialización).
   */
  public async refreshTasks(): Promise<void> {
    await this.authService.ensureInitialized();
    await this.pendingLoadPromise;
    this.activeUserId = this.authService.getCurrentSession()?.userId ?? null;
    this.pendingLoadPromise = this.loadTasksForActiveUser(this.activeUserId);
    await this.pendingLoadPromise;
  }

  /**
   * Crea y persiste de forma cifrada una tarea asociada exclusivamente al usuario autenticado.
   */
  public async addTask(input: CreateTaskInput): Promise<Task | null> {
    await this.authService.ensureInitialized();
    await this.pendingLoadPromise;
    const userId = this.authService.getCurrentSession()?.userId ?? this.activeUserId;
    if (!userId) {
      return null;
    }

    const sanitizedTitle = input.title.trim().substring(0, 100);
    if (!sanitizedTitle) {
      return null;
    }

    const sanitizedDesc = input.description ? input.description.trim().substring(0, 500) : '';
    const newTask: Task = {
      id: this.generateUniqueId(),
      userId,
      title: sanitizedTitle,
      description: sanitizedDesc,
      completed: false,
      createdAt: new Date().toISOString(),
      photo: this.sanitizePhoto(input.photo),
      location: this.sanitizeLocation(input.location),
    };

    const updatedTasks = [newTask, ...this.getTasks()];
    const saved = await this.saveTasksForUser(userId, updatedTasks);
    if (saved) {
      this.diagnostics.info('IPSS_TASK', 'Tarea creada y cifrada en almacenamiento local', {
        hasPhoto: Boolean(newTask.photo),
        hasLocation: Boolean(newTask.location),
      });
    }
    return saved ? newTask : null;
  }

  /**
   * Actualiza una tarea existente asegurando propiedad del usuario e integridad de adjuntos.
   */
  public async updateTask(updatedTask: Task): Promise<boolean> {
    await this.authService.ensureInitialized();
    await this.pendingLoadPromise;
    const userId = this.authService.getCurrentSession()?.userId ?? this.activeUserId;
    if (!userId || updatedTask.userId !== userId) {
      return false;
    }

    const currentTasks = this.getTasks();
    const index = currentTasks.findIndex((t) => t.id === updatedTask.id);
    if (index === -1) {
      return false;
    }

    const sanitizedTitle = updatedTask.title.trim().substring(0, 100);
    if (!sanitizedTitle) {
      return false;
    }

    const sanitized: Task = {
      ...updatedTask,
      title: sanitizedTitle,
      description: updatedTask.description ? updatedTask.description.trim().substring(0, 500) : '',
      photo: this.sanitizePhoto(updatedTask.photo),
      location: this.sanitizeLocation(updatedTask.location),
    };

    const updatedList = [...currentTasks];
    updatedList[index] = sanitized;
    return await this.saveTasksForUser(userId, updatedList);
  }

  public async deleteTask(id: string): Promise<boolean> {
    await this.authService.ensureInitialized();
    await this.pendingLoadPromise;
    const userId = this.authService.getCurrentSession()?.userId ?? this.activeUserId;
    if (!userId) {
      return false;
    }

    const filteredTasks = this.getTasks().filter((t) => t.id !== id);
    return await this.saveTasksForUser(userId, filteredTasks);
  }

  public async toggleComplete(id: string): Promise<boolean> {
    await this.authService.ensureInitialized();
    await this.pendingLoadPromise;
    const userId = this.authService.getCurrentSession()?.userId ?? this.activeUserId;
    if (!userId) {
      return false;
    }

    const currentTasks = this.getTasks();
    const taskIndex = currentTasks.findIndex((t) => t.id === id);
    if (taskIndex === -1) {
      return false;
    }

    const updatedList = [...currentTasks];
    updatedList[taskIndex] = {
      ...updatedList[taskIndex],
      completed: !updatedList[taskIndex].completed,
    };
    return await this.saveTasksForUser(userId, updatedList);
  }

  public async clearAllTasks(): Promise<boolean> {
    await this.authService.ensureInitialized();
    await this.pendingLoadPromise;
    const userId = this.authService.getCurrentSession()?.userId ?? this.activeUserId;
    if (!userId) {
      return false;
    }
    return await this.saveTasksForUser(userId, []);
  }

  private async loadTasksForActiveUser(expectedUserId: string | null): Promise<void> {
    await this.authService.ensureInitialized();
    if (!expectedUserId) {
      this.tasksSubject.next([]);
      return;
    }

    const storageKey = `${STORAGE_PREFIX}${expectedUserId}`;
    const rawStored = await this.storageService.getRaw(storageKey);

    if (this.activeUserId !== expectedUserId) {
      return;
    }

    if (rawStored !== null) {
      const parsed = await this.storageService.getEncryptedJson<unknown>(
        storageKey,
        this.getCryptoScope(expectedUserId),
        []
      );
      if (this.activeUserId !== expectedUserId) {
        return;
      }
      const validated = this.sanitizeStoredList(parsed, expectedUserId);
      this.tasksSubject.next(validated);
      return;
    }

    // Migra las tareas previas de EV1 al usuario demo la primera vez que inicia en U2/U3.
    if (expectedUserId === 'demo-matias-ipss') {
      const alreadyMigrated = await this.storageService.getRaw(MIGRATION_FLAG_KEY);
      if (!alreadyMigrated) {
        const migrated = this.tryMigrateLegacyTasks(expectedUserId);
        const initialList = migrated.length > 0 ? migrated : this.createStarterTasks(expectedUserId);
        await this.storageService.setRaw(MIGRATION_FLAG_KEY, '1');
        await this.saveTasksForUser(expectedUserId, initialList);
        return;
      }
    }

    await this.saveTasksForUser(expectedUserId, []);
  }

  private tryMigrateLegacyTasks(userId: string): Task[] {
    if (typeof localStorage === 'undefined') {
      return [];
    }
    try {
      const legacyRaw = localStorage.getItem(LEGACY_EV1_STORAGE_KEY);
      if (!legacyRaw) {
        return [];
      }
      const parsed = JSON.parse(legacyRaw);
      return this.sanitizeStoredList(parsed, userId);
    } catch {
      return [];
    }
  }

  private createStarterTasks(userId: string): Task[] {
    const now = new Date().toISOString();
    return [
      {
        id: 'seed-ev2-1',
        userId,
        title: 'Probar captura de cámara en tarea',
        description: 'Verificar permiso incremental y vista previa de fotografía adjunta.',
        completed: false,
        createdAt: now,
      },
      {
        id: 'seed-ev2-2',
        userId,
        title: 'Registrar ubicación GPS actual',
        description: 'Validar latitud, longitud y precisión en metros al guardar una tarea.',
        completed: false,
        createdAt: now,
      },
    ];
  }

  private async saveTasksForUser(userId: string, tasks: Task[]): Promise<boolean> {
    const storageKey = `${STORAGE_PREFIX}${userId}`;
    const ok = await this.storageService.setEncryptedJson(
      storageKey,
      this.getCryptoScope(userId),
      tasks
    );
    if (ok) {
      this.tasksSubject.next(tasks);
    }
    return ok;
  }

  private getCryptoScope(userId: string): string {
    return `tasks:${userId}`;
  }

  private sanitizeStoredList(raw: unknown, userId: string): Task[] {
    if (!Array.isArray(raw)) {
      return [];
    }

    return raw
      .filter(
        (item): item is Record<string, unknown> =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as Record<string, unknown>)['title'] === 'string' &&
          String((item as Record<string, unknown>)['title']).trim().length > 0
      )
      .map((item) => ({
        id: typeof item['id'] === 'string' && item['id'] ? item['id'] : this.generateUniqueId(),
        userId,
        title: String(item['title']).trim().substring(0, 100),
        description:
          typeof item['description'] === 'string' ? item['description'].trim().substring(0, 500) : '',
        completed: Boolean(item['completed']),
        createdAt:
          typeof item['createdAt'] === 'string' && item['createdAt']
            ? item['createdAt']
            : new Date().toISOString(),
        photo: this.sanitizePhoto(item['photo'] as TaskPhoto | undefined),
        location: this.sanitizeLocation(item['location'] as TaskLocation | undefined),
      }));
  }

  private sanitizePhoto(photo: TaskPhoto | undefined): TaskPhoto | undefined {
    if (!photo || typeof photo.dataUrl !== 'string') {
      return undefined;
    }
    const cleanUrl = photo.dataUrl.trim();
    if (!VALID_DATA_URL_REGEX.test(cleanUrl)) {
      return undefined;
    }
    return {
      dataUrl: cleanUrl,
      format: typeof photo.format === 'string' ? photo.format.substring(0, 12) : 'jpeg',
      capturedAt:
        typeof photo.capturedAt === 'string' ? photo.capturedAt : new Date().toISOString(),
      sizeBytes: Number.isFinite(photo.sizeBytes) && photo.sizeBytes > 0 ? photo.sizeBytes : 0,
    };
  }

  private sanitizeLocation(location: TaskLocation | undefined): TaskLocation | undefined {
    if (!location) {
      return undefined;
    }
    const { latitude, longitude, accuracy } = location;
    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      !Number.isFinite(accuracy) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180 ||
      accuracy < 0
    ) {
      return undefined;
    }
    return {
      latitude: Number(latitude.toFixed(6)),
      longitude: Number(longitude.toFixed(6)),
      accuracy: Math.round(accuracy),
      capturedAt:
        typeof location.capturedAt === 'string' ? location.capturedAt : new Date().toISOString(),
      source: 'gps',
    };
  }

  private generateUniqueId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
  }
}
