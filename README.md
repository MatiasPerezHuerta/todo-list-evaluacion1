# To-Do List Application — Evaluación Sumativa Unidad N° 1
## Asignatura: Desarrollo de Aplicaciones Móviles (IF206IINF / IF303CIINF)
**Institución:** Instituto Profesional San Sebastián  
**Docente:** Boris Marcelo Belmar Muñoz  
**Estudiante(s):** [Nombre del / los Estudiante(s)]  
**Identidad Visual:** Fondo Blanco (`#FFFFFF`), Azul Marino (`#0E2B40`) y Dorado (`#D0B57C`)  
**Tecnología Base:** Ionic Framework + Angular + TypeScript  

---

## 1. Justificación de Elección Tecnológica (Requisito Docente)

En concordancia con las instrucciones del profesor Boris Belmar en la sesión sincrónica:
> *"Puede ser en cualquier framework... mientras lo deje claro en el informe o video sobre por qué tomó la decisión de esa tecnología."*

Se seleccionó **Ionic Framework con Angular** por los siguientes fundamentos arquitectónicos e ingenieriles:

1. **Arquitectura Híbrida Web-to-Native:** Permite compilar un único código base estándar (TypeScript, HTML5, SCSS) para iOS, Android y Web/PWA, reduciendo drásticamente la duplicidad lógica.
2. **Modularidad y Tipado Estricto:** La integración con Angular y TypeScript provee Inyección de Dependencias (DI) nativa, decoradores `@Injectable` para servicios Singleton, y un flujo unidireccional reactivo con RxJS (`BehaviorSubject`), garantizando una separación limpia entre la UI y el estado de la aplicación.
3. **Ecosistema Estable y Preparado para Hardware:** Ionic utiliza Capacitor para enlazar de manera transparente las APIs del dispositivo (Cámara, GPS, Sensores de la Unidad 2 y 3) sin depender de capas nativas manuales engorrosas.

---

## 2. Cumplimiento de Estándares de Diseño: Material Design 3 & Apple Human Interface Guidelines

El docente incorporó dos referencias oficiales de diseño para la asignatura:
* **Google Material Design 3 (Android):** [https://m3.material.io/](https://m3.material.io/)
* **Apple Human Interface Guidelines (iOS):** [https://developer.apple.com/design/human-interface-guidelines](https://developer.apple.com/design/human-interface-guidelines)

Ionic implementa de forma automática **Adaptive Styling (Estilos Adaptativos)**:

| Criterio de Diseño | Implementación en Android (Material Design - `mode="md"`) | Implementación en iOS (Human Interface Guidelines - `mode="ios"`) |
| :--- | :--- | :--- |
| **Paleta y Fondos** | Fondo Blanco Puro (`#FFFFFF`), Azul Marino (`#0E2B40`) y Dorado (`#D0B57C`). | Fondo Blanco Puro (`#FFFFFF`), Azul Marino (`#0E2B40`) y Dorado (`#D0B57C`). |
| **Tipografía y Jerarquía** | Utiliza la familia *Roboto*, con encabezados nítidos y títulos semibold (`1rem`). | Utiliza la tipografía del sistema *SF Pro*, con soporte para cabecera condensable (`collapse="condense"`). |
| **Elevación y Sombras** | Aplica sombras sutiles de elevación en `ion-card` (superficies elevadas de M3) y efecto *ripple* al hacer clic. | Superficies planas o translúcidas, esquinas redondeadas suaves (border-radius de 16px) y divisores tenues. |
| **Dimensiones Táctiles** | Cumple el estándar mínimo de **48 x 48 dp** para botones y elementos interactivos táctiles. | Cumple el estándar mínimo de **44 x 44 pt** de área de toque para evitar pulsaciones erróneas. |
| **Estados y Badges** | Badges contrastantes con color semántico (`warning` para pendientes, `success` para finalizadas). | Indicadores discretos con iconos circulares y texto legible. |

---

## 3. Arquitectura de Software y Principios SOLID

El proyecto respeta la directriz docente: **"Código en inglés, interfaz en español"**, aplicando los principios SOLID:

```
src/app/
├── models/
│   └── task.model.ts          <-- Modelo de datos (Interface Task con UUID)
├── services/
│   └── task.service.ts        <-- Servicio desacoplado (Singleton / State Management / Storage)
└── home/
    ├── home.page.ts           <-- Controlador / ViewModel (Interacción, filtros y sanitización XSS)
    ├── home.page.html         <-- Vista semántica (ion-menu, ion-segment, ion-card, ion-list)
    └── home.page.scss         <-- Estilos móviles responsivos con colores IP San Sebastián
```

### Aplicación de Principios SOLID:
* **S (Single Responsibility Principle):**
  * `TaskService` se encarga exclusivamente de la lógica de negocio, mutación de datos y persistencia en `localStorage`.
  * `HomePage` se encarga exclusivamente de capturar las acciones del usuario, presentar notificaciones (`ion-toast`, `ion-alert`) y orquestar la vista.
* **O (Open/Closed Principle):**
  * La interfaz `Task` y los métodos del servicio son extensibles (para incorporar categorías, prioridades o periféricos en futuras unidades) sin modificar el contrato base.
* **L (Liskov Substitution Principle):**
  * Contratos tipados con interfaces de TypeScript para interoperabilidad sin dependencias rígidas.
* **I (Interface Segregation Principle):**
  * La interfaz `Task` es atómica y contiene únicamente los atributos estrictamente necesarios (`id`, `title`, `description`, `completed`, `createdAt`).
* **D (Dependency Inversion Principle):**
  * `HomePage` no instancia dependencias con `new`; inyecta `TaskService`, `ToastController`, `AlertController` y `MenuController` mediante el inyector de dependencias de Angular.

---

## 4. Componentes de UI de la Rúbrica: Menús, Navegadores, Formularios y Listas

Para asegurar la calificación máxima en el **Indicador 4 de la Rúbrica**:
1. **Botones:** `ion-button` primario/secundario con iconos vectoriales y `ion-menu-button` en el header.
2. **Menús (`ion-menu`):** Cajón lateral deslizable con acceso institucional, filtrado rápido y opciones de información.
3. **Formularios (`ion-card`, `ion-input`):** Entradas tipadas para título y descripción con limpieza automática y límites de longitud defensivos (`maxlength`).
4. **Listas (`ion-list`, `ion-item`):** Listado reactivo con checkboxes de estado, tachado visual de tareas completadas y marcas de tiempo.
5. **Navegadores (`ion-segment`):** Barra de pestañas para filtrar en tiempo real entre "Todas", "Pendientes" y "Listas".

---

## 5. Auditoría de Seguridad y Resiliencia

* **Sanitización Stored XSS:** Se implementó `escapeHtml()` en el controlador para neutralizar inyecciones de código malicioso en los diálogos modales de `AlertController`.
* **Protección DoS / Buffer Overflow:** Se establecieron límites de 100 caracteres en título y 500 en descripción.
* **Parsing Defensivo de Almacenamiento:** Validación estricta de esquemas antes de cargar desde `localStorage`.
* **Identificadores Criptográficos:** Generación de IDs mediante `crypto.randomUUID()`.

---

## 6. Instrucciones para Ejecutar la Aplicación

### Requisitos Previos:
* Node.js (v18+)
* Ionic CLI instalado: `npm install -g @ionic/cli`

### Pasos de Instalación y Ejecución:
1. Clonar el repositorio:
   ```bash
   git clone https://github.com/TU_USUARIO/todo-list-evaluacion1.git
   cd todo-list-evaluacion1
   ```
2. Instalar dependencias:
   ```bash
   npm install
   ```
3. Ejecutar el servidor de desarrollo:
   ```bash
   ionic serve
   ```
4. La aplicación estará accesible en `http://localhost:8100`. Presiona `F12` y activa la vista de emulación móvil en las DevTools de tu navegador para visualizarla en formato smartphone.
