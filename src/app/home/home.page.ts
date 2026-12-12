import { ChangeDetectorRef, Component, inject, OnDestroy, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { AlertController, MenuController, ToastController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  addOutline,
  bugOutline,
  cameraOutline,
  checkmarkCircle,
  checkmarkCircleOutline,
  clipboardOutline,
  closeCircleOutline,
  closeOutline,
  createOutline,
  ellipseOutline,
  expandOutline,
  informationCircleOutline,
  listOutline,
  locationOutline,
  logOutOutline,
  menuOutline,
  personCircleOutline,
  pulseOutline,
  refreshOutline,
  saveOutline,
  shieldCheckmarkOutline,
  speedometerOutline,
  terminalOutline,
  timeOutline,
  trashOutline,
  warningOutline,
} from 'ionicons/icons';
import { Subscription } from 'rxjs';
import { Task, TaskFilter, TaskLocation, TaskPhoto } from '../models/task.model';
import { UserSession } from '../models/user.model';
import { AuthService } from '../services/auth.service';
import { CameraService } from '../services/camera.service';
import {
  DiagnosticEntry,
  DiagnosticSummary,
  DiagnosticsService,
} from '../services/diagnostics.service';
import { GeolocationService } from '../services/geolocation.service';
import { PermissionService } from '../services/permission.service';
import { TaskService } from '../services/task.service';

@Component({
  selector: 'app-home',
  templateUrl: 'home.page.html',
  styleUrls: ['home.page.scss'],
  standalone: false,
})
export class HomePage implements OnInit, OnDestroy {
  public tasks: Task[] = [];
  public currentUser: UserSession | null = null;
  public currentFilter: TaskFilter = 'all';

  public newTitle = '';
  public newDescription = '';
  public newPhoto?: TaskPhoto;
  public newLocation?: TaskLocation;
  public isCapturingPhoto = false;
  public isCapturingLocation = false;

  public isEditModalOpen = false;
  public editingTask: Task | null = null;
  public editTitle = '';
  public editDescription = '';
  public editPhoto?: TaskPhoto;
  public editLocation?: TaskLocation;

  public previewTask: Task | null = null;

  public isDiagnosticsModalOpen = false;
  public diagnosticsFilter: 'all' | 'warn' | 'error' = 'all';

  private taskService = inject(TaskService);
  private authService = inject(AuthService);
  private cameraService = inject(CameraService);
  private geolocationService = inject(GeolocationService);
  private permissionService = inject(PermissionService);
  private diagnosticsService = inject(DiagnosticsService);
  private toastController = inject(ToastController);
  private alertController = inject(AlertController);
  private menuController = inject(MenuController);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);

  private taskSubscription?: Subscription;
  private sessionSubscription?: Subscription;

  constructor() {
    addIcons({
      addOutline,
      bugOutline,
      cameraOutline,
      trashOutline,
      createOutline,
      checkmarkCircle,
      checkmarkCircleOutline,
      ellipseOutline,
      clipboardOutline,
      saveOutline,
      closeOutline,
      closeCircleOutline,
      timeOutline,
      listOutline,
      locationOutline,
      logOutOutline,
      menuOutline,
      personCircleOutline,
      pulseOutline,
      informationCircleOutline,
      refreshOutline,
      shieldCheckmarkOutline,
      speedometerOutline,
      terminalOutline,
      warningOutline,
      expandOutline,
    });
  }

  ngOnInit(): void {
    this.sessionSubscription = this.authService.session$.subscribe((session) => {
      this.currentUser = session;
      this.cdr.markForCheck();
    });

    this.taskSubscription = this.taskService.tasks$.subscribe((tasksList) => {
      this.tasks = tasksList;
      this.cdr.markForCheck();
    });
  }

  ngOnDestroy(): void {
    this.taskSubscription?.unsubscribe();
    this.sessionSubscription?.unsubscribe();
  }

  get filteredTasks(): Task[] {
    if (this.currentFilter === 'pending') {
      return this.tasks.filter((t) => !t.completed);
    }
    if (this.currentFilter === 'completed') {
      return this.tasks.filter((t) => t.completed);
    }
    return this.tasks;
  }

  get pendingCount(): number {
    return this.tasks.filter((t) => !t.completed).length;
  }

  get completedCount(): number {
    return this.tasks.filter((t) => t.completed).length;
  }

  get diagnosticEntries(): DiagnosticEntry[] {
    const level = this.diagnosticsFilter === 'all' ? undefined : this.diagnosticsFilter;
    return [...this.diagnosticsService.getEntries(undefined, level)].reverse();
  }

  get diagnosticSummary(): DiagnosticSummary {
    return this.diagnosticsService.getSummary();
  }

  get platformModeLabel(): string {
    if (typeof document !== 'undefined' && document.documentElement.classList.contains('ios')) {
      return 'iOS Cupertino (mode=ios)';
    }
    return 'Android Material Design (mode=md)';
  }

  public formatPhotoSize(bytes: number): string {
    return this.cameraService.formatPhotoSize(bytes);
  }

  public formatCoordinates(location: TaskLocation): string {
    return this.geolocationService.formatCoordinates(location);
  }

  public getAccuracyLabel(accuracy: number): string {
    return this.geolocationService.getAccuracyLabel(accuracy);
  }

  /**
   * Captura fotografía usando flujo incremental de permisos y contexto previo.
   */
  public async capturePhoto(target: 'new' | 'edit'): Promise<void> {
    if (this.isCapturingPhoto) {
      return;
    }

    const allowed = await this.ensurePermissionWithContext('camera');
    if (!allowed) {
      return;
    }

    this.isCapturingPhoto = true;
    try {
      const result = await this.cameraService.captureTaskPhoto();
      if (!result.ok || !result.photo) {
        if (result.errorCode === 'PERMISSION_DENIED') {
          await this.showDeniedPermissionAlert('cámara');
          return;
        }
        const tone = result.errorCode === 'CANCELLED' ? 'warning' : 'danger';
        await this.presentToast(result.message ?? 'No se capturó ninguna fotografía.', tone);
        return;
      }

      if (target === 'new') {
        this.newPhoto = result.photo;
      } else {
        this.editPhoto = result.photo;
      }
      await this.presentToast('Fotografía adjuntada correctamente.', 'success');
    } finally {
      this.isCapturingPhoto = false;
      this.cdr.markForCheck();
    }
  }

  /**
   * Obtiene coordenadas GPS validando permiso y precisión antes de adjuntarlas a la tarea.
   */
  public async captureLocation(target: 'new' | 'edit'): Promise<void> {
    if (this.isCapturingLocation) {
      return;
    }

    const allowed = await this.ensurePermissionWithContext('location');
    if (!allowed) {
      return;
    }

    this.isCapturingLocation = true;
    try {
      const result = await this.geolocationService.captureCurrentLocation();
      if (!result.ok || !result.location) {
        if (result.errorCode === 'PERMISSION_DENIED') {
          await this.showDeniedPermissionAlert('ubicación GPS');
          return;
        }
        await this.presentToast(result.message ?? 'No se pudo obtener la ubicación.', 'warning');
        return;
      }

      if (target === 'new') {
        this.newLocation = result.location;
      } else {
        this.editLocation = result.location;
      }
      await this.presentToast(
        `Ubicación capturada (${this.getAccuracyLabel(result.location.accuracy)}).`,
        'success'
      );
    } finally {
      this.isCapturingLocation = false;
      this.cdr.markForCheck();
    }
  }

  public removeAttachment(target: 'new' | 'edit', kind: 'photo' | 'location'): void {
    if (target === 'new') {
      if (kind === 'photo') {
        this.newPhoto = undefined;
      } else {
        this.newLocation = undefined;
      }
      return;
    }

    if (kind === 'photo') {
      this.editPhoto = undefined;
    } else {
      this.editLocation = undefined;
    }
  }

  public async addTask(): Promise<void> {
    const trimmedTitle = this.newTitle.trim();
    if (!trimmedTitle) {
      await this.presentToast('Por favor, ingresa un título para la tarea.', 'warning');
      return;
    }

    if (trimmedTitle.length > 100) {
      await this.presentToast('El título excede el máximo permitido (100 caracteres).', 'warning');
      return;
    }

    const created = await this.taskService.addTask({
      title: trimmedTitle,
      description: this.newDescription,
      photo: this.newPhoto,
      location: this.newLocation,
    });

    if (!created) {
      await this.presentToast('No se pudo guardar la tarea en el almacenamiento local.', 'danger');
      return;
    }

    this.newTitle = '';
    this.newDescription = '';
    this.newPhoto = undefined;
    this.newLocation = undefined;
    this.cdr.markForCheck();

    await this.presentToast('Tarea guardada en el dispositivo.', 'success');
  }

  public async toggleComplete(task: Task): Promise<void> {
    const updated = await this.taskService.toggleComplete(task.id);
    if (!updated) {
      await this.presentToast('No se pudo actualizar el estado de la tarea.', 'danger');
    }
  }

  public openEditModal(task: Task): void {
    this.editingTask = task;
    this.editTitle = task.title;
    this.editDescription = task.description;
    this.editPhoto = task.photo;
    this.editLocation = task.location;
    this.isEditModalOpen = true;
  }

  public closeEditModal(): void {
    this.isEditModalOpen = false;
    this.editingTask = null;
    this.editTitle = '';
    this.editDescription = '';
    this.editPhoto = undefined;
    this.editLocation = undefined;
  }

  public async saveEdit(): Promise<void> {
    const trimmedTitle = this.editTitle.trim();
    if (!trimmedTitle) {
      await this.presentToast('El título no puede estar vacío.', 'warning');
      return;
    }

    if (trimmedTitle.length > 100) {
      await this.presentToast('El título excede el máximo permitido (100 caracteres).', 'warning');
      return;
    }

    if (this.editingTask) {
      const updated: Task = {
        ...this.editingTask,
        title: trimmedTitle,
        description: this.editDescription.trim(),
        photo: this.editPhoto,
        location: this.editLocation,
      };

      const saved = await this.taskService.updateTask(updated);
      if (!saved) {
        await this.presentToast('No se pudieron guardar los cambios en el almacenamiento.', 'danger');
        return;
      }

      this.closeEditModal();
      this.cdr.markForCheck();
      await this.presentToast('Tarea actualizada correctamente.', 'success');
    }
  }

  public openPhotoPreview(task: Task): void {
    if (task.photo) {
      this.previewTask = task;
    }
  }

  public closePhotoPreview(): void {
    this.previewTask = null;
  }

  public async openDiagnosticsModal(): Promise<void> {
    await this.menuController.close();
    this.diagnosticsService.info('IPSS_PERF', 'Panel de diagnóstico abierto', {
      platformMode: this.platformModeLabel,
    });
    this.isDiagnosticsModalOpen = true;
    this.cdr.markForCheck();
  }

  public closeDiagnosticsModal(): void {
    this.isDiagnosticsModalOpen = false;
  }

  public clearDiagnosticsLogs(): void {
    this.diagnosticsService.clear();
  }

  public async confirmDelete(task: Task): Promise<void> {
    const safeTitle = this.escapeHtml(task.title);
    const alert = await this.alertController.create({
      header: 'Confirmar Eliminación',
      message: `¿Estás seguro de que deseas eliminar la tarea "<strong>${safeTitle}</strong>"?`,
      buttons: [
        {
          text: 'Cancelar',
          role: 'cancel',
        },
        {
          text: 'Eliminar',
          role: 'destructive',
          handler: () => {
            void this.executeDeleteTask(task.id);
          },
        },
      ],
    });

    await alert.present();
  }

  public filterFromMenu(filter: TaskFilter): void {
    this.currentFilter = filter;
    void this.menuController.close();
  }

  public async showAbout(): Promise<void> {
    await this.menuController.close();
    const alert = await this.alertController.create({
      header: 'To-Do List App',
      subHeader: 'Instituto Profesional San Sebastián',
      message: `
        <p><strong>Asignatura:</strong> Desarrollo de Aplicaciones Móviles</p>
        <p><strong>Docente:</strong> Boris Marcelo Belmar Muñoz</p>
        <p><strong>Evaluación:</strong> Unidad N° 3 (Emulación, Depuración y QA Automatizado)</p>
        <p><strong>Stack:</strong> Ionic 9 Standalone + Angular 22 + Capacitor 8</p>
        <p><strong>Seguridad:</strong> PBKDF2-SHA256 + Cifrado AES-GCM-256 + Sanitización XSS</p>
      `,
      buttons: ['Aceptar'],
    });
    await alert.present();
  }

  public async confirmClearAll(): Promise<void> {
    await this.menuController.close();
    const alert = await this.alertController.create({
      header: 'Limpiar Mis Tareas',
      message: '¿Deseas eliminar todas tus tareas registradas? Esta acción afecta solo a tu cuenta.',
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: 'Limpiar Todo',
          role: 'destructive',
          handler: () => {
            void this.executeClearAllTasks();
          },
        },
      ],
    });
    await alert.present();
  }

  public async logout(): Promise<void> {
    await this.menuController.close();
    await this.authService.logout();
    await this.presentToast('Sesión cerrada correctamente.', 'success');
    await this.router.navigate(['/login'], { replaceUrl: true });
  }

  private async executeDeleteTask(taskId: string): Promise<void> {
    const deleted = await this.taskService.deleteTask(taskId);
    if (deleted) {
      await this.presentToast('Tarea eliminada con éxito.', 'danger');
      return;
    }
    this.diagnosticsService.error('IPSS_TASK', 'No se pudo eliminar la tarea', { taskId });
    await this.presentToast('No se pudo eliminar la tarea del dispositivo.', 'warning');
  }

  private async executeClearAllTasks(): Promise<void> {
    const cleared = await this.taskService.clearAllTasks();
    if (cleared) {
      await this.presentToast('Tus tareas fueron eliminadas.', 'danger');
      return;
    }
    this.diagnosticsService.error('IPSS_TASK', 'Fallo al limpiar tareas de la cuenta activa');
    await this.presentToast('No se pudieron limpiar las tareas.', 'warning');
  }

  /**
   * Solicita permiso con explicación previa al usuario cuando aún no ha sido concedido ni denegado.
   */
  private async ensurePermissionWithContext(peripheral: 'camera' | 'location'): Promise<boolean> {
    const status =
      peripheral === 'camera'
        ? await this.permissionService.getCameraPermissionStatus()
        : await this.permissionService.getLocationPermissionStatus();

    if (status === 'granted') {
      return true;
    }

    if (status === 'denied') {
      await this.showDeniedPermissionAlert(peripheral === 'camera' ? 'cámara' : 'ubicación GPS');
      return false;
    }

    const rationale =
      peripheral === 'camera'
        ? {
            header: 'Permiso de Cámara',
            message:
              'La aplicación requiere acceso a tu cámara para capturar imágenes y adjuntarlas a esta tarea. Puedes rechazarlo y registrar la tarea sin foto.',
          }
        : {
            header: 'Permiso de Ubicación (GPS)',
            message:
              'La aplicación usará tu ubicación GPS solo para registrar las coordenadas de esta tarea. Puedes continuar sin adjuntar ubicación.',
          };

    const accepted = await this.showRationaleDialog(rationale.header, rationale.message);
    if (!accepted) {
      await this.presentToast('Puedes continuar registrando tu tarea sin este periférico.', 'warning');
      return false;
    }

    const grantedState =
      peripheral === 'camera'
        ? await this.permissionService.requestCameraPermission()
        : await this.permissionService.requestLocationPermission();

    if (grantedState === 'denied') {
      await this.showDeniedPermissionAlert(peripheral === 'camera' ? 'cámara' : 'ubicación GPS');
      return false;
    }

    return true;
  }

  private async showRationaleDialog(header: string, message: string): Promise<boolean> {
    try {
      return await new Promise<boolean>((resolve) => {
        let settled = false;
        const finish = (accepted: boolean) => {
          if (settled) {
            return;
          }
          settled = true;
          resolve(accepted);
        };

        void this.alertController
          .create({
            header,
            message,
            buttons: [
              {
                text: 'Ahora no',
                role: 'cancel',
                handler: () => finish(false),
              },
              {
                text: 'Permitir acceso',
                handler: () => finish(true),
              },
            ],
          })
          .then((alert) => {
            void alert.onDidDismiss().then(() => {
              finish(false);
            });
            return alert.present();
          })
          .catch((err) => {
            this.diagnosticsService.error('IPSS_PERF', 'Error al abrir diálogo de permiso', {
              reason: err instanceof Error ? err.message : String(err),
            });
            finish(false);
          });
      });
    } catch {
      return false;
    }
  }

  private async showDeniedPermissionAlert(peripheralLabel: string): Promise<void> {
    const alert = await this.alertController.create({
      header: 'Permiso Denegado',
      message: `El acceso a ${peripheralLabel} fue denegado. Para activarlo, habilita el permiso en los ajustes del navegador o dispositivo. De todas formas puedes seguir creando y editando tareas normalmente.`,
      buttons: ['Entendido'],
    });
    await alert.present();
  }

  private escapeHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  private async presentToast(message: string, color: 'success' | 'warning' | 'danger'): Promise<void> {
    try {
      const toast = await this.toastController.create({
        message,
        duration: 2200,
        color,
        position: 'bottom',
      });
      await toast.present();
    } catch {
      // Ignora fallo de overlay si la vista ya fue destruida durante navegación rápida.
    }
  }
}
