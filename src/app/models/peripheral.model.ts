import { TaskLocation, TaskPhoto } from './task.model';

export type PeripheralPermissionStatus = 'granted' | 'denied' | 'prompt';

export type PeripheralErrorCode =
  | 'PERMISSION_DENIED'
  | 'CANCELLED'
  | 'TIMEOUT'
  | 'UNAVAILABLE'
  | 'INVALID_DATA';

export interface CameraCaptureResult {
  ok: boolean;
  photo?: TaskPhoto;
  errorCode?: PeripheralErrorCode;
  message?: string;
}

export type AccuracyQuality = 'high' | 'medium' | 'low';

export interface GeolocationCaptureResult {
  ok: boolean;
  location?: TaskLocation;
  quality?: AccuracyQuality;
  errorCode?: PeripheralErrorCode;
  message?: string;
}
