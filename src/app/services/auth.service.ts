import { inject, Injectable } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { AuthResult, UserAccount, UserSession } from '../models/user.model';
import { StorageService } from './storage.service';

const USERS_STORAGE_KEY = 'ipss_todo_users_v1';
const SESSION_STORAGE_KEY = 'ipss_todo_session_v1';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private storageService = inject(StorageService);

  private sessionSubject = new BehaviorSubject<UserSession | null>(null);
  public session$: Observable<UserSession | null> = this.sessionSubject.asObservable();

  private initPromise: Promise<void> | null = null;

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
   * Registra una nueva cuenta local con salt aleatorio y hash SHA-256 (sin texto plano).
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
      return { ok: false, message: 'Ya existe una cuenta registrada con ese correo.' };
    }

    const salt = this.generateRandomHex(16);
    const passwordHash = await this.hashPassword(password, salt);

    const newUser: UserAccount = {
      id: this.generateId(),
      fullName: cleanName,
      email: cleanEmail,
      passwordHash,
      salt,
      createdAt: new Date().toISOString(),
    };

    const saved = await this.storageService.setJson(USERS_STORAGE_KEY, [...users, newUser]);
    if (!saved) {
      return { ok: false, message: 'No se pudo guardar la cuenta en el dispositivo.' };
    }

    const session = this.buildSession(newUser);
    await this.storageService.setJson(SESSION_STORAGE_KEY, session);
    this.sessionSubject.next(session);

    return { ok: true, session };
  }

  /**
   * Autentica un usuario local validando su hash y establece su sesión aislada.
   */
  public async login(email: string, password: string): Promise<AuthResult> {
    await this.ensureInitialized();

    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_REGEX.test(cleanEmail) || !password) {
      return { ok: false, message: 'Ingresa un correo válido y tu contraseña.' };
    }

    const users = await this.loadUsers();
    const user = users.find((u) => u.email === cleanEmail);
    if (!user) {
      return { ok: false, message: 'Correo o contraseña incorrectos.' };
    }

    const computedHash = await this.hashPassword(password, user.salt);
    if (computedHash !== user.passwordHash) {
      return { ok: false, message: 'Correo o contraseña incorrectos.' };
    }

    const session = this.buildSession(user);
    await this.storageService.setJson(SESSION_STORAGE_KEY, session);
    this.sessionSubject.next(session);

    return { ok: true, session };
  }

  /**
   * Cierra la sesión activa limpiando el estado de usuario del almacenamiento de sesión.
   */
  public async logout(): Promise<void> {
    await this.ensureInitialized();
    await this.storageService.remove(SESSION_STORAGE_KEY);
    this.sessionSubject.next(null);
  }

  private async initialize(): Promise<void> {
    const users = await this.loadUsers();
    if (users.length === 0) {
      await this.seedDefaultUser();
    }

    const storedSession = await this.storageService.getJson<UserSession | null>(SESSION_STORAGE_KEY, null);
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
    const passwordHash = await this.hashPassword('Ipss2026!', salt);
    const demoAccount: UserAccount = {
      id: 'demo-matias-ipss',
      fullName: 'Matías Pérez Huerta',
      email: 'matias.perez@ipss.cl',
      passwordHash,
      salt,
      createdAt: new Date().toISOString(),
    };
    await this.storageService.setJson(USERS_STORAGE_KEY, [demoAccount]);
  }

  private async loadUsers(): Promise<UserAccount[]> {
    const parsed = await this.storageService.getJson<unknown>(USERS_STORAGE_KEY, []);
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

  private async hashPassword(password: string, salt: string): Promise<string> {
    const payload = `${salt}:${password}`;
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
      const encoded = new TextEncoder().encode(payload);
      const buffer = await crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
    }

    // Fallback determinista para entornos sin Web Crypto (p. ej. HTTP sin localhost en pruebas LAN).
    return this.fallbackHash(payload);
  }

  private fallbackHash(input: string): string {
    let h1 = 0xdeadbeef;
    let h2 = 0x41c6ce57;
    for (let i = 0; i < input.length; i++) {
      const ch = input.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  }
}
