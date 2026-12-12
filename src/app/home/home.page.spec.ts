import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, RouterModule } from '@angular/router';
import {
  AlertController,
  MenuController,
  provideIonicAngular,
  ToastController,
} from '@ionic/angular';
import { vi } from 'vitest';
import { AuthService } from '../services/auth.service';
import { CameraService } from '../services/camera.service';
import { GeolocationService } from '../services/geolocation.service';
import { PermissionService } from '../services/permission.service';
import { TaskService } from '../services/task.service';
import { HomePageModule } from './home.module';
import { HomePage } from './home.page';

describe('HomePage (Integración UI, Periféricos y Permisos)', () => {
  let component: HomePage;
  let fixture: ComponentFixture<HomePage>;
  let permissionService: PermissionService;
  let cameraService: CameraService;
  let geolocationService: GeolocationService;
  let taskService: TaskService;
  let authService: AuthService;
  let alertController: AlertController;
  let toastController: ToastController;
  let router: Router;

  beforeEach(async () => {
    vi.restoreAllMocks();
    await TestBed.configureTestingModule({
      imports: [HomePageModule, RouterModule.forRoot([])],
      providers: [provideIonicAngular()],
    }).compileComponents();

    fixture = TestBed.createComponent(HomePage);
    component = fixture.componentInstance;

    permissionService = TestBed.inject(PermissionService);
    cameraService = TestBed.inject(CameraService);
    geolocationService = TestBed.inject(GeolocationService);
    taskService = TestBed.inject(TaskService);
    authService = TestBed.inject(AuthService);
    alertController = TestBed.inject(AlertController);
    toastController = TestBed.inject(ToastController);
    router = TestBed.inject(Router);

    vi.spyOn(toastController, 'create').mockResolvedValue({
      present: async () => undefined,
    } as unknown as HTMLIonToastElement);

    fixture.detectChanges();
  });

  it('should attach photo and GPS coordinates to a new task when permissions are granted', async () => {
    vi.spyOn(permissionService, 'getCameraPermissionStatus').mockResolvedValue('granted');
    vi.spyOn(permissionService, 'getLocationPermissionStatus').mockResolvedValue('granted');

    const samplePhoto = {
      dataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      format: 'jpeg',
      capturedAt: '2026-11-21T16:10:00.000Z',
      sizeBytes: 512,
    };
    const sampleLocation = {
      latitude: -33.44889,
      longitude: -70.669265,
      accuracy: 10,
      capturedAt: '2026-11-21T16:10:00.000Z',
      source: 'gps' as const,
    };

    vi.spyOn(cameraService, 'captureTaskPhoto').mockResolvedValue({ ok: true, photo: samplePhoto });
    vi.spyOn(geolocationService, 'captureCurrentLocation').mockResolvedValue({
      ok: true,
      location: sampleLocation,
      quality: 'high',
    });

    const addSpy = vi.spyOn(taskService, 'addTask').mockResolvedValue({
      id: 'new-1',
      userId: 'demo-matias-ipss',
      title: 'Inspección en terreno',
      description: 'Detalle',
      completed: false,
      createdAt: '2026-11-21T16:10:00.000Z',
      photo: samplePhoto,
      location: sampleLocation,
    });

    await component.capturePhoto('new');
    await component.captureLocation('new');

    expect(component.newPhoto).toEqual(samplePhoto);
    expect(component.newLocation).toEqual(sampleLocation);

    component.newTitle = 'Inspección en terreno';
    component.newDescription = 'Detalle';
    await component.addTask();

    expect(addSpy).toHaveBeenCalledWith({
      title: 'Inspección en terreno',
      description: 'Detalle',
      photo: samplePhoto,
      location: sampleLocation,
    });
    expect(component.newTitle).toBe('');
    expect(component.newPhoto).toBeUndefined();
    expect(component.newLocation).toBeUndefined();
  });

  it('should show denied alert and allow continuing task registration when camera is denied', async () => {
    vi.spyOn(permissionService, 'getCameraPermissionStatus').mockResolvedValue('denied');
    const presentSpy = vi.fn().mockResolvedValue(undefined);
    const alertSpy = vi.spyOn(alertController, 'create').mockResolvedValue({
      present: presentSpy,
    } as unknown as HTMLIonAlertElement);
    const captureSpy = vi.spyOn(cameraService, 'captureTaskPhoto');

    await component.capturePhoto('new');

    expect(alertSpy).toHaveBeenCalled();
    expect(presentSpy).toHaveBeenCalled();
    expect(captureSpy).not.toHaveBeenCalled();
  });

  it('should logout cleanly and replace route stack back to /login', async () => {
    const menuCtrl = TestBed.inject(MenuController);
    vi.spyOn(menuCtrl, 'close').mockResolvedValue(true);
    const logoutSpy = vi.spyOn(authService, 'logout').mockResolvedValue();
    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    await component.logout();

    expect(logoutSpy).toHaveBeenCalledTimes(1);
    expect(navSpy).toHaveBeenCalledWith(['/login'], { replaceUrl: true });
  });

  it('should edit tasks, open previews/diagnostics modals, filter views and remove attachments', async () => {
    const menuCtrl = TestBed.inject(MenuController);
    vi.spyOn(menuCtrl, 'close').mockResolvedValue(true);
    const updateSpy = vi.spyOn(taskService, 'updateTask').mockResolvedValue(true);

    const sampleTask = {
      id: 't-edit-1',
      userId: 'demo-matias-ipss',
      title: 'Tarea inicial',
      description: 'Desc inicial',
      completed: false,
      createdAt: '2026-12-06T12:00:00.000Z',
      photo: {
        dataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
        format: 'jpeg',
        capturedAt: '2026-12-06T12:00:00.000Z',
        sizeBytes: 1200,
      },
      location: {
        latitude: -33.44889,
        longitude: -70.669265,
        accuracy: 15,
        capturedAt: '2026-12-06T12:00:00.000Z',
        source: 'gps' as const,
      },
    };

    component.openEditModal(sampleTask);
    expect(component.isEditModalOpen).toBe(true);
    component.removeAttachment('edit', 'photo');
    component.removeAttachment('edit', 'location');
    expect(component.editPhoto).toBeUndefined();
    expect(component.editLocation).toBeUndefined();

    component.editTitle = 'Tarea editada';
    component.editDescription = 'Desc editada';
    await component.saveEdit();
    expect(updateSpy).toHaveBeenCalled();
    expect(component.isEditModalOpen).toBe(false);

    component.openPhotoPreview(sampleTask);
    expect(component.previewTask?.id).toBe('t-edit-1');
    component.closePhotoPreview();
    expect(component.previewTask).toBeNull();

    await component.openDiagnosticsModal();
    expect(component.isDiagnosticsModalOpen).toBe(true);
    expect(component.diagnosticEntries.length).toBeGreaterThan(0);
    component.clearDiagnosticsLogs();
    expect(component.diagnosticEntries.length).toBe(0);
    component.closeDiagnosticsModal();
    expect(component.isDiagnosticsModalOpen).toBe(false);

    component.filterFromMenu('completed');
    expect(component.currentFilter).toBe('completed');
  });

  it('should request rationale dialog when permission is prompt and respect user refusal', async () => {
    vi.spyOn(permissionService, 'getLocationPermissionStatus').mockResolvedValue('prompt');
    const requestLocSpy = vi.spyOn(permissionService, 'requestLocationPermission');
    vi.spyOn(alertController, 'create').mockResolvedValue({
      present: async () => undefined,
      onDidDismiss: async () => ({ role: 'cancel' }),
    } as unknown as HTMLIonAlertElement);

    await component.captureLocation('new');
    expect(requestLocSpy).not.toHaveBeenCalled();
    expect(component.newLocation).toBeUndefined();
  });

  it('should execute destructive confirmDelete and confirmClearAll handlers cleanly', async () => {
    const menuCtrl = TestBed.inject(MenuController);
    vi.spyOn(menuCtrl, 'close').mockResolvedValue(true);
    const deleteSpy = vi.spyOn(taskService, 'deleteTask').mockResolvedValue(true);
    const clearSpy = vi.spyOn(taskService, 'clearAllTasks').mockResolvedValue(true);
    const alertSpy = vi.spyOn(alertController, 'create').mockResolvedValue({
      present: async () => undefined,
    } as unknown as HTMLIonAlertElement);

    await component.confirmDelete({
      id: 'del-1',
      userId: 'u1',
      title: 'Eliminar esta',
      description: '',
      completed: false,
      createdAt: '2026-12-06T12:00:00.000Z',
    });
    const deleteOpts = alertSpy.mock.calls[0]?.[0];
    const deleteBtn = deleteOpts?.buttons?.[1] as { handler?: () => void } | undefined;
    deleteBtn?.handler?.();
    expect(deleteSpy).toHaveBeenCalledWith('del-1');

    await component.confirmClearAll();
    const clearOpts = alertSpy.mock.calls[1]?.[0];
    const clearBtn = clearOpts?.buttons?.[1] as { handler?: () => void } | undefined;
    clearBtn?.handler?.();
    expect(clearSpy).toHaveBeenCalled();
  });
});
