import { inject, Injectable } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { AuthResult, UserAccount, UserSession } from '../models/user.model';
import { CryptoService } from './crypto.service';
import { DiagnosticsService } from './diagnostics.service';
import { StorageService } from './storage.service';

const USERS_STORAGE_KEY = 'ipss_todo_users_v1';
const SESSION_STORAGE_KEY = 'ipss_todo_session_v1';
const USERS_CRYPTO_SCOPE = 'auth:users';
const SESSION_CRYPTO_SCOPE = 'auth:session';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 30_000;

interface FailedAttemptState {
  count: number;
  lockedUntil: number;
}

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private storageService = inject(StorageService);
  private cryptoService = inject(CryptoService);
  private diagnostics = inject(DiagnosticsService);

  private sessionSubject = new BehaviorSubject<UserSession | null>(null);
  public session$: Observable<UserSession | null> = this.sessionSubject.asObservable();

  private initPromise: Promise<void> | null = null;
  private failedAttempts = new Map<string, FailedAttemptState>();

  constructor() {
    void this.ensureInitialized();
  }

  /**
   * Garantiza la carga inicial de usuarios base y la restauración de sesión antes de activar rutas.
   */
  public ensureInitialized(): Promise<void> {
    if (!this.initPromise) {
      this.initPromise = this.initialize();
    }
    return this.initPromise;
  }

  public getCurrentSession(): UserSession | null {
    return this.sessionSubject.getValue();
  }

  public async isAuthenticated(): Promise<boolean> {
    await this.ensureInitialized();
    return this.sessionSubject.getValue() !== null;
  }

  /**
   * Registra una nueva cuenta local con salt aleatorio y PBKDF2-SHA256 (sin texto plano).
   */
  public async register(fullName: string, email: string, password: string): Promise<AuthResult> {
    await this.ensureInitialized();

    const cleanName = fullName.trim().substring(0, 80);
    const cleanEmail = email.trim().toLowerCase().substring(0, 120);

    if (cleanName.length < 2) {
      return { ok: false, message: 'Ingresa tu nombre completo (mínimo 2 caracteres).' };
    }
    if (!EMAIL_REGEX.test(cleanEmail)) {
      return { ok: false, message: 'Ingresa un correo electrónico válido.' };
    }
    if (password.length < 6 || password.length > 128) {
      return { ok: false, message: 'La contraseña debe tener entre 6 y 128 caracteres.' };
    }

    const users = await this.loadUsers();
    if (users.some((u) => u.email === cleanEmail)) {
      this.diagnostics.warn('IPSS_AUTH', 'Intento de registro con correo duplicado');
      return { ok: false, message: 'Ya existe una cuenta registrada con ese correo.' };
    }

    const salt = this.generateRandomHex(16);
    const passwordHash = await this.cryptoService.derivePasswordHash(password, salt);

    const newUser: UserAccount = {
      id: this.generateId(),
      fullName: cleanName,
      email: cleanEmail,
      passwordHash,
      salt,
      createdAt: new Date().toISOString(),
    };

    const saved = await this.storageService.setEncryptedJson(USERS_STORAGE_KEY, USERS_CRYPTO_SCOPE, [
      ...users,
      newUser,
    ]);
    if (!saved) {
      return { ok: false, message: 'No se pudo guardar la cuenta en el dispositivo.' };
    }

    const session = this.buildSession(newUser);
    await this.storageService.setEncryptedJson(SESSION_STORAGE_KEY, SESSION_CRYPTO_SCOPE, session);
    this.sessionSubject.next(session);
    this.diagnostics.info('IPSS_AUTH', 'Cuenta registrada e iniciada con cifrado local', {
      userId: newUser.id,
    });

    return { ok: true, session };
  }

  /**
   * Autentica un usuario local con protección contra fuerza bruta y migración transparente a PBKDF2.
   */
  public async login(
    email: string,
    password: string,
    nowMs: number = Date.now()
  ): Promise<AuthResult> {
    await this.ensureInitialized();

    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_REGEX.test(cleanEmail) || !password) {
      return { ok: false, message: 'Ingresa un correo válido y tu contraseña.' };
    }

    const lockRemainingSec = this.getRemainingLockoutSeconds(cleanEmail, nowMs);
    if (lockRemainingSec > 0) {
      this.diagnostics.warn('IPSS_SEC', 'Intento de login bloqueado por protección anti fuerza bruta', {
        remainingSec: lockRemainingSec,
      });
      return {
        ok: false,
        message: `Demasiados intentos fallidos. Espera ${lockRemainingSec} s antes de reintentar.`,
      };
    }

    const users = await this.loadUsers();
    const userIndex = users.findIndex((u) => u.email === cleanEmail);
    const user = userIndex >= 0 ? users[userIndex] : undefined;
    if (!user) {
      return this.registerFailedAttempt(cleanEmail, nowMs);
    }

    const verified = await this.verifyPasswordAndUpgradeIfLegacy(users, userIndex, password);
    if (!verified) {
      return this.registerFailedAttempt(cleanEmail, nowMs);
    }

    this.failedAttempts.delete(cleanEmail);
    const session = this.buildSession(user);
    await this.storageService.setEncryptedJson(SESSION_STORAGE_KEY, SESSION_CRYPTO_SCOPE, session);
    this.sessionSubject.next(session);
    this.diagnostics.info('IPSS_AUTH', 'Sesión iniciada correctamente', { userId: user.id });

    return { ok: true, session };
  }

  /**
   * Cierra la sesión activa limpiando el estado de usuario del almacenamiento de sesión.
   */
  public async logout(): Promise<void> {
    await this.ensureInitialized();
    await this.storageService.remove(SESSION_STORAGE_KEY);
    this.sessionSubject.next(null);
    this.diagnostics.info('IPSS_AUTH', 'Sesión cerrada limpiamente');
  }

  public getRemainingLockoutSeconds(email: string, nowMs: number = Date.now()): number {
    const cleanEmail = email.trim().toLowerCase();
    const state = this.failedAttempts.get(cleanEmail);
    if (!state || state.lockedUntil <= nowMs) {
      return 0;
    }
    return Math.ceil((state.lockedUntil - nowMs) / 1000);
  }

  private async verifyPasswordAndUpgradeIfLegacy(
    users: UserAccount[],
    userIndex: number,
    password: string
  ): Promise<boolean> {
    const user = users[userIndex];
    if (user.passwordHash.startsWith('pbkdf2$') || user.passwordHash.startsWith('fallback$')) {
      const computed = await this.cryptoService.derivePasswordHash(password, user.salt);
      return computed === user.passwordHash;
    }

    const legacyComputed = await this.cryptoService.deriveLegacySha256Hash(password, user.salt);
    if (legacyComputed !== user.passwordHash) {
      return false;
    }

    const upgradedSalt = this.generateRandomHex(16);
    const upgradedHash = await this.cryptoService.derivePasswordHash(password, upgradedSalt);
    const updatedUsers = [...users];
    updatedUsers[userIndex] = {
      ...user,
      salt: upgradedSalt,
      passwordHash: upgradedHash,
    };
    await this.storageService.setEncryptedJson(USERS_STORAGE_KEY, USERS_CRYPTO_SCOPE, updatedUsers);
    this.diagnostics.info('IPSS_SEC', 'Credencial heredada EV2 migrada a PBKDF2-SHA256', {
      userId: user.id,
    });
    return true;
  }

  private registerFailedAttempt(cleanEmail: string, nowMs: number): AuthResult {
    const prev = this.failedAttempts.get(cleanEmail);
    const baseCount = prev && prev.lockedUntil <= nowMs && prev.count >= MAX_FAILED_ATTEMPTS ? 0 : prev?.count ?? 0;
    const nextCount = baseCount + 1;

    if (nextCount >= MAX_FAILED_ATTEMPTS) {
      this.failedAttempts.set(cleanEmail, {
        count: nextCount,
        lockedUntil: nowMs + LOCKOUT_DURATION_MS,
      });
      this.diagnostics.warn('IPSS_SEC', 'Cuenta bloqueada temporalmente tras intentos fallidos consecutivos', {
        attempts: nextCount,
      });
      return {
        ok: false,
        message: `Demasiados intentos fallidos. Espera ${Math.ceil(LOCKOUT_DURATION_MS / 1000)} s antes de reintentar.`,
      };
    }

    this.failedAttempts.set(cleanEmail, { count: nextCount, lockedUntil: 0 });
    this.diagnostics.warn('IPSS_AUTH', 'Credenciales inválidas en intento de acceso', {
      attempts: nextCount,
    });
    return { ok: false, message: 'Correo o contraseña incorrectos.' };
  }

  private async initialize(): Promise<void> {
    const users = await this.loadUsers();
    if (users.length === 0) {
      await this.seedDefaultUser();
    }

    const storedSession = await this.storageService.getEncryptedJson<UserSession | null>(
      SESSION_STORAGE_KEY,
      SESSION_CRYPTO_SCOPE,
      null
    );
    if (storedSession && typeof storedSession.userId === 'string' && typeof storedSession.email === 'string') {
      const currentUsers = await this.loadUsers();
      const matchingUser = currentUsers.find((u) => u.id === storedSession.userId);
      if (matchingUser) {
        this.sessionSubject.next(storedSession);
        return;
      }
      await this.storageService.remove(SESSION_STORAGE_KEY);
    }

    this.sessionSubject.next(null);
  }

  private async seedDefaultUser(): Promise<void> {
    const salt = 'ipss2026demo01';
    const passwordHash = await this.cryptoService.derivePasswordHash('Ipss2026!', salt);
    const demoAccount: UserAccount = {
      id: 'demo-matias-ipss',
      fullName: 'Matías Pérez Huerta',
      email: 'matias.perez@ipss.cl',
      passwordHash,
      salt,
      createdAt: new Date().toISOString(),
    };
    await this.storageService.setEncryptedJson(USERS_STORAGE_KEY, USERS_CRYPTO_SCOPE, [demoAccount]);
  }

  private async loadUsers(): Promise<UserAccount[]> {
    const parsed = await this.storageService.getEncryptedJson<unknown>(
      USERS_STORAGE_KEY,
      USERS_CRYPTO_SCOPE,
      []
    );
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.filter(
      (item): item is UserAccount =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.fullName === 'string' &&
        typeof item.email === 'string' &&
        typeof item.passwordHash === 'string' &&
        typeof item.salt === 'string'
    );
  }

  private buildSession(user: UserAccount): UserSession {
    return {
      userId: user.id,
      fullName: user.fullName,
      email: user.email,
      signedInAt: new Date().toISOString(),
    };
  }

  private generateId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `usr-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
  }

  private generateRandomHex(byteLength: number): string {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(byteLength);
      crypto.getRandomValues(bytes);
      return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    }
    return `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`;
  }
}
