import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, RouterModule } from '@angular/router';
import { ToastController } from '@ionic/angular/lazy';
import { vi } from 'vitest';
import { AuthService } from '../../services/auth.service';
import { LoginPageModule } from './login.module';
import { LoginPage } from './login.page';

describe('LoginPage', () => {
  let component: LoginPage;
  let fixture: ComponentFixture<LoginPage>;
  let authService: AuthService;
  let router: Router;

  beforeEach(async () => {
    vi.restoreAllMocks();
    await TestBed.configureTestingModule({
      imports: [LoginPageModule, RouterModule.forRoot([])],
    }).compileComponents();

    fixture = TestBed.createComponent(LoginPage);
    component = fixture.componentInstance;
    authService = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
    fixture.detectChanges();
  });

  it('should create login page and fill demo credentials', () => {
    expect(component).toBeTruthy();
    component.fillDemoCredentials();
    expect(component.email).toBe('matias.perez@ipss.cl');
    expect(component.password).toBe('Ipss2026!');
  });

  it('should navigate to /home with replaceUrl=true on valid login', async () => {
    vi.spyOn(authService, 'login').mockResolvedValue({
      ok: true,
      session: {
        userId: 'demo-matias-ipss',
        fullName: 'Matías Pérez Huerta',
        email: 'matias.perez@ipss.cl',
        signedInAt: new Date().toISOString(),
      },
    });
    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const toastCtrl = TestBed.inject(ToastController);
    vi.spyOn(toastCtrl, 'create').mockResolvedValue({
      present: async () => undefined,
    } as unknown as HTMLIonToastElement);

    component.email = 'matias.perez@ipss.cl';
    component.password = 'Ipss2026!';
    await component.onSubmit();

    expect(navSpy).toHaveBeenCalledWith(['/home'], { replaceUrl: true });
  });

  it('should validate matching passwords before calling register', async () => {
    const regSpy = vi.spyOn(authService, 'register');
    component.authMode = 'register';
    component.fullName = 'Matías Pérez';
    component.email = 'nuevo@ipss.cl';
    component.password = '123456';
    component.confirmPassword = 'abcdef';

    await component.onSubmit();

    expect(component.errorMessage).toContain('no coinciden');
    expect(regSpy).not.toHaveBeenCalled();
  });
});
