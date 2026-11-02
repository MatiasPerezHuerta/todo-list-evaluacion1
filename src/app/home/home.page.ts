import { Component, OnInit, OnDestroy } from '@angular/core';
import { Subscription } from 'rxjs';
import { ToastController, AlertController, MenuController } from '@ionic/angular/lazy';
import { addIcons } from 'ionicons';
import {
  addOutline,
  trashOutline,
  createOutline,
  checkmarkCircle,
  checkmarkCircleOutline,
  ellipseOutline,
  clipboardOutline,
  saveOutline,
  closeOutline,
  timeOutline,
  listOutline,
  menuOutline,
  informationCircleOutline,
  refreshOutline,
  warningOutline
} from 'ionicons/icons';
import { Task } from '../models/task.model';
import { TaskService } from '../services/task.service';

@Component({
  selector: 'app-home',
  templateUrl: 'home.page.html',
  styleUrls: ['home.page.scss'],
  standalone: false,
})
export class HomePage implements OnInit, OnDestroy {
  // Lista total y reactiva de tareas
  public tasks: Task[] = [];
  private taskSubscription!: Subscription;

  // Filtro de estado (Navegador Segment: 'all' | 'pending' | 'completed')
  public currentFilter: 'all' | 'pending' | 'completed' = 'all';

  // Campos del formulario para nueva tarea (con límites defensivos)
  public newTitle: string = '';
  public newDescription: string = '';

  // Control del modal de edición
  public isEditModalOpen: boolean = false;
  public editingTask: Task | null = null;
  public editTitle: string = '';
  public editDescription: string = '';

  constructor(
    private taskService: TaskService,
    private toastController: ToastController,
    private alertController: AlertController,
    private menuController: MenuController
  ) {
    // Registro exhaustivo de iconos SVG para Ionicons
    addIcons({
      addOutline,
      trashOutline,
      createOutline,
      checkmarkCircle,
      checkmarkCircleOutline,
      ellipseOutline,
      clipboardOutline,
      saveOutline,
      closeOutline,
      timeOutline,
      listOutline,
      menuOutline,
      informationCircleOutline,
      refreshOutline,
      warningOutline
    });
  }

  ngOnInit(): void {
    // Suscripción al stream reactivo de tareas (Patrón Observer)
    this.taskSubscription = this.taskService.tasks$.subscribe((tasksList) => {
      this.tasks = tasksList;
    });
  }

  ngOnDestroy(): void {
    if (this.taskSubscription) {
      this.taskSubscription.unsubscribe();
    }
  }

  /**
   * Tareas filtradas según el navegador por pestañas (ion-segment)
   */
  get filteredTasks(): Task[] {
    if (this.currentFilter === 'pending') {
      return this.tasks.filter(t => !t.completed);
    }
    if (this.currentFilter === 'completed') {
      return this.tasks.filter(t => t.completed);
    }
    return this.tasks;
  }

  get pendingCount(): number {
    return this.tasks.filter(t => !t.completed).length;
  }

  get completedCount(): number {
    return this.tasks.filter(t => t.completed).length;
  }

  /**
   * Sanitización de cadenas para prevención estricta de XSS (Cross-Site Scripting)
   */
  private escapeHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  /**
   * Agrega una nueva tarea validando datos obligatorios y limpiando el formulario (Requisito U1)
   */
  async addTask(): Promise<void> {
    const trimmedTitle = this.newTitle.trim();
    if (!trimmedTitle) {
      await this.presentToast('Por favor, ingresa un título para la tarea.', 'warning');
      return;
    }

    if (trimmedTitle.length > 100) {
      await this.presentToast('El título excede el máximo permitido (100 caracteres).', 'warning');
      return;
    }

    this.taskService.addTask(trimmedTitle, this.newDescription);

    // Limpieza automática estricta de campos
    this.newTitle = '';
    this.newDescription = '';

    await this.presentToast('Tarea agregada exitosamente.', 'success');
  }

  /**
   * Alterna el estado de completado
   */
  toggleComplete(task: Task): void {
    this.taskService.toggleComplete(task.id);
  }

  /**
   * Abre el modal de edición
   */
  openEditModal(task: Task): void {
    this.editingTask = task;
    this.editTitle = task.title;
    this.editDescription = task.description;
    this.isEditModalOpen = true;
  }

  /**
   * Cierra el modal de edición
   */
  closeEditModal(): void {
    this.isEditModalOpen = false;
    this.editingTask = null;
    this.editTitle = '';
    this.editDescription = '';
  }

  /**
   * Guarda cambios de la tarea en edición
   */
  async saveEdit(): Promise<void> {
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
        description: this.editDescription.trim()
      };

      this.taskService.updateTask(updated);
      this.closeEditModal();
      await this.presentToast('Tarea actualizada correctamente.', 'success');
    }
  }

  /**
   * Diálogo de confirmación con sanitización XSS antes de eliminar (Buena práctica UX y Seguridad)
   */
  async confirmDelete(task: Task): Promise<void> {
    const safeTitle = this.escapeHtml(task.title);
    const alert = await this.alertController.create({
      header: 'Confirmar Eliminación',
      message: `¿Estás seguro de que deseas eliminar la tarea "<strong>${safeTitle}</strong>"?`,
      buttons: [
        {
          text: 'Cancelar',
          role: 'cancel'
        },
        {
          text: 'Eliminar',
          role: 'destructive',
          handler: () => {
            this.taskService.deleteTask(task.id);
            this.presentToast('Tarea eliminada con éxito.', 'danger');
          }
        }
      ]
    });

    await alert.present();
  }

  /**
   * Filtrado rápido desde el menú lateral
   */
  filterFromMenu(filter: 'all' | 'pending' | 'completed'): void {
    this.currentFilter = filter;
    this.menuController.close();
  }

  /**
   * Cuadro de diálogo "Acerca de" desde el menú lateral
   */
  async showAbout(): Promise<void> {
    this.menuController.close();
    const alert = await this.alertController.create({
      header: 'To-Do List App',
      subHeader: 'Instituto Profesional San Sebastián',
      message: `
        <p><strong>Asignatura:</strong> Desarrollo de Aplicaciones Móviles</p>
        <p><strong>Docente:</strong> Boris Marcelo Belmar Muñoz</p>
        <p><strong>Evaluación:</strong> Unidad N° 1 (Sumativa 10%)</p>
        <p><strong>Stack:</strong> Ionic Framework + Angular + TypeScript</p>
        <p><strong>Diseño:</strong> Material Design 3 & Apple HIG</p>
      `,
      buttons: ['Aceptar']
    });
    await alert.present();
  }

  /**
   * Diálogo para limpiar todas las tareas
   */
  async confirmClearAll(): Promise<void> {
    this.menuController.close();
    const alert = await this.alertController.create({
      header: 'Limpiar Todo',
      message: '¿Deseas eliminar todas las tareas registradas? Esta acción no se puede deshacer.',
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: 'Limpiar Todo',
          role: 'destructive',
          handler: () => {
            this.taskService.clearAllTasks();
            this.presentToast('Todas las tareas han sido eliminadas.', 'danger');
          }
        }
      ]
    });
    await alert.present();
  }

  /**
   * Toast de notificación
   */
  private async presentToast(message: string, color: 'success' | 'warning' | 'danger'): Promise<void> {
    const toast = await this.toastController.create({
      message,
      duration: 2200,
      color,
      position: 'bottom'
    });
    await toast.present();
  }
}
