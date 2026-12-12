import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const PROJECT_ROOT = process.cwd();
const WWW_DIR = path.join(PROJECT_ROOT, 'www');
const ARTIFACTS_DIR = path.join(PROJECT_ROOT, 'e2e', 'artifacts');

function resolveChromiumExecutable() {
  const candidates = [];
  if (process.env.PLAYWRIGHT_CHROMIUM_PATH) {
    candidates.push(process.env.PLAYWRIGHT_CHROMIUM_PATH);
  }

  try {
    const pwDefault = chromium.executablePath();
    if (pwDefault) {
      candidates.push(pwDefault);
    }
  } catch {
    // Continuar con autodetección en rutas estándar del sistema.
  }

  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const pwCacheDirs = [
    path.join(localAppData, 'ms-playwright'),
    path.join(os.homedir(), '.cache', 'ms-playwright'),
    path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright'),
  ];
  for (const cacheDir of pwCacheDirs) {
    if (!fs.existsSync(cacheDir)) {
      continue;
    }
    const entries = fs
      .readdirSync(cacheDir)
      .filter((d) => d.startsWith('chromium-'))
      .sort()
      .reverse();
    for (const dir of entries) {
      candidates.push(
        path.join(cacheDir, dir, 'chrome-win64', 'chrome.exe'),
        path.join(cacheDir, dir, 'chrome-win', 'chrome.exe'),
        path.join(cacheDir, dir, 'chrome-linux', 'chrome'),
        path.join(cacheDir, dir, 'chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium')
      );
    }
  }

  candidates.push(
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  );

  return candidates.find((p) => p && fs.existsSync(p)) || null;
}

const CHROMIUM_PATH = resolveChromiumExecutable();

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      let filePath = path.join(rootDir, urlPath === '/' ? 'index.html' : urlPath);

      if (!filePath.startsWith(rootDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(rootDir, 'index.html');
      }

      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function setIonInput(page, testId, value) {
  const input = page.locator(`[data-testid="${testId}"] input`).first();
  await input.waitFor({ state: 'visible', timeout: 10000 });
  await input.fill(value);
  await input.dispatchEvent('change');
  await page.waitForTimeout(80);
}

async function run() {
  if (!fs.existsSync(WWW_DIR)) {
    throw new Error(`No existe la carpeta compilada "${WWW_DIR}". Ejecuta primero "npm run build".`);
  }
  if (!CHROMIUM_PATH || !fs.existsSync(CHROMIUM_PATH)) {
    throw new Error(
      'No se encontró un binario Chromium/Chrome/Edge compatible. Instala Playwright Chromium o define PLAYWRIGHT_CHROMIUM_PATH.'
    );
  }

  fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
  const { server, baseUrl } = await startStaticServer(WWW_DIR);
  const browser = await chromium.launch({
    executablePath: CHROMIUM_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });

  const report = {
    executedAt: new Date().toISOString(),
    browserVersion: browser.version(),
    scenarios: [],
    passed: 0,
    failed: 0,
  };

  try {
    // ------------------------------------------------------------------
    // ESCENARIO 1: Android Material Design (Pixel 7, 412x915, GPS + Offline + CDP)
    // ------------------------------------------------------------------
    {
      const consoleErrors = [];
      const pageErrors = [];
      const context = await browser.newContext({
        viewport: { width: 412, height: 915 },
        deviceScaleFactor: 2.6,
        isMobile: true,
        hasTouch: true,
        userAgent:
          'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
        geolocation: { latitude: -33.44889, longitude: -70.669265, accuracy: 12 },
        permissions: ['geolocation'],
      });
      const page = await context.newPage();
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });
      page.on('pageerror', (err) => pageErrors.push(err.message));

      const cdp = await context.newCDPSession(page);
      await cdp.send('Performance.enable');

      const startTime = Date.now();

      // 1) Guard protection /home -> /login
      await page.goto(`${baseUrl}/home?ionic:mode=md`, { waitUntil: 'networkidle' });
      await page.waitForURL('**/login**');
      const loginHistoryLen = await page.evaluate(() => window.history.length);
      const isMdMode = await page.evaluate(() => document.documentElement.classList.contains('md'));
      assert.equal(isMdMode, true, 'Debe activarse modo Android Material Design (md)');

      // 2) Brute-force protection (5 intentos fallidos)
      await setIonInput(page, 'login-email', 'matias.perez@ipss.cl');
      for (let i = 0; i < 5; i++) {
        await setIonInput(page, 'login-password', `ClaveMala${i}`);
        await page.locator('[data-testid="login-submit"]').click();
        await page.locator('[data-testid="login-error"]').waitFor({ state: 'visible' });
      }
      const lockMsg = await page.locator('[data-testid="login-error"]').textContent();
      assert.ok(lockMsg && lockMsg.includes('Demasiados intentos'), `Bloqueo esperado, obtenido: ${lockMsg}`);

      // 3) Verificar ingreso con cuenta aislada nueva en Android y luego modo offline + GPS
      await page.locator('[data-testid="tab-register"]').click();
      await setIonInput(page, 'register-fullname', 'Matías QA Android');
      await setIonInput(page, 'login-email', 'qa.android@ipss.cl');
      await setIonInput(page, 'login-password', 'IpssQa2026!');
      await setIonInput(page, 'register-confirm-password', 'IpssQa2026!');
      await page.locator('[data-testid="login-submit"]').click();
      await page.waitForURL('**/home**');

      // 4) Verificar Stack Replace (reemplaza /login en historial y guestGuard bloquea retorno)
      const homeHistoryLen = await page.evaluate(() => window.history.length);
      assert.equal(homeHistoryLen, loginHistoryLen, 'Stack Replace no debe apilar /login en el historial');
      await page.goto(`${baseUrl}/login?ionic:mode=md`, { waitUntil: 'networkidle' });
      await page.waitForURL('**/home**');
      assert.ok(page.url().includes('/home'), 'guestGuard + Stack Replace deben mantener la sesión en /home');

      // 5) Captura GPS simulado + creación de tarea
      await page.locator('[data-testid="capture-gps-btn"]').click();
      await page.locator('.location-preview-row').waitFor({ state: 'visible', timeout: 8000 });
      const gpsPreviewText = await page.locator('.location-preview-row').textContent();
      assert.ok(gpsPreviewText?.includes('-33.44889'), 'Debe mostrar latitud simulada -33.44889');

      await setIonInput(page, 'task-title-input', 'Auditoría tablero eléctrico');
      await setIonInput(page, 'task-desc-input', 'Prueba E2E Android MD con GPS simulado');
      await page.locator('[data-testid="task-save-btn"]').click();
      await page.locator('[data-testid="task-item"]').first().waitFor({ state: 'visible' });

      // 6) Simulación Offline + Edición + Filtros + Recarga
      await context.setOffline(true);
      await page.locator('[data-testid="task-edit-btn"]').first().click();
      await setIonInput(page, 'edit-title-input', 'Auditoría tablero eléctrico (Validado)');
      await page.locator('[data-testid="edit-save-btn"]').click();
      await page.waitForTimeout(300);

      await page.locator('[data-testid="task-toggle-checkbox"]').first().click();
      await page.waitForTimeout(250);
      await page.locator('[data-testid="filter-completed"]').click();
      await page.waitForTimeout(150);
      const completedCount = await page.locator('[data-testid="task-item"]').count();
      assert.equal(completedCount, 1, 'Debe mostrar 1 tarea completada en filtro Listas');

      await page.locator('[data-testid="filter-all"]').click();
      // Auditoría de almacenamiento cifrado mientras la app continúa offline (sin red)
      const storageAudit = await page.evaluate(() => {
        const dump = {};
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.includes('ipss_todo')) {
            dump[k] = localStorage.getItem(k) || '';
          }
        }
        return dump;
      });
      const serializedDump = JSON.stringify(storageAudit);
      assert.ok(serializedDump.includes('AES-GCM-256'), 'Storage local debe usar cifrado AES-GCM-256');
      assert.ok(!serializedDump.includes('Auditoría tablero'), 'El título de tarea NO debe estar en texto plano');
      assert.ok(!serializedDump.includes('-33.44889'), 'Las coordenadas GPS NO deben estar en texto plano');

      // Reconexión y recarga para validar persistencia de los cambios efectuados offline
      await context.setOffline(false);
      await page.reload({ waitUntil: 'networkidle' });
      await page.locator('[data-testid="task-item"]').first().waitFor({ state: 'visible' });
      const reloadedTitle = await page.locator('[data-testid="task-item"] .task-title').first().textContent();
      assert.ok(reloadedTitle?.includes('Validado'), 'Debe persistir el título editado offline tras recarga');

      // 8) Verificar panel Diagnóstico y Seguridad desde menú lateral
      await page.locator('ion-menu-button').click();
      await page.waitForTimeout(350);
      await page.locator('[data-testid="menu-diagnostics-btn"]').click();
      await page.locator('.diagnostics-summary-card').waitFor({ state: 'visible' });
      const diagText = await page.locator('.diagnostics-summary-card').textContent();
      assert.ok(diagText?.includes('AES-GCM-256'), 'Modal de diagnóstico debe confirmar protección AES-GCM-256');
      await page.locator('[data-testid="close-diagnostics-btn"]').click();
      await page.waitForTimeout(250);

      // 9) Verificar eliminación con confirmación AlertController
      await page.locator('[data-testid="task-delete-btn"]').first().click();
      await page.locator('ion-alert button:has-text("Eliminar")').click();
      await page.waitForTimeout(300);
      assert.equal(await page.locator('[data-testid="task-item"]').count(), 0, 'Lista debe quedar vacía');

      // 10) Métricas CDP de rendimiento y layout
      const cdpMetrics = await cdp.send('Performance.getMetrics');
      const metricMap = Object.fromEntries(cdpMetrics.metrics.map((m) => [m.name, m.value]));
      const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      assert.equal(hasOverflow, false, 'No debe existir desbordamiento horizontal en 412px');
      assert.equal(consoleErrors.length, 0, `Errores en consola: ${consoleErrors.join('; ')}`);
      assert.equal(pageErrors.length, 0, `Excepciones de página: ${pageErrors.join('; ')}`);

      report.scenarios.push({
        name: 'Android Material Design (Pixel 7 - 412x915 - Offline + GPS + Cifrado)',
        status: 'PASSED',
        durationMs: Date.now() - startTime,
        metrics: {
          jsHeapUsedMB: Number(((metricMap.JSHeapUsedSize || 0) / (1024 * 1024)).toFixed(2)),
          domNodes: metricMap.Nodes || 0,
          layoutCount: metricMap.LayoutCount || 0,
        },
      });
      report.passed++;
      await context.close();
    }

    // ------------------------------------------------------------------
    // ESCENARIO 2: iOS Cupertino (iPhone 14, 390x844, XSS + Multiusuario + Logout)
    // ------------------------------------------------------------------
    {
      const consoleErrors = [];
      const pageErrors = [];
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
      });
      const page = await context.newPage();
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });
      page.on('pageerror', (err) => pageErrors.push(err.message));

      let xssAlertTriggered = false;
      page.on('dialog', async (dialog) => {
        xssAlertTriggered = true;
        await dialog.dismiss();
      });

      const startTime = Date.now();
      await page.goto(`${baseUrl}/login?ionic:mode=ios`, { waitUntil: 'networkidle' });
      const isIosMode = await page.evaluate(() => document.documentElement.classList.contains('ios'));
      assert.equal(isIosMode, true, 'Debe activarse modo iOS Cupertino (ios)');

      // Ingreso con cuenta demo precargada
      await page.locator('[data-testid="demo-fill-btn"]').click();
      await page.locator('[data-testid="login-submit"]').click();
      await page.waitForURL('**/home**');
      await page.locator('[data-testid="task-item"]').first().waitFor({ state: 'visible' });

      // Crear tarea con payload XSS y verificar neutralización en confirmación de borrado
      const xssTitle = '<img src=x onerror=alert("XSS")> Revisión iOS';
      await setIonInput(page, 'task-title-input', xssTitle);
      await page.locator('[data-testid="task-save-btn"]').click();
      await page.waitForTimeout(250);

      await page.locator('[data-testid="task-delete-btn"]').first().click();
      await page.locator('ion-alert').waitFor({ state: 'visible' });
      assert.equal(xssAlertTriggered, false, 'El payload XSS nunca debe ejecutarse en el DOM');
      await page.locator('ion-alert button:has-text("Cancelar")').click();
      await page.waitForTimeout(200);

      // Logout y verificación de limpieza de sesión
      await page.locator('ion-menu-button').click();
      await page.waitForTimeout(350);
      await page.locator('[data-testid="menu-logout-btn"]').click();
      await page.waitForURL('**/login**');

      const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      assert.equal(hasOverflow, false, 'No debe existir desbordamiento horizontal en iPhone 390px');
      assert.equal(consoleErrors.length, 0, `Errores en consola iOS: ${consoleErrors.join('; ')}`);
      assert.equal(pageErrors.length, 0, `Excepciones iOS: ${pageErrors.join('; ')}`);

      report.scenarios.push({
        name: 'iOS Cupertino (iPhone 14 - 390x844 - Demo + XSS + Logout)',
        status: 'PASSED',
        durationMs: Date.now() - startTime,
      });
      report.passed++;
      await context.close();
    }

    // ------------------------------------------------------------------
    // ESCENARIO 3: Tablet Responsive (768x1024 - Login + Home + Tarjetas + Segmentos)
    // ------------------------------------------------------------------
    {
      const consoleErrors = [];
      const pageErrors = [];
      const context = await browser.newContext({
        viewport: { width: 768, height: 1024 },
        hasTouch: true,
      });
      const page = await context.newPage();
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });
      page.on('pageerror', (err) => pageErrors.push(err.message));

      const startTime = Date.now();
      await page.goto(`${baseUrl}/login?ionic:mode=md`, { waitUntil: 'networkidle' });
      const loginOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      assert.equal(loginOverflow, false, 'No debe existir desbordamiento horizontal en Login Tablet 768px');

      await page.locator('[data-testid="demo-fill-btn"]').click();
      await page.locator('[data-testid="login-submit"]').click();
      await page.waitForURL('**/home**');
      await page.locator('[data-testid="task-item"]').first().waitFor({ state: 'visible' });
      await page.locator('[data-testid="task-filter-segment"]').waitFor({ state: 'visible' });

      const homeOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      assert.equal(homeOverflow, false, 'No debe existir desbordamiento horizontal en Home Tablet 768px');
      assert.equal(consoleErrors.length, 0, `Errores en consola Tablet: ${consoleErrors.join('; ')}`);
      assert.equal(pageErrors.length, 0, `Excepciones Tablet: ${pageErrors.join('; ')}`);

      report.scenarios.push({
        name: 'Tablet Responsive (768x1024 - Login + Home + Segmentos)',
        status: 'PASSED',
        durationMs: Date.now() - startTime,
      });
      report.passed++;
      await context.close();
    }
  } finally {
    await browser.close();
    server.close();
  }

  fs.writeFileSync(path.join(ARTIFACTS_DIR, 'e2e-report.json'), JSON.stringify(report, null, 2));
  console.log('\n=== RESUMEN E2E MULTIPLATAFORMA ===');
  for (const sc of report.scenarios) {
    console.log(`✓ ${sc.name} (${sc.durationMs} ms)`);
    if (sc.metrics) {
      console.log(`  Heap: ${sc.metrics.jsHeapUsedMB} MB | DOM Nodes: ${sc.metrics.domNodes} | Layouts: ${sc.metrics.layoutCount}`);
    }
  }
  console.log(`Total escenarios aprobados: ${report.passed}/${report.passed + report.failed}\n`);
}

run().catch((err) => {
  console.error('E2E FALLÓ:', err);
  process.exit(1);
});
