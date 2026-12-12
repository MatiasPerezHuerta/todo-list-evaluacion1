import { Injectable } from '@angular/core';
import { environment } from '../../environments/environment';

export type DiagnosticLevel = 'debug' | 'info' | 'warn' | 'error';

export type DiagnosticTag =
  | 'IPSS_AUTH'
  | 'IPSS_STORAGE'
  | 'IPSS_CRYPTO'
  | 'IPSS_CAMERA'
  | 'IPSS_GEO'
  | 'IPSS_TASK'
  | 'IPSS_PERF'
  | 'IPSS_SEC';

export type DiagnosticMetadataValue = string | number | boolean;

export interface DiagnosticEntry {
  id: number;
  timestamp: string;
  level: DiagnosticLevel;
  tag: DiagnosticTag;
  message: string;
  durationMs?: number;
  metadata?: Record<string, DiagnosticMetadataValue>;
}

export interface DiagnosticSummary {
  total: number;
  warnings: number;
  errors: number;
  avgDurationMs: number;
  maxDurationMs: number;
}

const MAX_BUFFER_SIZE = 120;
const SLOW_OPERATION_MS = 500;
const SENSITIVE_KEY_REGEX = /pass|secret|token|key|salt|hash|dataurl|photo|base64|payload/i;

@Injectable({
  providedIn: 'root',
})
export class DiagnosticsService {
  private entries: DiagnosticEntry[] = [];
  private sequence = 0;
  private consoleOutputEnabled: boolean;

  constructor() {
    this.consoleOutputEnabled = this.detectConsoleDefault();
  }

  public setConsoleOutput(enabled: boolean): void {
    this.consoleOutputEnabled = enabled;
  }

  public log(
    level: DiagnosticLevel,
    tag: DiagnosticTag,
    message: string,
    metadata?: Record<string, unknown>,
    durationMs?: number
  ): DiagnosticEntry {
    const cleanMetadata = this.sanitizeMetadata(metadata);
    const entry: DiagnosticEntry = {
      id: ++this.sequence,
      timestamp: new Date().toISOString(),
      level,
      tag,
      message: String(message).slice(0, 240),
      ...(durationMs !== undefined ? { durationMs: Math.round(durationMs * 100) / 100 } : {}),
      ...(cleanMetadata ? { metadata: cleanMetadata } : {}),
    };

    this.entries.push(entry);
    if (this.entries.length > MAX_BUFFER_SIZE) {
      this.entries.shift();
    }

    this.emitToConsole(entry);
    return entry;
  }

  public debug(tag: DiagnosticTag, message: string, metadata?: Record<string, unknown>): DiagnosticEntry {
    return this.log('debug', tag, message, metadata);
  }

  public info(tag: DiagnosticTag, message: string, metadata?: Record<string, unknown>): DiagnosticEntry {
    return this.log('info', tag, message, metadata);
  }

  public warn(tag: DiagnosticTag, message: string, metadata?: Record<string, unknown>): DiagnosticEntry {
    return this.log('warn', tag, message, metadata);
  }

  public error(tag: DiagnosticTag, message: string, metadata?: Record<string, unknown>): DiagnosticEntry {
    return this.log('error', tag, message, metadata);
  }

  /**
   * Mide latencia de operaciones asíncronas para perfilado (profiling) sin exponer datos sensibles.
   */
  public async measureAsync<T>(
    tag: DiagnosticTag,
    operation: string,
    work: () => Promise<T>,
    nowMs: () => number = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())
  ): Promise<T> {
    const start = nowMs();
    try {
      const result = await work();
      const elapsed = Math.max(0, nowMs() - start);
      const level: DiagnosticLevel = elapsed >= SLOW_OPERATION_MS ? 'warn' : 'debug';
      this.log(level, tag, `${operation} completado`, { operation }, elapsed);
      return result;
    } catch (err) {
      const elapsed = Math.max(0, nowMs() - start);
      const errMsg = err instanceof Error ? err.message : String(err);
      this.log('error', tag, `${operation} falló`, { operation, reason: errMsg }, elapsed);
      throw err;
    }
  }

  public getEntries(tagFilter?: DiagnosticTag, levelFilter?: DiagnosticLevel): DiagnosticEntry[] {
    return this.entries.filter((entry) => {
      if (tagFilter && entry.tag !== tagFilter) {
        return false;
      }
      if (levelFilter && entry.level !== levelFilter) {
        return false;
      }
      return true;
    });
  }

  public getSummary(): DiagnosticSummary {
    const warnings = this.entries.filter((e) => e.level === 'warn').length;
    const errors = this.entries.filter((e) => e.level === 'error').length;
    const timings = this.entries
      .map((e) => e.durationMs)
      .filter((d): d is number => typeof d === 'number' && Number.isFinite(d));

    const avgDurationMs =
      timings.length > 0
        ? Math.round((timings.reduce((acc, val) => acc + val, 0) / timings.length) * 100) / 100
        : 0;
    const maxDurationMs = timings.length > 0 ? Math.max(...timings) : 0;

    return {
      total: this.entries.length,
      warnings,
      errors,
      avgDurationMs,
      maxDurationMs,
    };
  }

  public clear(): void {
    this.entries = [];
  }

  private sanitizeMetadata(
    metadata?: Record<string, unknown>
  ): Record<string, DiagnosticMetadataValue> | undefined {
    if (!metadata) {
      return undefined;
    }

    const sanitized: Record<string, DiagnosticMetadataValue> = {};
    for (const [key, rawValue] of Object.entries(metadata)) {
      if (typeof rawValue === 'string' && rawValue.startsWith('data:image/')) {
        sanitized[key] = '[REDACTED_IMAGE]';
        continue;
      }
      if (SENSITIVE_KEY_REGEX.test(key)) {
        sanitized[key] = '[REDACTED]';
        continue;
      }
      if (typeof rawValue === 'number' || typeof rawValue === 'boolean') {
        sanitized[key] = rawValue;
        continue;
      }
      if (typeof rawValue === 'string') {
        sanitized[key] = rawValue.slice(0, 120);
      }
    }

    return Object.keys(sanitized).length > 0 ? sanitized : undefined;
  }

  private emitToConsole(entry: DiagnosticEntry): void {
    if (!this.consoleOutputEnabled) {
      return;
    }

    const prefix = `[${entry.tag}] ${entry.message}`;
    const payload = entry.durationMs !== undefined
      ? { durationMs: entry.durationMs, ...entry.metadata }
      : entry.metadata;

    if (entry.level === 'error') {
      console.error(prefix, payload ?? '');
      return;
    }
    if (entry.level === 'warn') {
      console.warn(prefix, payload ?? '');
      return;
    }
    if (entry.level === 'info') {
      console.info(prefix, payload ?? '');
      return;
    }
    console.debug(prefix, payload ?? '');
  }

  private detectConsoleDefault(): boolean {
    if (environment.production) {
      return false;
    }
    if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) {
      return false;
    }
    return true;
  }
}
