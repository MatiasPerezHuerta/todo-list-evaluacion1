import { Component, OnInit, OnDestroy } from '@angular/core';
import { Subscription } from 'rxjs';
import { ToastController, AlertController } from '@ionic/angular/lazy';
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
  listOutline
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
  // Lista de tareas reactiva
  public tasks: Task[] = [];
  private taskSubscription!: Subscription;

  // Campos del formulario para nueva tarea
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
    private alertController: AlertController
  ) {
    // Registro de iconos SVG para Ionicons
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
      listOutline
    });
  }

  ngOnInit(): void {
    // Suscripción al stream reactivo de tareas gestionado por el TaskService (Patrón Observable)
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
   * Cantidad de tareas pendientes
   */
  get pendingCount(): number {
    return this.tasks.filter(t => !t.completed).length;
  }

  /**
   * Cantidad de tareas completadas
   */
  get completedCount(): number {
    return this.tasks.filter(t => t.completed).length;
  }

  /**
   * Agrega una nueva tarea validando los datos y limpiando el formulario (Requisito U1)
   */
  async addTask(): Promise<void> {
    if (!this.newTitle.trim()) {
      await this.presentToast('Por favor, ingresa un título para la tarea.', 'warning');
      return;
    }

    this.taskService.addTask(this.newTitle, this.newDescription);

    // Limpieza estricta de campos tras agregar
    this.newTitle = '';
    this.newDescription = '';

    await this.presentToast('Tarea agregada exitosamente.', 'success');
  }

  /**
   * Alterna el estado completado de la tarea
   */
  toggleComplete(task: Task): void {
    this.taskService.toggleComplete(task.id);
  }

  /**
   * Abre el modal de edición cargando los datos de la tarea seleccionada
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
   * Guarda los cambios de la tarea en edición
   */
  async saveEdit(): Promise<void> {
    if (!this.editTitle.trim()) {
      await this.presentToast('El título no puede estar vacío.', 'warning');
      return;
    }

    if (this.editingTask) {
      const updated: Task = {
        ...this.editingTask,
        title: this.editTitle.trim(),
        description: this.editDescription.trim()
      };

      this.taskService.updateTask(updated);
      this.closeEditModal();
      await this.presentToast('Tarea actualizada correctamente.', 'success');
    }
  }

  /**
   * Solicita confirmación antes de eliminar una tarea (Buena práctica UX)
   */
  async confirmDelete(task: Task): Promise<void> {
    const alert = await this.alertController.create({
      header: 'Confirmar Eliminación',
      message: `¿Estás seguro de que deseas eliminar la tarea "<strong>${task.title}</strong>"?`,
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
            this.presentToast('Tarea eliminada.', 'danger');
          }
        }
      ]
    });

    await alert.present();
  }

  /**
   * Muestra un mensaje Toast de retroalimentación para el usuario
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
