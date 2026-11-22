import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

/**
 * Protege rutas privadas redirigiendo sin apilar historial cuando no existe sesión activa.
 */
export const authGuard: CanActivateFn = async () => {
  const authService = inject(AuthService);
  const router = inject(Router);

  const authenticated = await authService.isAuthenticated();
  return authenticated ? true : router.createUrlTree(['/login']);
};

/**
 * Evita volver a /login si el usuario ya inició sesión (equivale a Stack Replace).
 */
export const guestGuard: CanActivateFn = async () => {
  const authService = inject(AuthService);
  const router = inject(Router);

  const authenticated = await authService.isAuthenticated();
  return authenticated ? router.createUrlTree(['/home']) : true;
};
