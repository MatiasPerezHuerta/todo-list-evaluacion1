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
   * Carga las tareas desde el almacenamiento local o inicializa con ejemplos.
   */
  private loadTasks(): void {
    try {
      const stored = localStorage.getItem(this.STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        const tasks: Task[] = parsed.map((item: any) => ({
          ...item,
          createdAt: new Date(item.createdAt)
        }));
        this.tasksSubject.next(tasks);
        return;
      }
    } catch (error) {
      console.error('Error al cargar tareas desde localStorage:', error);
    }

    // Tareas iniciales de ejemplo para demostrar funcionalidad de inmediato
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
        description: 'Implementar ion-header, ion-content, ion-list, ion-item, ion-input e ion-button.',
        completed: false,
        createdAt: new Date()
      },
      {
        id: '3',
        title: 'Elaborar informe técnico Evaluación 1',
        description: 'Documentar la arquitectura MVC, componentes UI y capturas de pantalla de la app.',
        completed: false,
        createdAt: new Date()
      }
    ];

    this.saveTasks(initialTasks);
  }

  /**
   * Guarda la lista de tareas en localStorage y actualiza el stream reactivo.
   */
  private saveTasks(tasks: Task[]): void {
    try {
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(tasks));
    } catch (error) {
      console.error('Error al guardar tareas en localStorage:', error);
    }
    this.tasksSubject.next(tasks);
  }

  /**
   * Obtiene una copia de la lista de tareas actual.
   */
  public getTasks(): Task[] {
    return this.tasksSubject.getValue();
  }

  /**
   * Agrega una nueva tarea a la lista.
   */
  public addTask(title: string, description: string): Task {
    const newTask: Task = {
      id: Date.now().toString(),
      title: title.trim(),
      description: description.trim(),
      completed: false,
      createdAt: new Date()
    };

    const currentTasks = this.getTasks();
    const updatedTasks = [newTask, ...currentTasks];
    this.saveTasks(updatedTasks);
    return newTask;
  }

  /**
   * Actualiza una tarea existente.
   */
  public updateTask(updatedTask: Task): void {
    const currentTasks = this.getTasks();
    const index = currentTasks.findIndex(t => t.id === updatedTask.id);
    if (index !== -1) {
      const updatedList = [...currentTasks];
      updatedList[index] = { ...updatedTask };
      this.saveTasks(updatedList);
    }
  }

  /**
   * Elimina una tarea por su identificador.
   */
  public deleteTask(id: string): void {
    const currentTasks = this.getTasks();
    const filteredTasks = currentTasks.filter(t => t.id !== id);
    this.saveTasks(filteredTasks);
  }

  /**
   * Alterna el estado de completado de una tarea.
   */
  public toggleComplete(id: string): void {
    const currentTasks = this.getTasks();
    const task = currentTasks.find(t => t.id === id);
    if (task) {
      task.completed = !task.completed;
      this.saveTasks([...currentTasks]);
    }
  }
}
