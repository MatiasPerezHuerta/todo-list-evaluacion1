import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, RouterModule } from '@angular/router';
import { AlertController, MenuController, ToastController } from '@ionic/angular/lazy';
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
});
