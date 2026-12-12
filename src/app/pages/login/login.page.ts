import { ChangeDetectorRef, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ToastController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  eyeOffOutline,
  eyeOutline,
  lockClosedOutline,
  logInOutline,
  mailOutline,
  personAddOutline,
  personOutline,
  shieldCheckmarkOutline,
} from 'ionicons/icons';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-login',
  templateUrl: './login.page.html',
  styleUrls: ['./login.page.scss'],
  standalone: false,
})
export class LoginPage {
  private authService = inject(AuthService);
  private router = inject(Router);
  private toastController = inject(ToastController);
  private cdr = inject(ChangeDetectorRef);

  public authMode: 'login' | 'register' = 'login';
  public fullName = '';
  public email = '';
  public password = '';
  public confirmPassword = '';
  public showPassword = false;
  public isSubmitting = false;
  public errorMessage = '';

  constructor() {
    addIcons({
      lockClosedOutline,
      logInOutline,
      personAddOutline,
      personOutline,
      mailOutline,
      eyeOutline,
      eyeOffOutline,
      shieldCheckmarkOutline,
    });
  }

  public onModeChange(): void {
    this.errorMessage = '';
    this.password = '';
    this.confirmPassword = '';
    this.showPassword = false;
  }

  public togglePasswordVisibility(): void {
    this.showPassword = !this.showPassword;
  }

  /**
   * Precarga las credenciales de prueba para agilizar la validación en dispositivo o navegador.
   */
  public fillDemoCredentials(): void {
    this.authMode = 'login';
    this.email = 'matias.perez@ipss.cl';
    this.password = 'Ipss2026!';
    this.errorMessage = '';
  }

  public async onSubmit(): Promise<void> {
    if (this.isSubmitting) {
      return;
    }
    this.errorMessage = '';

    if (this.authMode === 'register') {
      await this.handleRegister();
      return;
    }

    await this.handleLogin();
  }

  private async handleLogin(): Promise<void> {
    this.isSubmitting = true;
    try {
      const result = await this.authService.login(this.email, this.password);
      if (!result.ok) {
        this.errorMessage = result.message ?? 'No fue posible iniciar sesión.';
        return;
      }

      await this.presentToast(`Bienvenido, ${result.session?.fullName ?? 'usuario'}.`, 'success');
      // replaceUrl evita que el botón atrás vuelva al login con sesión iniciada (Stack Replace).
      await this.router.navigate(['/home'], { replaceUrl: true });
    } finally {
      this.isSubmitting = false;
      this.cdr.markForCheck();
    }
  }

  private async handleRegister(): Promise<void> {
    if (this.password !== this.confirmPassword) {
      this.errorMessage = 'Las contraseñas ingresadas no coinciden.';
      return;
    }

    this.isSubmitting = true;
    try {
      const result = await this.authService.register(this.fullName, this.email, this.password);
      if (!result.ok) {
        this.errorMessage = result.message ?? 'No fue posible crear la cuenta.';
        return;
      }

      await this.presentToast('Cuenta creada e iniciada correctamente.', 'success');
      await this.router.navigate(['/home'], { replaceUrl: true });
    } finally {
      this.isSubmitting = false;
      this.cdr.markForCheck();
    }
  }

  private async presentToast(message: string, color: 'success' | 'warning' | 'danger'): Promise<void> {
    const toast = await this.toastController.create({
      message,
      duration: 2000,
      color,
      position: 'bottom',
    });
    await toast.present();
  }
}
