import { InjectionToken } from '@angular/core';
import { Camera } from '@capacitor/camera';
import { Geolocation } from '@capacitor/geolocation';
import { Preferences } from '@capacitor/preferences';

export interface PreferencesPluginAdapter {
  get: typeof Preferences.get;
  set: typeof Preferences.set;
  remove: typeof Preferences.remove;
}

export interface CameraPluginAdapter {
  checkPermissions: typeof Camera.checkPermissions;
  requestPermissions: typeof Camera.requestPermissions;
  getPhoto: typeof Camera.getPhoto;
}

export interface GeolocationPluginAdapter {
  checkPermissions: typeof Geolocation.checkPermissions;
  requestPermissions: typeof Geolocation.requestPermissions;
  getCurrentPosition: typeof Geolocation.getCurrentPosition;
}

// Encapsula los plugins Proxy de Capacitor tras abstracciones inyectables (principio DIP de SOLID).
export const CAPACITOR_PREFERENCES = new InjectionToken<PreferencesPluginAdapter>('CAPACITOR_PREFERENCES', {
  providedIn: 'root',
  factory: () => ({
    get: (options) => Preferences.get(options),
    set: (options) => Preferences.set(options),
    remove: (options) => Preferences.remove(options),
  }),
});

export const CAPACITOR_CAMERA = new InjectionToken<CameraPluginAdapter>('CAPACITOR_CAMERA', {
  providedIn: 'root',
  factory: () => ({
    checkPermissions: () => Camera.checkPermissions(),
    requestPermissions: (options) => Camera.requestPermissions(options),
    getPhoto: (options) => Camera.getPhoto(options),
  }),
});

export const CAPACITOR_GEOLOCATION = new InjectionToken<GeolocationPluginAdapter>('CAPACITOR_GEOLOCATION', {
  providedIn: 'root',
  factory: () => ({
    checkPermissions: () => Geolocation.checkPermissions(),
    requestPermissions: (options) => Geolocation.requestPermissions(options),
    getCurrentPosition: (options) => Geolocation.getCurrentPosition(options),
  }),
});
