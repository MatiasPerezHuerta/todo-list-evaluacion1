import { inject, Injectable } from '@angular/core';
import { AccuracyQuality, GeolocationCaptureResult } from '../models/peripheral.model';
import { TaskLocation } from '../models/task.model';
import { CAPACITOR_GEOLOCATION } from './capacitor-adapters';
import { DiagnosticsService } from './diagnostics.service';
import { PermissionService } from './permission.service';

@Injectable({
  providedIn: 'root',
})
export class GeolocationService {
  private permissionService = inject(PermissionService);
  private geolocation = inject(CAPACITOR_GEOLOCATION);
  private diagnostics = inject(DiagnosticsService);

  /**
   * Obtiene la posición GPS actual validando permisos, rango físico y precisión de lectura.
   */
  public async captureCurrentLocation(): Promise<GeolocationCaptureResult> {
    const currentStatus = await this.permissionService.getLocationPermissionStatus();
    if (currentStatus === 'denied') {
      this.diagnostics.warn('IPSS_GEO', 'Lectura GPS omitida por permiso denegado');
      return {
        ok: false,
        errorCode: 'PERMISSION_DENIED',
        message: 'El permiso de ubicación está denegado. Habilítalo en los ajustes del dispositivo o navegador.',
      };
    }

    if (currentStatus === 'prompt') {
      const requested = await this.permissionService.requestLocationPermission();
      if (requested === 'denied') {
        this.diagnostics.warn('IPSS_GEO', 'Usuario rechazó permiso de ubicación GPS');
        return {
          ok: false,
          errorCode: 'PERMISSION_DENIED',
          message: 'Permiso de ubicación rechazado. Puedes registrar la tarea sin coordenadas GPS.',
        };
      }
    }

    try {
      const position = await this.diagnostics.measureAsync('IPSS_GEO', 'getCurrentPosition', () =>
        this.geolocation.getCurrentPosition({
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: 30000,
        })
      );

      const coords = position?.coords;
      if (!coords || !this.areCoordinatesValid(coords.latitude, coords.longitude, coords.accuracy)) {
        this.diagnostics.warn('IPSS_GEO', 'Coordenadas GPS fuera de rango físico o inválidas');
        return {
          ok: false,
          errorCode: 'INVALID_DATA',
          message: 'Las coordenadas devueltas por el sensor GPS no son válidas.',
        };
      }

      const normalizedAccuracy = Math.round(coords.accuracy);
      const location: TaskLocation = {
        latitude: Number(coords.latitude.toFixed(6)),
        longitude: Number(coords.longitude.toFixed(6)),
        accuracy: normalizedAccuracy,
        capturedAt: new Date(position.timestamp || Date.now()).toISOString(),
        source: 'gps',
      };

      const quality = this.classifyAccuracy(normalizedAccuracy);
      this.diagnostics.info('IPSS_GEO', 'Ubicación GPS registrada', {
        accuracy: normalizedAccuracy,
        quality,
      });

      return {
        ok: true,
        location,
        quality,
      };
    } catch (error) {
      return this.mapGeolocationError(error);
    }
  }

  /**
   * Valida que latitud, longitud y margen de error cumplan rangos geográficos reales.
   */
  public areCoordinatesValid(latitude: number, longitude: number, accuracy: number): boolean {
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || !Number.isFinite(accuracy)) {
      return false;
    }
    if (latitude < -90 || latitude > 90) {
      return false;
    }
    if (longitude < -180 || longitude > 180) {
      return false;
    }
    if (accuracy < 0) {
      return false;
    }
    return true;
  }

  /**
   * Clasifica la calidad de precisión reportada por el receptor GPS en metros.
   */
  public classifyAccuracy(accuracyMeters: number): AccuracyQuality {
    if (accuracyMeters <= 25) {
      return 'high';
    }
    if (accuracyMeters <= 100) {
      return 'medium';
    }
    return 'low';
  }

  public formatCoordinates(location: TaskLocation): string {
    return `${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}`;
  }

  public getAccuracyLabel(accuracyMeters: number): string {
    const quality = this.classifyAccuracy(accuracyMeters);
    const labelMap: Record<AccuracyQuality, string> = {
      high: 'Alta',
      medium: 'Media',
      low: 'Baja',
    };
    return `${labelMap[quality]} (±${Math.round(accuracyMeters)} m)`;
  }

  private mapGeolocationError(error: unknown): GeolocationCaptureResult {
    const raw = error instanceof Error ? error.message : String(error);
    const normalized = raw.toLowerCase();
    const numericCode =
      typeof error === 'object' && error !== null && 'code' in error
        ? Number((error as { code?: unknown }).code)
        : undefined;

    if (
      numericCode === 1 ||
      normalized.includes('permission') ||
      normalized.includes('denied') ||
      normalized.includes('notallowed')
    ) {
      this.diagnostics.warn('IPSS_GEO', 'Acceso GPS denegado por navegador o sistema');
      return {
        ok: false,
        errorCode: 'PERMISSION_DENIED',
        message: 'Acceso a la ubicación denegado por el usuario o el sistema.',
      };
    }

    if (numericCode === 3 || normalized.includes('timeout')) {
      this.diagnostics.warn('IPSS_GEO', 'Timeout de señal GPS al solicitar posición');
      return {
        ok: false,
        errorCode: 'TIMEOUT',
        message: 'Tiempo de espera agotado al obtener señal GPS. Intenta nuevamente en un lugar despejado.',
      };
    }

    this.diagnostics.error('IPSS_GEO', 'Sensor GPS no disponible', { reason: raw });
    return {
      ok: false,
      errorCode: 'UNAVAILABLE',
      message: 'No fue posible obtener la ubicación GPS del dispositivo.',
    };
  }
}
