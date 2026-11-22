import { inject, Injectable } from '@angular/core';
import { PeripheralPermissionStatus } from '../models/peripheral.model';
import { CAPACITOR_CAMERA, CAPACITOR_GEOLOCATION } from './capacitor-adapters';

@Injectable({
  providedIn: 'root',
})
export class PermissionService {
  private camera = inject(CAPACITOR_CAMERA);
  private geolocation = inject(CAPACITOR_GEOLOCATION);

  /**
   * Normaliza estados de Capacitor ('granted', 'limited', 'denied', 'prompt', 'prompt-with-rationale').
   */
  public normalizeStatus(rawState: string | undefined): PeripheralPermissionStatus {
    if (rawState === 'granted' || rawState === 'limited') {
      return 'granted';
    }
    if (rawState === 'denied') {
      return 'denied';
    }
    return 'prompt';
  }

  /**
   * Consulta el estado actual del permiso de cámara sin disparar el cuadro nativo del sistema.
   */
  public async getCameraPermissionStatus(): Promise<PeripheralPermissionStatus> {
    try {
      const status = await this.camera.checkPermissions();
      return this.normalizeStatus(status.camera);
    } catch {
      return await this.queryBrowserPermission('camera');
    }
  }

  /**
   * Solicita permiso explícito de cámara de forma incremental cuando el usuario activa la captura.
   */
  public async requestCameraPermission(): Promise<PeripheralPermissionStatus> {
    try {
      const status = await this.camera.requestPermissions({ permissions: ['camera'] });
      return this.normalizeStatus(status.camera);
    } catch (error) {
      if (this.isNotImplementedError(error)) {
        return 'granted';
      }
      return 'denied';
    }
  }

  /**
   * Consulta el estado actual del permiso de geolocalización (fino o aproximado).
   */
  public async getLocationPermissionStatus(): Promise<PeripheralPermissionStatus> {
    try {
      const status = await this.geolocation.checkPermissions();
      const fine = this.normalizeStatus(status.location);
      if (fine === 'granted') {
        return 'granted';
      }
      const coarse = this.normalizeStatus(status.coarseLocation);
      if (coarse === 'granted') {
        return 'granted';
      }
      if (fine === 'denied' && coarse === 'denied') {
        return 'denied';
      }
      return 'prompt';
    } catch {
      return await this.queryBrowserPermission('geolocation');
    }
  }

  /**
   * Solicita permiso de ubicación al sistema operativo o navegador solo al usar la función GPS.
   */
  public async requestLocationPermission(): Promise<PeripheralPermissionStatus> {
    try {
      const status = await this.geolocation.requestPermissions({ permissions: ['location'] });
      const fine = this.normalizeStatus(status.location);
      if (fine === 'granted') {
        return 'granted';
      }
      return this.normalizeStatus(status.coarseLocation);
    } catch (error) {
      if (this.isNotImplementedError(error)) {
        return await this.queryBrowserPermission('geolocation');
      }
      return 'denied';
    }
  }

  private async queryBrowserPermission(name: 'camera' | 'geolocation'): Promise<PeripheralPermissionStatus> {
    if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
      return 'prompt';
    }

    try {
      const result = await navigator.permissions.query({ name: name as PermissionName });
      return this.normalizeStatus(result.state);
    } catch {
      return 'prompt';
    }
  }

  private isNotImplementedError(error: unknown): boolean {
    const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
    return message.includes('not implemented') || message.includes('unimplemented');
  }
}
