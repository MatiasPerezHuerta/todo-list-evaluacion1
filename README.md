# To-Do List IPSS — Evaluación Sumativa Unidad N° 3

<div align="center">
  <img src="src/assets/logo.png" alt="Logo Instituto Profesional San Sebastián" width="180"/>
  <br>
  <strong>INSTITUTO PROFESIONAL SAN SEBASTIÁN</strong><br>
  <em>Escuela de Informática y Telecomunicaciones</em><br><br>
  <strong>Asignatura:</strong> Desarrollo de Aplicaciones Móviles (IF206IINF / IF303CIINF)<br>
  <strong>Estudiante:</strong> Matías Felipe Pérez Huerta (RUT: 17.740.754-2)<br>
  <strong>Carrera / Nivel:</strong> Técnico en Programación y Análisis de Sistemas / Analista Programador — 6.° Trimestre<br>
  <strong>Docente:</strong> Boris Marcelo Belmar Muñoz<br>
  <strong>Repositorio Git:</strong> <a href="https://github.com/MatiasPerezHuerta/todo-list-evaluacion1">https://github.com/MatiasPerezHuerta/todo-list-evaluacion1</a>
</div>

---

## 1. Alcance y Continuidad (U1 → U2 → U3)

Esta tercera entrega consolida la evolución del proyecto base `todo-list-evaluacion1` bajo el stack **Ionic (`@ionic/angular` 9) + Angular 22 + TypeScript 6 + Capacitor 8**, priorizando las directrices entregadas por el docente en las sesiones sincrónicas de la Unidad 3: pirámide de pruebas automatizadas con cobertura medible, depuración sistemática de errores reales, endurecimiento criptográfico local y validación multiplataforma en navegadores/emuladores con almacenamiento offline.

La aplicación conserva intactas todas las capacidades construidas en las Unidades 1 y 2: identidad visual institucional IPSS (`#FFFFFF`, `#0E2B40`, `#D0B57C`), interfaz en español, código y pruebas en inglés, autenticación local multiusuario (`matias.perez@ipss.cl` / `Ipss2026!`), aislamiento estricto de datos por cuenta, navegación de pila con `replaceUrl`, captura fotográfica (`@capacitor/camera` + `@ionic/pwa-elements`) y geolocalización GPS (`@capacitor/geolocation`) con permisos incrementales.

---

## 2. Depuración, Estabilización y Rendimiento (EV3)

Durante la auditoría técnica y las pruebas en emulación multiplataforma se detectaron y resolvieron ocho defectos reales:

1. **Timeouts en runner de pruebas (`[vitest-pool-runner]`):** Vitest 5 lanzaba procesos `forks` en paralelo sobre almacenamiento sincronizado (`G:\`), provocando bloqueos en los workers. Se creó `vitest-base.config.mts` con `pool: 'threads'`, `maxWorkers: 1`, `fileParallelism: false` y reportero `coverage` V8, enlazado desde `angular.json`.
2. **Actualizaciones asíncronas sin refresco en Angular 22 Zoneless:** Al operar sin `zone.js` (`"polyfills": []`), las mutaciones posteriores a `await` (`authService.login`, `cameraService`, `geolocationService`, `taskService`) o suscripciones `BehaviorSubject` no marcaban la vista para re-renderizar. Se inyectó `ChangeDetectorRef.markForCheck()` en `LoginPage` y `HomePage`.
3. **Advertencias de deprecación y compatibilidad:** Se migraron las importaciones heredadas de `@ionic/angular/lazy` (`IonicModule.forRoot()`) hacia `provideIonicAngular({ innerHTMLTemplatesEnabled: true })` y componentes standalone de `@ionic/angular` 9, además de actualizar `.browserslistrc` a versiones vigentes (`Chrome >=120`, `iOS >=17`, `Safari >=17`).
4. **Renderizado de alertas HTML y XSS:** Con Ionic 9 por defecto (`innerHTMLTemplatesEnabled: false`), las alertas mostraban etiquetas literales (`<strong>`, `&lt;`). Se habilitó el soporte controlado preservando la sanitización estricta vía `escapeHtml()` en `HomePage.confirmDelete()`.
5. **Barra superior transparente en emulación iOS Cupertino:** La combinación `<ion-header [translucent]="true">` y `<ion-header collapse="condense">` ocultaba en modo `ios` el fondo `#0E2B40`, el logo y el botón hamburguesa al abrir la pantalla. Se unificó la cabecera fija institucional en `home.page.html` y se ajustó `.toolbar-title-row` en `home.page.scss`, reduciendo además los nodos DOM y layouts iniciales.
6. **Race condition en arranque de `TaskService`:** El constructor refrescaba tareas antes de completar la carga inicial de sesión en `AuthService`. Se añadió `authService.ensureInitialized()` para sincronizar el arranque.
7. **Gestión de memoria en compresión de cámara:** `CameraService` libera explícitamente el lienzo (`canvas.width = 0; canvas.height = 0`) y aplica un timeout de 5 s al decodificar imágenes.
8. **Diálogo de permisos, fechas locales y portabilidad E2E:** Se blindó `showRationaleDialog` ante cierres concurrentes (`settled`), se normalizaron las fechas en formato `dd/MM/yyyy HH:mm` y se reemplazó la ruta fija del navegador en `e2e/run-e2e.mjs` por autodetección multiplataforma de Chromium/Chrome/Edge.

### Diagnóstico estructurado y depuración en IDE
- **`DiagnosticsService` (`src/app/services/diagnostics.service.ts`):** Buffer circular de hasta 120 eventos con 8 etiquetas tipo Logcat (`IPSS_AUTH`, `IPSS_STORAGE`, `IPSS_CRYPTO`, `IPSS_CAMERA`, `IPSS_GEO`, `IPSS_TASK`, `IPSS_PERF`, `IPSS_SEC`), redacción automática de claves o imágenes `base64` y medición de latencias (`measureAsync`). Accesible en vivo desde el menú lateral (**Diagnóstico y Seguridad**).
- **Depuración IDE (`.vscode/launch.json`):** Perfiles configurados para adjuntar breakpoints en Chrome Android MD (`?ionic:mode=md`), Chrome iOS Cupertino (`?ionic:mode=ios`) y pruebas unitarias Vitest.

---

## 3. Seguridad Local y Protección de Datos (`CryptoService` + `AuthService`)

- **Cifrado en reposo (`AES-GCM-256`):** `StorageService` (`setEncryptedJson` / `getEncryptedJson`) cifra cuentas (`ipss_todo_users_v1`), sesión activa (`ipss_todo_session_v1`) y tareas por usuario (`ipss_todo_tasks_v2_<userId>`) mediante WebCrypto con vector de inicialización (`IV`) aleatorio de 96 bits y derivación `HKDF-SHA256`, migrando de forma transparente sobres heredados sin cifrar de EV2 (`needsReencrypt`). En modo respaldo sin WebCrypto (`HTTP LAN`), `encryptFallback` genera también un IV aleatorio por escritura.
- **Modelo de custodia de clave en entorno web:** En ejecución web pura (sin enclave hardware nativo), la semilla local `ipss_todo_dk_v1` se almacena en `@capacitor/preferences` (`localStorage`) para evitar exposición en texto plano y validar integridad/tamper de los sobres; en un empaquetado nativo productivo, dicha clave se delega al Android Keystore o iOS Keychain.
- **Hashing robusto (`PBKDF2-SHA256`):** Las contraseñas se derivan con 50.000 iteraciones y salt aleatorio de 16 bytes; las cuentas legado en SHA-256 se actualizan automáticamente al iniciar sesión sin perder acceso.
- **Protección contra fuerza bruta:** `AuthService` bloquea el acceso durante 30 segundos al acumular 5 intentos fallidos consecutivos por correo electrónico (control en memoria de sesión).
- **Control de autorización y XSS:** `TaskService` valida que toda actualización pertenezca al `userId` autenticado (`BOLA`) y `HomePage` escapa caracteres HTML peligrosos antes de interpolar títulos en diálogos.

---

## 4. Estructura del Proyecto

```text
src/
├── main.ts
└── app/
    ├── app.module.ts                         # provideIonicAngular() + IonicRouteStrategy
    ├── guards/
    │   ├── auth.guard.ts / .spec.ts          # authGuard y guestGuard (Stack Replace)
    ├── models/
    │   ├── user.model.ts
    │   ├── task.model.ts
    │   └── peripheral.model.ts
    ├── pages/login/
    │   ├── login.page.ts / .html / .scss     # Login, registro local y ChangeDetectorRef
    │   └── login.page.spec.ts
    ├── services/
    │   ├── capacitor-adapters.ts             # InjectionTokens para Preferences, Camera y Geolocation
    │   ├── crypto.service.ts / .spec.ts      # AES-GCM-256, HKDF-SHA256 y PBKDF2-SHA256
    │   ├── diagnostics.service.ts / .spec.ts # Logger tipo Logcat (8 tags) y perfilado
    │   ├── storage.service.ts / .spec.ts     # Persistencia cifrada y manejo de cuota
    │   ├── permission.service.ts / .spec.ts
    │   ├── camera.service.ts / .spec.ts
    │   ├── geolocation.service.ts / .spec.ts
    │   ├── auth.service.ts / .spec.ts        # Bloqueo anti fuerza bruta y migración PBKDF2
    │   ├── task.service.ts / .spec.ts        # Aislamiento BOLA y almacenamiento cifrado
    │   └── security.spec.ts                  # Auditoría de cifrado, lockout, BOLA y XSS
    └── home/
        ├── home.page.ts / .html / .scss      # Tareas, periféricos y modal Diagnóstico y Seguridad
        └── home.page.spec.ts
e2e/
└── run-e2e.mjs                               # Suite Playwright Chromium (Android MD, iOS, Tablet + CDP)
```

---

## 5. Pruebas Automatizadas, Cobertura V8 y E2E Multiplataforma

### Pirámide de pruebas unitarias e integración (`Vitest 5.0.5` + `@vitest/coverage-v8`)

| Archivo de prueba | Casos | Cobertura V8 (`.ts` Stmts) | Ámbito validado |
| :--- | :---: | :---: | :--- |
| `app.component.spec.ts` | 1 | 100,00 % | Creación base del contenedor raíz de la aplicación. |
| `auth.guard.spec.ts` | 2 | 100,00 % | Protección de rutas privadas (`authGuard`) y retorno con sesión (`guestGuard`). |
| `storage.service.spec.ts` | 4 | 80,00 % | Persistencia JSON en `Preferences`, fallback ante corrupción y control de cuota. |
| `crypto.service.spec.ts` | 4 | 57,23 % | Cifrado `AES-GCM-256`, detección de alteraciones (`tamper`), PBKDF2-SHA256 y migración legado. |
| `diagnostics.service.spec.ts` | 3 | 82,75 % | Buffer acotado (120 entradas), redacción de claves/base64 y perfilado `measureAsync`. |
| `permission.service.spec.ts` | 5 | 66,00 % | Estados de permisos Capacitor (`granted`, `limited`, `denied`, `prompt`) y fallback web. |
| `camera.service.spec.ts` | 6 | 59,79 % | Captura `DataUrl`, solicitud incremental, cancelación, payload MIME inválido, errores de hardware y formato de tamaño. |
| `geolocation.service.spec.ts` | 4 | 87,93 % | Clasificación Alta/Media/Baja (`classifyAccuracy`/`getAccuracyLabel`), rangos lat/lon, denegación y `TIMEOUT`. |
| `auth.service.spec.ts` | 4 | 89,85 % | Cuenta demo, registro con PBKDF2, rechazo de duplicados, cierre de sesión y migración desde SHA-256 legado. |
| `task.service.spec.ts` | 4 | 88,51 % | Aislamiento por usuario, migración EV1, CRUD completo y sanitización defensiva. |
| `security.spec.ts` | 4 | Auditoría | Cero texto plano en storage, lockout determinista de 30 s tras 5 fallos, anti-BOLA y XSS Stored. |
| `login.page.spec.ts` | 4 | 94,91 % | Alternancia ingreso/registro, errores visibles, cuenta demo y navegación `replaceUrl` *(carpeta con `.html`: 84,39 %)*. |
| `home.page.spec.ts` | 6 | 73,39 % | Adjunto foto + GPS, alerta contextual, denegación de permisos, panel de diagnóstico y logout *(carpeta con `.html`: 48,45 %)*. |

**Resultados de ejecución verificados (`npm`/`bun run lint`, `test:coverage`, `build`, `test:e2e`):**
- **ESLint (`ng lint`):** 0 errores, 0 advertencias (`All files pass linting.`).
- **Vitest + V8 (`ng test --watch=false --coverage`):** **13/13 archivos y 51/51 pruebas aprobadas** (`57,29 s`), cobertura global **65,13 % Statements (1091/1675)**, **61,69 % Branches (451/731)**, **67,87 % Functions (169/249)** y **67,52 % Lines (969/1435)**. Servicios en `app/services`: **75,81 % Statements** (`auth.service.ts` **89,85 %**, `task.service.ts` **88,51 %**, `geolocation.service.ts` **87,93 %**, `diagnostics.service.ts` **82,75 %**, `storage.service.ts` **80,00 %**, `auth.guard.ts` **100 %**). *(La carpeta `coverage/` se excluye en `.gitignore` según buena práctica de repositorio).*
- **Build de producción (`ng build`):** Compilación limpia en **32,06 s**, bundle inicial **960,85 kB** (`202,57 kB` transferencia estimada) sin advertencias de Ionic ni Browserslist.
- **Suite E2E Playwright Chromium (`node e2e/run-e2e.mjs`, Chromium `153.0.8010.12`):** **3/3 escenarios aprobados** con 0 errores de consola, 0 excepciones no capturadas y 0 desbordamiento horizontal:
  1. `Android Material Design (Pixel 7 - 412x915 - Offline + GPS + Cifrado)` (**8946 ms**): bloqueo fuerza bruta, registro aislado, Stack Replace, GPS simulado (`-33.44889`), edición y persistencia Offline, inspección de sobres `AES-GCM-256`, panel Diagnóstico y Seguridad, borrado confirmado y métricas CDP (**JS Heap 21,45 MB**, **4883 nodos DOM**, **17 layouts**).
  2. `iOS Cupertino (iPhone 14 - 390x844 - Demo + XSS + Logout)` (**4516 ms**): modo visual `ios` con barra superior institucional visible, ingreso demo, neutralización de payload XSS en alerta de eliminación y cierre de sesión limpio.
  3. `Tablet Responsive (768x1024 - Login + Home + Segmentos)` (**1376 ms**): validación de `/login`, inicio de sesión demo y renderizado de `/home` (tarjetas, barra superior y segmentos) sin scroll horizontal ni errores de consola.

---

## 6. Evidencias Visuales (Unidad 3)

| 1. Emulación Android MD: bloqueo anti fuerza bruta | 2. Emulación Android MD: GPS simulado y modo Offline |
| :---: | :---: |
| <img src="docs/capturas_ev3/01_emulador_android_md_login.png" width="260" alt="Emulación Android MD Login"/> | <img src="docs/capturas_ev3/02_emulador_android_gps_offline.png" width="260" alt="Emulación Android GPS Offline"/> |
| **3. Panel interno de Diagnóstico y Seguridad** | **4. Emulación iOS Cupertino: alerta con XSS neutralizado** |
| <img src="docs/capturas_ev3/03_panel_diagnostico_seguridad.png" width="260" alt="Panel Diagnóstico y Seguridad"/> | <img src="docs/capturas_ev3/04_emulador_ios_cupertino_xss.png" width="260" alt="Emulación iOS XSS"/> |
| **5. Emulación Tablet Responsive (768x1024)** | **6. Reporte de Cobertura Vitest V8 (Resumen global)** |
| <img src="docs/capturas_ev3/05_tablet_responsive_layout.png" width="320" alt="Tablet Responsive"/> | <img src="docs/capturas_ev3/06_cobertura_vitest_v8.png" width="380" alt="Cobertura Vitest V8"/> |
| **7. Detalle de Cobertura V8 por Servicios** | **8. Auditoría E2E, Métricas CDP y Storage AES-GCM-256** |
| <img src="docs/capturas_ev3/07_detalle_cobertura_servicios.png" width="380" alt="Cobertura Servicios"/> | <img src="docs/capturas_ev3/08_e2e_auditoria_cdp_cifrado.png" width="380" alt="Auditoría E2E CDP y Cifrado"/> |

---

## 7. Comandos de Verificación y Ejecución

Compatibles tanto con `npm` como con `bun` (`bun install`, `bun run ...`):

```bash
npm install
npm run lint
npm run test:coverage
npm run build
npm run test:e2e
```
