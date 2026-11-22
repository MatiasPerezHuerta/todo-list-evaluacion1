import { inject, Injectable } from '@angular/core';
import { CAPACITOR_PREFERENCES } from './capacitor-adapters';

@Injectable({
  providedIn: 'root',
})
export class StorageService {
  private preferences = inject(CAPACITOR_PREFERENCES);

  /**
   * Lee una cadena cruda desde Capacitor Preferences (SharedPreferences / UserDefaults / localStorage).
   */
  public async getRaw(key: string): Promise<string | null> {
    try {
      const { value } = await this.preferences.get({ key });
      return value;
    } catch (error) {
      console.error(`Error al leer clave "${key}" en almacenamiento local:`, error);
      return null;
    }
  }

  /**
   * Guarda una cadena cruda en almacenamiento local controlando errores de cuota o escritura.
   */
  public async setRaw(key: string, value: string): Promise<boolean> {
    try {
      await this.preferences.set({ key, value });
      return true;
    } catch (error) {
      console.error(`Error al guardar clave "${key}" en almacenamiento local:`, error);
      return false;
    }
  }

  /**
   * Lee y parsea de forma defensiva un valor JSON desde el almacenamiento del dispositivo.
   */
  public async getJson<T>(key: string, fallback: T): Promise<T> {
    const raw = await this.getRaw(key);
    if (!raw) {
      return fallback;
    }

    try {
      return JSON.parse(raw) as T;
    } catch (error) {
      console.error(`Datos JSON corruptos para la clave "${key}":`, error);
      return fallback;
    }
  }

  /**
   * Serializa y persiste un objeto JSON en Capacitor Preferences.
   */
  public async setJson<T>(key: string, data: T): Promise<boolean> {
    try {
      const serialized = JSON.stringify(data);
      return await this.setRaw(key, serialized);
    } catch (error) {
      console.error(`No se pudo serializar la clave "${key}":`, error);
      return false;
    }
  }

  /**
   * Elimina una clave específica del almacenamiento del dispositivo.
   */
  public async remove(key: string): Promise<void> {
    try {
      await this.preferences.remove({ key });
    } catch (error) {
      console.error(`Error al eliminar clave "${key}" en almacenamiento local:`, error);
    }
  }
}
