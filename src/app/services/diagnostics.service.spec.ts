import { TestBed } from '@angular/core/testing';
import { DiagnosticsService } from './diagnostics.service';

describe('DiagnosticsService (Logging estructurado y Profiling)', () => {
  let service: DiagnosticsService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(DiagnosticsService);
    service.setConsoleOutput(false);
    service.clear();
  });

  it('should redact sensitive metadata keys and base64 image payloads', () => {
    const entry = service.info('IPSS_SEC', 'Prueba de redacción', {
      password: 'mi-clave-secreta',
      authToken: 'jwt-123',
      photoPreview: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      safeCount: 3,
    });

    expect(entry.metadata?.['password']).toBe('[REDACTED]');
    expect(entry.metadata?.['authToken']).toBe('[REDACTED]');
    expect(entry.metadata?.['photoPreview']).toBe('[REDACTED_IMAGE]');
    expect(entry.metadata?.['safeCount']).toBe(3);
  });

  it('should measure async operations deterministically and warn on slow tasks', async () => {
    let clock = 1000;
    const now = () => clock;

    const fastResult = await service.measureAsync(
      'IPSS_PERF',
      'operacionRapida',
      async () => {
        clock += 25;
        return 'ok';
      },
      now
    );
    expect(fastResult).toBe('ok');

    await service.measureAsync(
      'IPSS_PERF',
      'operacionLenta',
      async () => {
        clock += 650;
        return true;
      },
      now
    );

    const summary = service.getSummary();
    expect(summary.total).toBe(2);
    expect(summary.warnings).toBe(1);
    expect(summary.maxDurationMs).toBe(650);
    expect(summary.avgDurationMs).toBe(337.5);
  });

  it('should bound the diagnostic log buffer to prevent memory leaks and support filtering', () => {
    for (let i = 0; i < 150; i++) {
      service.info('IPSS_TASK', `Evento ${i}`);
    }
    service.error('IPSS_CRYPTO', 'Fallo simulado');

    expect(service.getEntries().length).toBe(120);
    expect(service.getEntries('IPSS_CRYPTO', 'error').length).toBe(1);

    service.clear();
    expect(service.getEntries().length).toBe(0);
  });
});
