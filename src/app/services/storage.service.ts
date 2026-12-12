import { inject, Injectable } from '@angular/core';
import { CAPACITOR_PREFERENCES } from './capacitor-adapters';
import { CryptoService } from './crypto.service';
import { DiagnosticsService } from './diagnostics.service';

@Injectable({
  providedIn: 'root',
})
export class StorageService {
  private preferences = inject(CAPACITOR_PREFERENCES);
  private cryptoService = inject(CryptoService);
  private diagnostics = inject(DiagnosticsService);

  /**
   * Lee una cadena cruda desde Capacitor Preferences (SharedPreferences / UserDefaults / localStorage).
   */
  public async getRaw(key: string): Promise<string | null> {
    try {
      const { value } = await this.preferences.get({ key });
      return value;
    } catch (error) {
      this.diagnostics.error('IPSS_STORAGE', `Error al leer clave "${key}"`, {
        reason: error instanceof Error ? error.message : String(error),
      });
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
      this.diagnostics.error('IPSS_STORAGE', `Error al guardar clave "${key}"`, {
        reason: error instanceof Error ? error.message : String(error),
      });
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
      this.diagnostics.warn('IPSS_STORAGE', `Datos JSON corruptos para la clave "${key}"`);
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
      this.diagnostics.error('IPSS_STORAGE', `No se pudo serializar la clave "${key}"`, {
        reason: error instanceof Error ? error.message : String(error),
      });
      console.error(`No se pudo serializar la clave "${key}":`, error);
      return false;
    }
  }

  /**
   * Lee un objeto JSON cifrado con AES-GCM-256 y migra transparentemente datos planos heredados de EV2.
   */
  public async getEncryptedJson<T>(key: string, scope: string, fallback: T): Promise<T> {
    return await this.diagnostics.measureAsync('IPSS_STORAGE', `getEncryptedJson(${key})`, async () => {
      const raw = await this.getRaw(key);
      if (!raw) {
        return fallback;
      }

      const { data, needsReencrypt } = await this.cryptoService.decryptJson<T>(scope, raw, fallback);
      if (needsReencrypt && data !== fallback) {
        await this.setEncryptedJson(key, scope, data);
      }
      return data;
    });
  }

  /**
   * Cifra con AES-GCM-256 y persiste datos sensibles en Capacitor Preferences.
   */
  public async setEncryptedJson<T>(key: string, scope: string, data: T): Promise<boolean> {
    return await this.diagnostics.measureAsync('IPSS_STORAGE', `setEncryptedJson(${key})`, async () => {
      const encrypted = await this.cryptoService.encryptJson(scope, data);
      if (!encrypted) {
        return false;
      }
      return await this.setRaw(key, encrypted);
    });
  }

  /**
   * Elimina una clave específica del almacenamiento del dispositivo.
   */
  public async remove(key: string): Promise<void> {
    try {
      await this.preferences.remove({ key });
    } catch (error) {
      this.diagnostics.error('IPSS_STORAGE', `Error al eliminar clave "${key}"`, {
        reason: error instanceof Error ? error.message : String(error),
      });
      console.error(`Error al eliminar clave "${key}" en almacenamiento local:`, error);
    }
  }
}
