import { inject, Injectable } from '@angular/core';
import { CAPACITOR_PREFERENCES } from './capacitor-adapters';
import { DiagnosticsService } from './diagnostics.service';

const DEVICE_KEY_STORAGE = 'ipss_todo_dk_v1';

export interface EncryptedEnvelope {
  v: 1;
  alg: 'AES-GCM-256' | 'FALLBACK-XOR';
  iv: string;
  ct: string;
  mac?: string;
}

@Injectable({
  providedIn: 'root',
})
export class CryptoService {
  private preferences = inject(CAPACITOR_PREFERENCES);
  private diagnostics = inject(DiagnosticsService);

  private cachedDeviceKeyBytes: Uint8Array | null = null;
  private derivedAesKeyCache = new Map<string, CryptoKey>();

  /**
   * Cifra un valor serializable usando AES-GCM-256 (HKDF-SHA256) sobre clave local del dispositivo.
   */
  public async encryptJson<T>(scope: string, data: T): Promise<string | null> {
    try {
      const plaintext = JSON.stringify(data);
      const keyBytes = await this.getOrCreateDeviceKeyBytes();

      if (this.hasWebCrypto()) {
        const aesKey = await this.getDerivedAesKey(scope, keyBytes);
        const iv = new Uint8Array(12);
        crypto.getRandomValues(iv);
        const encoded = new TextEncoder().encode(plaintext);
        const encryptedBuffer = await crypto.subtle.encrypt(
          { name: 'AES-GCM', iv },
          aesKey,
          encoded
        );

        const envelope: EncryptedEnvelope = {
          v: 1,
          alg: 'AES-GCM-256',
          iv: this.bytesToBase64(iv),
          ct: this.bytesToBase64(new Uint8Array(encryptedBuffer)),
        };
        return JSON.stringify(envelope);
      }

      const fallbackEnvelope = this.encryptFallback(scope, plaintext, keyBytes);
      return JSON.stringify(fallbackEnvelope);
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      this.diagnostics.error('IPSS_CRYPTO', 'Error al cifrar carga útil local', { scope, reason });
      return null;
    }
  }

  /**
   * Descifra una carga útil protegida. Soporta migración transparente desde JSON plano heredado (EV2).
   */
  public async decryptJson<T>(
    scope: string,
    raw: string,
    fallback: T
  ): Promise<{ data: T; needsReencrypt: boolean }> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      this.diagnostics.warn('IPSS_SEC', 'Contenido corrupto no JSON detectado en almacenamiento', { scope });
      return { data: fallback, needsReencrypt: false };
    }

    if (!this.isEncryptedEnvelope(parsed)) {
      return { data: parsed as T, needsReencrypt: true };
    }

    try {
      const keyBytes = await this.getOrCreateDeviceKeyBytes();
      if (parsed.alg === 'AES-GCM-256') {
        if (!this.hasWebCrypto()) {
          this.diagnostics.warn('IPSS_CRYPTO', 'Web Crypto no disponible para descifrar AES-GCM', { scope });
          return { data: fallback, needsReencrypt: false };
        }
        const aesKey = await this.getDerivedAesKey(scope, keyBytes);
        const ivBytes = this.base64ToBytes(parsed.iv);
        const ctBytes = this.base64ToBytes(parsed.ct);
        const decryptedBuffer = await crypto.subtle.decrypt(
          {
            name: 'AES-GCM',
            iv: new Uint8Array(ivBytes),
          },
          aesKey,
          new Uint8Array(ctBytes)
        );
        const decoded = new TextDecoder().decode(decryptedBuffer);
        return { data: JSON.parse(decoded) as T, needsReencrypt: false };
      }

      const decryptedFallback = this.decryptFallback(scope, parsed, keyBytes);
      if (decryptedFallback === null) {
        this.diagnostics.warn('IPSS_SEC', 'Fallo de integridad en payload cifrado (posible manipulación)', {
          scope,
        });
        return { data: fallback, needsReencrypt: false };
      }
      return { data: JSON.parse(decryptedFallback) as T, needsReencrypt: this.hasWebCrypto() };
    } catch {
      this.diagnostics.warn('IPSS_SEC', 'Fallo al descifrar datos protegidos (integridad inválida)', { scope });
      return { data: fallback, needsReencrypt: false };
    }
  }

  public isEncryptedEnvelope(value: unknown): value is EncryptedEnvelope {
    if (!value || typeof value !== 'object') {
      return false;
    }
    const candidate = value as Partial<EncryptedEnvelope>;
    return (
      candidate.v === 1 &&
      (candidate.alg === 'AES-GCM-256' || candidate.alg === 'FALLBACK-XOR') &&
      typeof candidate.iv === 'string' &&
      typeof candidate.ct === 'string'
    );
  }

  /**
   * Deriva el hash de contraseña con PBKDF2-SHA256 (Web Crypto) y respaldo determinista en entornos HTTP LAN.
   */
  public async derivePasswordHash(
    password: string,
    salt: string,
    iterations = 50_000
  ): Promise<string> {
    if (this.hasWebCrypto()) {
      const encoder = new TextEncoder();
      const baseKey = await crypto.subtle.importKey(
        'raw',
        encoder.encode(password),
        'PBKDF2',
        false,
        ['deriveBits']
      );
      const bits = await crypto.subtle.deriveBits(
        {
          name: 'PBKDF2',
          hash: 'SHA-256',
          salt: encoder.encode(`ipss-auth:${salt}`),
          iterations,
        },
        baseKey,
        256
      );
      const hex = this.bytesToHex(new Uint8Array(bits));
      return `pbkdf2$${iterations}$${hex}`;
    }

    return `fallback$${this.fallbackDigest(`${salt}:${password}`)}`;
  }

  /**
   * Calcula hash SHA-256 heredado de EV2 para verificar y migrar cuentas existentes sin romper acceso.
   */
  public async deriveLegacySha256Hash(password: string, salt: string): Promise<string> {
    const payload = `${salt}:${password}`;
    if (this.hasWebCrypto()) {
      const encoded = new TextEncoder().encode(payload);
      const buffer = await crypto.subtle.digest('SHA-256', encoded);
      return this.bytesToHex(new Uint8Array(buffer));
    }
    return this.fallbackDigest(payload);
  }

  public clearKeyCache(): void {
    this.cachedDeviceKeyBytes = null;
    this.derivedAesKeyCache.clear();
  }

  private async getOrCreateDeviceKeyBytes(): Promise<Uint8Array> {
    if (this.cachedDeviceKeyBytes) {
      return this.cachedDeviceKeyBytes;
    }

    try {
      const { value } = await this.preferences.get({ key: DEVICE_KEY_STORAGE });
      if (value && /^[0-9a-f]{64}$/i.test(value)) {
        this.cachedDeviceKeyBytes = this.hexToBytes(value);
        return this.cachedDeviceKeyBytes;
      }
    } catch {
      // Continuar generando nueva clave si no existe o falla lectura previa.
    }

    const generated = new Uint8Array(32);
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      crypto.getRandomValues(generated);
    } else {
      for (let i = 0; i < generated.length; i++) {
        generated[i] = Math.floor(Math.random() * 256);
      }
    }

    const hex = this.bytesToHex(generated);
    try {
      await this.preferences.set({ key: DEVICE_KEY_STORAGE, value: hex });
    } catch {
      // Mantiene clave en memoria aunque falle persistencia de la clave.
    }
    this.cachedDeviceKeyBytes = generated;
    return generated;
  }

  private async getDerivedAesKey(scope: string, deviceKeyBytes: Uint8Array): Promise<CryptoKey> {
    const cached = this.derivedAesKeyCache.get(scope);
    if (cached) {
      return cached;
    }

    const baseKey = await crypto.subtle.importKey(
      'raw',
      new Uint8Array(deviceKeyBytes),
      'HKDF',
      false,
      ['deriveKey']
    );
    const encoder = new TextEncoder();
    const derivedKey = await crypto.subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: encoder.encode('ipss-todo-storage-v1'),
        info: encoder.encode(scope),
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );

    this.derivedAesKeyCache.set(scope, derivedKey);
    return derivedKey;
  }

  private encryptFallback(scope: string, plaintext: string, keyBytes: Uint8Array): EncryptedEnvelope {
    const ivBytes = new Uint8Array(12);
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      crypto.getRandomValues(ivBytes);
    } else {
      for (let i = 0; i < ivBytes.length; i++) {
        ivBytes[i] = Math.floor(Math.random() * 256);
      }
    }
    const iv = this.bytesToHex(ivBytes);
    const plainBytes = new TextEncoder().encode(plaintext);
    const stream = this.expandKeyStream(scope, iv, keyBytes, plainBytes.length);
    const cipherBytes = new Uint8Array(plainBytes.length);
    for (let i = 0; i < plainBytes.length; i++) {
      cipherBytes[i] = plainBytes[i] ^ stream[i];
    }
    const ct = this.bytesToBase64(cipherBytes);
    const mac = this.fallbackDigest(`${scope}:${iv}:${ct}:${this.bytesToHex(keyBytes)}`);
    return { v: 1, alg: 'FALLBACK-XOR', iv, ct, mac };
  }

  private decryptFallback(scope: string, envelope: EncryptedEnvelope, keyBytes: Uint8Array): string | null {
    const expectedMac = this.fallbackDigest(
      `${scope}:${envelope.iv}:${envelope.ct}:${this.bytesToHex(keyBytes)}`
    );
    if (!envelope.mac || envelope.mac !== expectedMac) {
      return null;
    }
    const cipherBytes = this.base64ToBytes(envelope.ct);
    const stream = this.expandKeyStream(scope, envelope.iv, keyBytes, cipherBytes.length);
    const plainBytes = new Uint8Array(cipherBytes.length);
    for (let i = 0; i < cipherBytes.length; i++) {
      plainBytes[i] = cipherBytes[i] ^ stream[i];
    }
    return new TextDecoder().decode(plainBytes);
  }

  private expandKeyStream(scope: string, iv: string, keyBytes: Uint8Array, length: number): Uint8Array {
    const seed = `${scope}:${iv}:${this.bytesToHex(keyBytes)}`;
    const result = new Uint8Array(length);
    let offset = 0;
    let counter = 0;
    while (offset < length) {
      const block = this.fallbackDigest(`${seed}:${counter++}`);
      for (let i = 0; i < block.length && offset < length; i += 2) {
        result[offset++] = parseInt(block.slice(i, i + 2), 16);
      }
    }
    return result;
  }

  private hasWebCrypto(): boolean {
    return (
      typeof crypto !== 'undefined' &&
      Boolean(crypto.subtle) &&
      typeof TextEncoder !== 'undefined' &&
      typeof TextDecoder !== 'undefined'
    );
  }

  private bytesToHex(bytes: Uint8Array): string {
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  private hexToBytes(hex: string): Uint8Array {
    const result = new Uint8Array(hex.length / 2);
    for (let i = 0; i < result.length; i++) {
      result[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    }
    return result;
  }

  private bytesToBase64(bytes: Uint8Array): string {
    let binary = '';
    for (const byte of bytes) {
      binary += String.fromCharCode(byte);
    }
    return btoa(binary);
  }

  private base64ToBytes(base64: string): Uint8Array {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  private fallbackDigest(input: string): string {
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
