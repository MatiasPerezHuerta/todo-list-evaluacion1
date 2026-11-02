import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { Task } from '../models/task.model';

@Injectable({
  providedIn: 'root'
})
export class TaskService {
  private readonly STORAGE_KEY = 'ciisa_todo_tasks';
  private tasksSubject = new BehaviorSubject<Task[]>([]);
  public tasks$: Observable<Task[]> = this.tasksSubject.asObservable();

  constructor() {
    this.loadTasks();
  }

  /**
   * Genera un identificador seguro y único combinando crypto.randomUUID con fallback.
   */
  private generateUniqueId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
  }

  /**
   * Carga y valida defensivamente las tareas desde localStorage para evitar crashes por datos corruptos.
   */
  private loadTasks(): void {
    try {
      const stored = localStorage.getItem(this.STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          const validatedTasks: Task[] = parsed
            .filter(item => item && typeof item.title === 'string' && item.title.trim().length > 0)
            .map(item => ({
              id: item.id ? String(item.id) : this.generateUniqueId(),
              title: String(item.title).trim().substring(0, 100),
              description: item.description ? String(item.description).trim().substring(0, 500) : '',
              completed: Boolean(item.completed),
              createdAt: item.createdAt ? new Date(item.createdAt) : new Date()
            }));

          this.tasksSubject.next(validatedTasks);
          return;
        }
      }
    } catch (error) {
      console.error('Error de seguridad o lectura en localStorage:', error);
    }

    // Tareas iniciales de ejemplo con caracteres UTF-8 limpios
    const initialTasks: Task[] = [
      {
        id: '1',
        title: 'Instalar Ionic CLI y Node.js',
        description: 'Configurar el entorno de desarrollo según el instructivo de la Unidad 1.',
        completed: true,
        createdAt: new Date()
      },
      {
        id: '2',
        title: 'Construir interfaz de usuario To-Do List',
        description: 'Implementar ion-header, ion-content, ion-list, ion-item, ion-input, ion-button, ion-menu e ion-segment.',
        completed: false,
        createdAt: new Date()
      },
      {
        id: '3',
        title: 'Elaborar informe técnico Evaluación 1',
        description: 'Documentar la arquitectura MVC, componentes UI, estándares M3/HIG y capturas de pantalla de la app.',
        completed: false,
        createdAt: new Date()
      }
    ];

    this.saveTasks(initialTasks);
  }

  /**
   * Guarda de forma segura las tareas en localStorage con manejo de cuota.
   */
  private saveTasks(tasks: Task[]): void {
    try {
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(tasks));
    } catch (error) {
      console.error('Error al guardar tareas en localStorage (posible cuota excedida):', error);
    }
    this.tasksSubject.next(tasks);
  }

  /**
   * Retorna una copia inmutable de las tareas actuales.
   */
  public getTasks(): Task[] {
    return [...this.tasksSubject.getValue()];
  }

  /**
   * Agrega una nueva tarea validando límites de longitud para prevenir DoS en UI.
   */
  public addTask(title: string, description: string): Task {
    const sanitizedTitle = title.trim().substring(0, 100);
    const sanitizedDesc = description ? description.trim().substring(0, 500) : '';

    const newTask: Task = {
      id: this.generateUniqueId(),
      title: sanitizedTitle,
      description: sanitizedDesc,
      completed: false,
      createdAt: new Date()
    };

    const currentTasks = this.getTasks();
    const updatedTasks = [newTask, ...currentTasks];
    this.saveTasks(updatedTasks);
    return newTask;
  }

  /**
   * Actualiza una tarea existente asegurando integridad de datos.
   */
  public updateTask(updatedTask: Task): void {
    const currentTasks = this.getTasks();
    const index = currentTasks.findIndex(t => t.id === updatedTask.id);
    if (index !== -1) {
      const sanitized: Task = {
        ...updatedTask,
        title: updatedTask.title.trim().substring(0, 100),
        description: updatedTask.description ? updatedTask.description.trim().substring(0, 500) : ''
      };
      const updatedList = [...currentTasks];
      updatedList[index] = sanitized;
      this.saveTasks(updatedList);
    }
  }

  /**
   * Elimina una tarea por su ID.
   */
  public deleteTask(id: string): void {
    const currentTasks = this.getTasks();
    const filteredTasks = currentTasks.filter(t => t.id !== id);
    this.saveTasks(filteredTasks);
  }

  /**
   * Alterna el estado de completado.
   */
  public toggleComplete(id: string): void {
    const currentTasks = this.getTasks();
    const taskIndex = currentTasks.findIndex(t => t.id === id);
    if (taskIndex !== -1) {
      const updatedList = [...currentTasks];
      updatedList[taskIndex] = {
        ...updatedList[taskIndex],
        completed: !updatedList[taskIndex].completed
      };
      this.saveTasks(updatedList);
    }
  }

  /**
   * Limpia todas las tareas (acción de administración / menú).
   */
  public clearAllTasks(): void {
    this.saveTasks([]);
  }
}
