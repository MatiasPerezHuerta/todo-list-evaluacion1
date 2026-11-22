# To-Do List IPSS — Evaluación Sumativa Unidad N° 2

<div align="center">
  <img src="src/assets/logo.png" alt="Logo Instituto Profesional San Sebastián" width="180"/>
  <br>
  <strong>INSTITUTO PROFESIONAL SAN SEBASTIÁN</strong><br>
  <em>Escuela de Informática y Telecomunicaciones</em><br><br>
  <strong>Asignatura:</strong> Desarrollo de Aplicaciones Móviles (IF206IINF / IF303CIINF)<br>
  <strong>Estudiante:</strong> Matías Felipe Pérez Huerta (RUT: 17.740.754-2)<br>
  <strong>Carrera:</strong> Analista Programador (2° Año / 3° Trimestre)<br>
  <strong>Docente:</strong> Boris Marcelo Belmar Muñoz<br>
  <strong>Repositorio Git:</strong> <a href="https://github.com/MatiasPerezHuerta/todo-list-evaluacion1">https://github.com/MatiasPerezHuerta/todo-list-evaluacion1</a>
</div>

---

## 1. Alcance y Continuidad desde la Unidad 1

Esta segunda entrega extiende directamente el proyecto de la Unidad 1 (`todo-list-evaluacion1`) manteniendo el stack **Ionic (`@ionic/angular` 9) + Angular 22 + TypeScript 6** e integrando **Capacitor 8** para conectar la aplicación con las APIs internas del dispositivo móvil.

Siguiendo la indicación explícita del docente para esta evaluación (*"Solo se va a evaluar la conexión con API interna del dispositivo, no la conexión con APIs externas"*), todo el flujo opera de manera local y sin depender de servicios web remotos. La aplicación conserva la identidad visual institucional (fondo blanco `#FFFFFF`, azul marino `#0E2B40` y dorado `#D0B57C`), código en inglés e interfaz en español.

### Mejoras respecto a la Unidad 1
- **Autenticación local multiusuario:** pantalla de ingreso y registro con aislamiento estricto de tareas por cuenta y persistencia de sesión.
- **Periféricos del dispositivo:** captura de fotografías con `@capacitor/camera` (respaldada en navegador con `@ionic/pwa-elements`) y obtención de coordenadas GPS con `@capacitor/geolocation`.
- **Gestión incremental de permisos:** verificación previa de estado, cuadro de diálogo explicativo antes de solicitar acceso al sistema y continuidad funcional cuando el usuario rechaza un permiso.
- **Almacenamiento local con Capacitor:** migración desde `localStorage` hacia `@capacitor/preferences` con validación defensiva de datos e imágenes comprimidas.
- **Batería de pruebas automatizadas:** 10 archivos de prueba y 33 casos unitarios y de integración ejecutados con **Vitest 5.0.5**.
- **Ajustes visuales detectados en EV1:** se corrigió la superposición del título `To-Do List` junto al logo en la barra superior y el recorte de la pestaña `Pendientes` dentro de `ion-segment` en anchos de 412 px.

---

## 2. Arquitectura y Principios de Diseño

La aplicación mantiene la separación MVC/MVVM organizada por responsabilidades. Para que los servicios puedan probarse de forma aislada sin acoplarse directamente a los `Proxy` nativos de Capacitor, las llamadas a `Preferences`, `Camera` y `Geolocation` se encapsulan tras `InjectionToken` definidos en `src/app/services/capacitor-adapters.ts` (inversión de dependencias).

```text
src/
├── main.ts                                # Registra defineCustomElements(window) para cámara web
└── app/
    ├── app-routing.module.ts              # Rutas /login y /home protegidas con guards
    ├── guards/
    │   ├── auth.guard.ts                  # authGuard y guestGuard (navegación de pila)
    │   └── auth.guard.spec.ts
    ├── models/
    │   ├── user.model.ts                  # UserAccount, UserSession, AuthResult
    │   ├── task.model.ts                  # Task, TaskPhoto, TaskLocation, TaskFilter
    │   └── peripheral.model.ts            # Estados de permisos y resultados tipados
    ├── pages/login/
    │   ├── login.page.ts / .html / .scss  # Login, registro local y cuenta demo precargada
    │   └── login.page.spec.ts
    ├── services/
    │   ├── capacitor-adapters.ts          # Tokens CAPACITOR_PREFERENCES, CAMERA y GEOLOCATION
    │   ├── storage.service.ts / .spec.ts  # Lectura/escritura JSON segura en Preferences
    │   ├── permission.service.ts / .spec.ts
    │   ├── camera.service.ts / .spec.ts
    │   ├── geolocation.service.ts / .spec.ts
    │   ├── auth.service.ts / .spec.ts
    │   └── task.service.ts / .spec.ts
    └── home/
        ├── home.page.ts / .html / .scss   # Formulario con adjuntos, listado, edición y visor modal
        └── home.page.spec.ts
```

### Autenticación local, seguridad y navegación de pila
`AuthService` gestiona las cuentas bajo la clave `ipss_todo_users_v1` y la sesión activa en `ipss_todo_session_v1`. Al registrar una cuenta nueva genera un `salt` aleatorio de 16 bytes y calcula el hash **SHA-256** con `crypto.subtle.digest` (incluyendo un respaldo determinista cuando el entorno corre sobre HTTP sin contexto seguro). Ninguna contraseña se guarda en texto plano.

Al iniciar sesión por primera vez, el sistema precarga la cuenta `matias.perez@ipss.cl` (`Ipss2026!`) y migra las tareas previas guardadas en `ciisa_todo_tasks` de la Unidad 1 hacia el espacio aislado `ipss_todo_tasks_v2_demo-matias-ipss`. Si otro usuario se registra o inicia sesión, `TaskService` limpia el estado en memoria y carga únicamente el arreglo correspondiente a su `userId`.

Para respetar el manejo del stack de navegación revisado en clases, tanto el ingreso desde `/login` como el cierre de sesión desde el menú lateral navegan usando `{ replaceUrl: true }`. Sumado a `authGuard` y `guestGuard`, esto impide regresar al login con sesión abierta o volver atrás hacia `/home` después de cerrar sesión.

---

## 3. Integración con Periféricos y Gestión de Permisos

### Solicitud incremental de permisos (`PermissionService`)
Ningún permiso se solicita al abrir la aplicación. Cuando el usuario presiona **Tomar Foto** o **Capturar GPS**, `HomePage` consulta primero el estado actual mediante `PermissionService`:
- Si el estado es `prompt`, muestra una alerta contextual explicando para qué se usará el recurso y aclarando que la tarea se puede guardar igual sin ese adjunto.
- Si el usuario acepta, dispara la petición real (`Camera.requestPermissions` o `Geolocation.requestPermissions`, con respaldo a `navigator.permissions.query` en navegador web).
- Si el permiso estaba en `denied` o es rechazado en el diálogo, `HomePage` informa cómo habilitarlo en los ajustes del dispositivo o navegador y mantiene operativo todo el formulario de tareas.

### Cámara (`CameraService`)
1. Invoca `Camera.getPhoto` con `CameraResultType.DataUrl` y `CameraSource.Camera` (evitando URLs `blob:` efímeras que se pierden al recargar).
2. Valida que la cadena recibida cumpla el patrón `data:image/(jpeg|jpg|png|webp);base64,...`.
3. Si la imagen supera los 180 KB, la redimensiona a un máximo de 960 px por lado y la recomprime en JPEG con calidad `0.72` usando `<canvas>` antes de guardarla en `Preferences`. Durante la prueba en vivo una fotografía de 777 KB bajó a 77 KB, reduciendo la carga sobre la cuota de almacenamiento local.
4. Captura por separado las cancelaciones del usuario (`CANCELLED`), rechazos de permiso (`PERMISSION_DENIED`), fallos de hardware (`UNAVAILABLE`) y archivos inválidos (`INVALID_DATA`).

### GPS (`GeolocationService`)
1. Consulta `Geolocation.getCurrentPosition` con `enableHighAccuracy: true`, `timeout: 10000` y `maximumAge: 30000`.
2. Valida que latitud esté entre `-90` y `90`, longitud entre `-180` y `180` y precisión no sea negativa ni `NaN`.
3. Redondea las coordenadas a 6 decimales y clasifica el margen de error en `Alta` (`<= 25 m`), `Media` (`<= 100 m`) o `Baja` (`> 100 m`).
4. Controla tiempos agotados (`TIMEOUT`) y denegación de ubicación (`PERMISSION_DENIED`) con mensajes claros en pantalla.

---

## 4. Pruebas Automatizadas y Verificación de Calidad

El proyecto ejecuta sus pruebas con **Vitest 5.0.5** sobre `@angular/build:unit-test`, manteniendo además validación estática con Angular ESLint y compilación de producción AOT.

| Suite de pruebas | Casos | Qué valida |
| :--- | :---: | :--- |
| `storage.service.spec.ts` | 4 | Lectura JSON en `Preferences`, fallback ante datos corruptos, control de error de cuota y borrado. |
| `permission.service.spec.ts` | 5 | Normalización de estados Capacitor (`granted`, `limited`, `denied`, `prompt`), respaldo web `Not implemented` y ubicación aproximada. |
| `camera.service.spec.ts` | 5 | Captura válida, solicitud incremental desde `prompt`, bloqueo ante permiso denegado, cancelación del usuario y rechazo de payload no imagen. |
| `geolocation.service.spec.ts` | 4 | Redondeo y clasificación de precisión GPS, bloqueo ante permiso denegado, rechazo de coordenadas `NaN` o fuera de rango y timeout. |
| `auth.service.spec.ts` | 3 | Inicio de sesión con cuenta demo, registro con hash SHA-256 con salt (nunca texto plano), rechazo de correos duplicados y cierre de sesión. |
| `task.service.spec.ts` | 3 | Aislamiento estricto de tareas entre cuentas, sanitización de fotos/coordenadas corruptas al leer almacenamiento y ciclo CRUD completo. |
| `auth.guard.spec.ts` | 2 | Redirección de `authGuard` hacia `/login` y de `guestGuard` hacia `/home`. |
| `app.component.spec.ts`, `login.page.spec.ts` y `home.page.spec.ts` | 7 | Flujo de ingreso/registro, adjunto simultáneo de foto y GPS en formulario, alerta ante permiso denegado y logout con `replaceUrl`. |

Resultados verificados tras la última edición del proyecto:
- `bun run lint` (`ng lint`): **0 errores, 0 advertencias**.
- `bun run test -- --watch=false`: **10 de 10 archivos / 33 de 33 pruebas aprobadas**.
- `bun run build` (`ng build`): **compilación exitosa** (`www/` generado en 18,34 s; bundle inicial 632,08 kB).

---

## 5. Evidencias de Ejecución en Viewport Móvil (412x915)

Las capturas se tomaron ejecutando la aplicación en `http://localhost:8100` con resolución móvil `412x915`. En este navegador de pruebas los permisos de cámara y ubicación para `localhost` venían concedidos por defecto en el perfil del navegador, por lo que el flujo contextual previo y de denegación se verificó además mediante la batería automatizada en Vitest.

| 1. Inicio de sesión institucional | 2. Vista principal y botones de periféricos |
| :---: | :---: |
| <img src="docs/capturas_ev2/01_login_ipss.png" width="270" alt="Login IPSS"/> | <img src="docs/capturas_ev2/02_home_principal.png" width="270" alt="Home Principal"/> |
| **3. Modal de cámara PWA Elements** | **4. Vista previa con foto comprimida y GPS** |
| <img src="docs/capturas_ev2/03_modal_camara_pwa.png" width="270" alt="Modal Cámara PWA"/> | <img src="docs/capturas_ev2/04_formulario_foto_gps.png" width="270" alt="Formulario con Foto y GPS"/> |
| **5. Tarea guardada en listado con evidencia** | **6. Modal de detalle de fotografía y GPS** |
| <img src="docs/capturas_ev2/05_lista_tarea_con_evidencia.png" width="270" alt="Lista con Evidencia"/> | <img src="docs/capturas_ev2/06_detalle_evidencia_modal.png" width="270" alt="Detalle Evidencia"/> |
| **7. Edición de tarea con adjuntos** | **8. Menú lateral con sesión activa** |
| <img src="docs/capturas_ev2/07_modal_edicion_perifericos.png" width="270" alt="Modal Edición"/> | <img src="docs/capturas_ev2/08_menu_lateral_usuario.png" width="270" alt="Menú Usuario"/> |
| **9. Segunda cuenta con lista aislada** | **10. Persistencia tras recarga y completado** |
| <img src="docs/capturas_ev2/09_multiusuario_aislado.png" width="270" alt="Aislamiento Multiusuario"/> | <img src="docs/capturas_ev2/10_persistencia_y_completada.png" width="270" alt="Persistencia tras recarga"/> |

---

## 6. Instrucciones de Instalación y Ejecución

### Requisitos
- Node.js 20+ (probado con Node `v26.5.0`) o Bun (`1.3.14`)
- Ionic CLI (`npm install -g @ionic/cli`, probado con `7.2.1`)

### Pasos para ejecutar en desarrollo
```bash
git clone https://github.com/MatiasPerezHuerta/todo-list-evaluacion1.git
cd todo-list-evaluacion1
npm install
ionic serve
```

### Comandos de verificación
```bash
npm run lint
npm test -- --watch=false
npm run build
```

Para probar en dispositivo Android con Capacitor cuando se cuente con Android Studio/SDK:
```bash
npm run build
npx cap add android
npx cap sync android
npx cap open android
```
