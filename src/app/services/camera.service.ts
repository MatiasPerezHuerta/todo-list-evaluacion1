import { inject, Injectable } from '@angular/core';
import { CameraResultType, CameraSource } from '@capacitor/camera';
import { CameraCaptureResult } from '../models/peripheral.model';
import { TaskPhoto } from '../models/task.model';
import { CAPACITOR_CAMERA } from './capacitor-adapters';
import { DiagnosticsService } from './diagnostics.service';
import { PermissionService } from './permission.service';

const VALID_IMAGE_DATA_URL_REGEX = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i;
const MAX_STORED_BYTES = 1_500_000;
const OPTIMIZE_THRESHOLD_BYTES = 180_000;
const IMAGE_DECODE_TIMEOUT_MS = 5_000;

@Injectable({
  providedIn: 'root',
})
export class CameraService {
  private permissionService = inject(PermissionService);
  private camera = inject(CAPACITOR_CAMERA);
  private diagnostics = inject(DiagnosticsService);

  /**
   * Captura una imagen desde la cámara validando permisos incrementales, formato y peso final.
   */
  public async captureTaskPhoto(source: CameraSource = CameraSource.Camera): Promise<CameraCaptureResult> {
    const currentStatus = await this.permissionService.getCameraPermissionStatus();
    if (currentStatus === 'denied') {
      this.diagnostics.warn('IPSS_CAMERA', 'Captura abortada por permiso de cámara denegado');
      return {
        ok: false,
        errorCode: 'PERMISSION_DENIED',
        message: 'El permiso de cámara está denegado. Habilítalo en los ajustes del dispositivo o navegador.',
      };
    }

    if (currentStatus === 'prompt') {
      const requested = await this.permissionService.requestCameraPermission();
      if (requested === 'denied') {
        this.diagnostics.warn('IPSS_CAMERA', 'Usuario rechazó permiso de cámara');
        return {
          ok: false,
          errorCode: 'PERMISSION_DENIED',
          message: 'Permiso de cámara rechazado. Puedes guardar la tarea sin fotografía adjunta.',
        };
      }
    }

    try {
      const captured = await this.camera.getPhoto({
        quality: 80,
        width: 1024,
        allowEditing: false,
        resultType: CameraResultType.DataUrl,
        source,
      });

      const rawDataUrl = captured.dataUrl?.trim() ?? '';
      if (!this.isValidImageDataUrl(rawDataUrl)) {
        this.diagnostics.warn('IPSS_SEC', 'Carga útil de imagen inválida o MIME no permitido');
        return {
          ok: false,
          errorCode: 'INVALID_DATA',
          message: 'La imagen capturada no tiene un formato válido (JPEG, PNG o WebP).',
        };
      }

      const initialBytes = this.estimateDataUrlBytes(rawDataUrl);
      const optimizedDataUrl = await this.diagnostics.measureAsync(
        'IPSS_PERF',
        'optimizeDataUrl',
        () => this.optimizeDataUrl(rawDataUrl)
      );
      const sizeBytes = this.estimateDataUrlBytes(optimizedDataUrl);

      if (sizeBytes > MAX_STORED_BYTES) {
        return {
          ok: false,
          errorCode: 'INVALID_DATA',
          message: 'La imagen supera el límite permitido para almacenamiento local seguro.',
        };
      }

      const photo: TaskPhoto = {
        dataUrl: optimizedDataUrl,
        format: this.extractFormat(optimizedDataUrl),
        capturedAt: new Date().toISOString(),
        sizeBytes,
      };

      this.diagnostics.info('IPSS_CAMERA', 'Fotografía capturada y optimizada', {
        initialBytes,
        finalBytes: sizeBytes,
        format: photo.format,
      });
      return { ok: true, photo };
    } catch (error) {
      return this.mapCaptureError(error);
    }
  }

  /**
   * Verifica que la cadena corresponda estrictamente a un DataURL base64 de imagen segura.
   */
  public isValidImageDataUrl(dataUrl: string): boolean {
    return VALID_IMAGE_DATA_URL_REGEX.test(dataUrl);
  }

  /**
   * Estima el tamaño real en bytes a partir del payload base64.
   */
  public estimateDataUrlBytes(dataUrl: string): number {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) {
      return 0;
    }
    const base64 = dataUrl.slice(commaIdx + 1);
    const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
    return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
  }

  /**
   * Formatea el peso de la imagen para mostrarlo en la interfaz.
   */
  public formatPhotoSize(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes <= 0) {
      return '0 KB';
    }
    if (bytes < 1024) {
      return `${bytes} B`;
    }
    return `${Math.round(bytes / 1024)} KB`;
  }

  /**
   * Reduce resolución y compresión JPEG liberando memoria del canvas tras exportar.
   */
  private async optimizeDataUrl(dataUrl: string): Promise<string> {
    if (
      this.estimateDataUrlBytes(dataUrl) <= OPTIMIZE_THRESHOLD_BYTES ||
      typeof document === 'undefined' ||
      typeof Image === 'undefined'
    ) {
      return dataUrl;
    }

    return await new Promise<string>((resolve) => {
      const img = new Image();
      let settled = false;
      const timerId = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve(dataUrl);
        }
      }, IMAGE_DECODE_TIMEOUT_MS);

      const finish = (value: string) => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timerId);
        resolve(value);
      };

      img.onload = () => {
        const canvas = document.createElement('canvas');
        try {
          const maxSide = 960;
          const scale = Math.min(1, maxSide / Math.max(img.width || maxSide, img.height || maxSide));
          const targetWidth = Math.max(1, Math.round(img.width * scale));
          const targetHeight = Math.max(1, Math.round(img.height * scale));

          canvas.width = targetWidth;
          canvas.height = targetHeight;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            finish(dataUrl);
            return;
          }

          ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
          const compressed = canvas.toDataURL('image/jpeg', 0.72);
          finish(this.isValidImageDataUrl(compressed) ? compressed : dataUrl);
        } catch {
          finish(dataUrl);
        } finally {
          canvas.width = 0;
          canvas.height = 0;
        }
      };
      img.onerror = () => finish(dataUrl);
      img.src = dataUrl;
    });
  }

  private extractFormat(dataUrl: string): string {
    const match = /^data:image\/([a-z0-9+.-]+);base64,/i.exec(dataUrl);
    return match ? match[1].toLowerCase() : 'jpeg';
  }

  private mapCaptureError(error: unknown): CameraCaptureResult {
    const raw = error instanceof Error ? error.message : String(error);
    const normalized = raw.toLowerCase();

    if (
      normalized.includes('cancel') ||
      normalized.includes('dismiss') ||
      normalized.includes('no image')
    ) {
      this.diagnostics.info('IPSS_CAMERA', 'Captura cancelada por el usuario');
      return {
        ok: false,
        errorCode: 'CANCELLED',
        message: 'Captura cancelada por el usuario.',
      };
    }

    if (
      normalized.includes('permission') ||
      normalized.includes('denied') ||
      normalized.includes('notallowed')
    ) {
      this.diagnostics.warn('IPSS_CAMERA', 'Acceso a cámara denegado por navegador o sistema');
      return {
        ok: false,
        errorCode: 'PERMISSION_DENIED',
        message: 'Acceso a la cámara denegado por el usuario o el sistema.',
      };
    }

    this.diagnostics.error('IPSS_CAMERA', 'Fallo de hardware o cámara no disponible', { reason: raw });
    return {
      ok: false,
      errorCode: 'UNAVAILABLE',
      message: 'No se pudo acceder a la cámara en este dispositivo o navegador.',
    };
  }
}
