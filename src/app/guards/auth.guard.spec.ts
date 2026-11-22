import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { vi } from 'vitest';
import { AuthService } from '../services/auth.service';
import { authGuard, guestGuard } from './auth.guard';

describe('Auth Guards (Stack Replace y protección de rutas)', () => {
  let authService: AuthService;
  let router: Router;
  const mockRoute = {} as ActivatedRouteSnapshot;
  const mockState = { url: '/home' } as RouterStateSnapshot;

  beforeEach(() => {
    vi.restoreAllMocks();
    TestBed.configureTestingModule({});
    authService = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
  });

  it('authGuard should allow navigation when authenticated and redirect to /login otherwise', async () => {
    vi.spyOn(authService, 'isAuthenticated').mockResolvedValueOnce(true);
    const allowed = await TestBed.runInInjectionContext(() => authGuard(mockRoute, mockState));
    expect(allowed).toBe(true);

    vi.spyOn(authService, 'isAuthenticated').mockResolvedValueOnce(false);
    const denied = await TestBed.runInInjectionContext(() => authGuard(mockRoute, mockState));
    expect(denied instanceof UrlTree).toBe(true);
    expect(router.serializeUrl(denied as UrlTree)).toBe('/login');
  });

  it('guestGuard should redirect authenticated users to /home', async () => {
    vi.spyOn(authService, 'isAuthenticated').mockResolvedValueOnce(true);
    const result = await TestBed.runInInjectionContext(() => guestGuard(mockRoute, mockState));
    expect(result instanceof UrlTree).toBe(true);
    expect(router.serializeUrl(result as UrlTree)).toBe('/home');
  });
});
