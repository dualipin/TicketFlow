# Especificación Técnica — TicketFlow

> Vocabulario canónico en [GLOSSARY.md](../GLOSSARY.md), decisiones arquitectónicas en [docs/adr/](../docs/adr/) e historial de cambios en [CHANGELOG.md](./CHANGELOG.md).

## 1. Propósito y Contexto

TicketFlow es un sistema integral de Punto de Venta (POS) y gestión de taller de reparaciones diseñado con arquitectura **Edge (local)**. Garantiza operación continua en mostrador sin depender de la estabilidad de internet, permitiendo al mismo tiempo acceso remoto para el administrador y consultas/notificaciones vía WhatsApp iniciadas por el Cliente.

---

## 2. Arquitectura del Monorepo y Límites entre Paquetes

El repositorio usa **Bun Workspaces** (`apps/*` y `packages/*`) con paquetes internos en TypeScript fuente consumidos directamente sin paso de compilación intermedio (véase [ADR-0002](../docs/adr/0002-monorepo-for-single-installer-packaging.md)).

```mermaid
flowchart TD
    Root["ticketflow (Bun Workspaces)"]
    Root --> Apps["apps/ (aplicaciones desplegables)"]
    Root --> Pkgs["packages/ (librerías internas TS)"]
    Root --> Data["data/ (datos locales en dev)"]

    Apps --> Server["apps/server (@ticketflow/server)\nHono + Bun API (8 módulos)"]
    Apps --> Web["apps/web (@ticketflow/web)\nReact 19 + Vite + Base UI"]
    Apps -.-> Desktop["apps/desktop [Roadmap]\nTauri v2 + Sidecars"]
    Apps -.-> Portal["apps/portal [Roadmap]\nPortal público de consulta"]

    Pkgs --> Shared["packages/shared (@ticketflow/shared)\nSchemas Zod, tipos y constantes"]
    Pkgs --> Db["packages/db (@ticketflow/db)\nDrizzle ORM, SQLite WAL, seed, paths"]
    Pkgs -.-> Wa["packages/whatsapp [Roadmap]\nBaileys embebido en server"]

    Server --> Shared
    Server --> Db
    Web --> Shared
    Db --> Data
```

| Workspace | Responsabilidad | Fuente de verdad |
| :--- | :--- | :--- |
| `apps/server` | API HTTP en Hono organizada en 8 módulos verticales y servicio de `/uploads/*`. | [apps/server/src/index.ts](../apps/server/src/index.ts) |
| `apps/web` | Estación de trabajo web (Taller, POS, Inventario, Corte de Caja, LockScreen). | [apps/web/src/App.tsx](../apps/web/src/App.tsx) |
| `packages/shared` | Schemas Zod de entrada/query/params, constantes (`ADJUNTO_LIMITS`, `ALLOWED_MIME_TYPES`) y tipos de dominio. | [packages/shared/src/index.ts](../packages/shared/src/index.ts) |
| `packages/db` | Esquema Drizzle ORM SQLite, relaciones v2, conexión `bun:sqlite` (WAL), seed idempotente y resolución de rutas. | [packages/db/src/schema.ts](../packages/db/src/schema.ts) |

---

## 3. Principios de Ingeniería

1. **Fuente única de contratos:** Todos los schemas Zod y tipos compartidos viven en `@ticketflow/shared`. `apps/web` re-exporta esos tipos desde [types.ts](../apps/web/src/api/types.ts) conservando localmente solo estado puro de UI (como `CartItem`).
2. **Vertical slices en el servidor:** Cada dominio en `apps/server/src/modules/<modulo>/` separa rutas HTTP (`*.routes.ts` con `zValidator(..., throwOnValidationError)`), lógica/persistencia (`*.service.ts` independiente de Hono) y exportador (`index.ts`). Los módulos reciben `db` (`TicketFlowDb` vía `createDatabase` de `@ticketflow/db`) y `UploadsStorage` (`apps/server/src/lib/uploads-storage.ts`) por inyección desde `createServerApp`, permitiendo transacciones atómicas síncronas (`bun:sqlite`) y pruebas HTTP aisladas en SQLite `:memory:` con directorios temporales.
3. **Errores homogéneos:** Toda regla de negocio o validación lanza subclases de `AppError` ([errors.ts](../apps/server/src/lib/errors.ts)), serializadas por `registerErrorHandler` ([app.ts](../apps/server/src/app.ts)) en `{ error: string, details?: unknown }`.
4. **Separación código vs datos:** Ningún archivo de ejecución (`ticketflow.db`, evidencias multimedia, sesiones) vive dentro del árbol de código de las apps o paquetes (véase [ADR-0001](../docs/adr/0001-edge-sqlite-and-persistent-data-dir.md)).

---

## 4. Módulos de Dominio, Reglas de Negocio e Invariantes

Los campos exactos de tablas y contratos residen en [schema.ts](../packages/db/src/schema.ts) y `packages/shared/src/`.

- **Taller (`/api/taller`):**
  - Recepción por equipo con folio secuencial `TK-XXXX` y alta inline de Cliente por teléfono único si no se envía `clienteId`.
  - Flujo de estados: `RECIBIDO` → `DIAGNOSTICO` → `EN_REPARACION` → `LISTO` → `ENTREGADO` / `CANCELADO`.
  - **Fiado por Confianza** ([ADR-0003](../docs/adr/0003-workshop-trust-credit-and-sealed-sale-prices.md)): `estado = "ENTREGADO"` está desacoplado de `saldoPendiente > 0`.
  - **Bitácora:** diferencia Nota Pública (`esPrivada = 0`) de Nota Privada (`esPrivada = 1`), registrando transiciones, ajustes de costo y abonos.
- **Adjuntos (`/api/upload` y `/uploads/*`):**
  - Límites y MIME permitidos definidos en `ADJUNTO_LIMITS` y `ALLOWED_MIME_TYPES` (`@ticketflow/shared`).
  - Almacenamiento en disco local con soporte HTTP `Range` (audio/video) y validación anti path-traversal en `/uploads/*`.
- **Inventario (`/api/inventario`):**
  - Modelo `Categoria` → `Producto` → `Variación` (SKU `codigo` único global) → `VariacionImagen` (hasta 5 fotografías por `Variación`, `orden = 0` como portada, almacenadas en `<UPLOADS_DIR>/productos/`).
  - Obligatoriedad de fotografías ([ADR-0004](../docs/adr/0004-variation-owned-catalog-photos-and-grouped-pos.md)): al menos 1 fotografía por `Variación` en Productos físicos al crear o editar; opcional en Servicios.
  - Un **Servicio** (`esServicio = 1`) nunca descuenta `stock`.
  - Eliminación segura: borrado físico (incluyendo archivos de imágenes en disco) si la Variación nunca se ha vendido; archivado (`activo = 0`) si tiene historial en `VentaDetalle` conservando sus fotografías intactas, con endpoint de reactivación.
- **Punto de Venta (`/api/pos`):**
  - Catálogo agrupado en una tarjeta por `Producto` con carrusel automático en hover (`pointerType === "mouse"`, `prefers-reduced-motion`) y selector rápido de `Variación` cuando existen ≥ 2 opciones, manteniendo adición directa en 1 clic para productos simples/servicios y por escaneo exacto de SKU.
  - Transacción síncrona `bun:sqlite`: crea `Venta` (persistiendo `montoEfectivo` y `montoTarjeta` en columnas explícitas `NOT NULL DEFAULT 0`), inserta `VentaDetalle` sellando `precioUnit` ([ADR-0003](../docs/adr/0003-workshop-trust-credit-and-sealed-sale-prices.md)) y descuenta `stock` únicamente cuando `!esServicio`.
  - En `Pago Mixto`, `validarPagoVenta` (`@ticketflow/shared`) verifica que `montoEfectivo + montoTarjeta` cuadre con el total (`tolerancia <= 0.01`); el desglose financiero y el resumen de `Corte de Caja` se centralizan en `@ticketflow/shared` (`finanzas.ts`).
- **Corte de Caja y Arqueo (`/api/corte-caja`):**
  - Solo puede existir un Corte de Caja con `estado = "ABIERTO"` a la vez.
  - Saldo teórico en tiempo real: `montoInicial + ventasEfectivo + pagosEfectivo` (sumando únicamente la porción en efectivo de ventas con `Pago Mixto`).
  - Al cerrar, calcula `diferencia = montoReal - montoCalculado`; el frontend aplica bandas de tolerancia operativa y auditoría en el Arqueo.
- **Clientes (`/api/clientes`):**
  - El teléfono único es la llave de vinculación entre Taller, POS y consultas de WhatsApp. No almacena datos fiscales (RFC) por simplicidad operativa.
- **Autenticación y Usuarios (`/api/auth`):**
  - Acceso uniforme sin contraseñas para todos los roles (`ADMIN`, `TECNICO`, `MOSTRADOR`) mediante selector visual de `Usuario` + PIN numérico obligatorio de 4 dígitos almacenado con Argon2 ([ADR-0005](../docs/adr/0005-pin-only-stateless-cookie-auth.md)).
  - Límite de intentos progresivo por `usuarioId`: 5 fallos → bloqueo de 5 minutos; cualquier fallo posterior tras expirar ese bloqueo → bloqueo de 15 minutos; un inicio de sesión exitoso reinicia el contador.
  - Sesión ligera en cookie `HttpOnly` firmada con HMAC-SHA256 (`SameSite=Lax`, `Path=/`, TTL de 8 horas, `Secure` condicional para HTTPS/túnel) con secreto persistido en `<dataDir>/.auth-secret` si `AUTH_SECRET` no está definido.
  - El middleware `requireAuth` valida firma, expiración y estado activo en SQLite por llave primaria (revocación inmediata al desactivar o cambiar rol); `requireAdmin` restringe `/api/auth/usuarios*` al rol `ADMIN`, impidiendo desactivar o degradar al último `ADMIN` activo y sin exponer hashes `pin` ni realizar borrado físico.
- **WhatsApp (`/api/whatsapp`):**
  - `GET /api/whatsapp/consultar/:telefono` expone el estado de los Tickets del Cliente filtrando estrictamente `esPrivada === 0` (nunca expone notas privadas).
- **Impresión Térmica (`/api/impresion` — Diseñado / Roadmap inmediato):**
  - Centralizada en `apps/server` ([ADR-0006](../docs/adr/0006-server-side-raw-printing-zpl-escpos.md) y [docs/hardware/impresion.md](../docs/hardware/impresion.md)) sobre dos transportes RAW: `WINDOWS_SPOOLER` (vía `winspool.drv` con `bun:ffi`, sin addons C++ de npm) y `TCP_RAW` (puerto `9100`).
  - Perfiles iniciales: **Ribetec RT-420ME** (`ETIQUETAS`, ZPL II, `203 DPI`, preset `50 × 25 mm`, plantillas de `Ticket`, `Variación` y `Etiqueta` personalizada libre) y **EPSON TM-T20III Receipt** (`COMPROBANTES`, ESC/POS, `80 mm` / `58 mm`, corte parcial `GS V`, cajón RJ12 `ESC p`, `Comprobante` de `Venta` inicial).
  - Configuración persistida en SQLite (`Impresora`, `ConfiguracionNegocio`) administrada por `ADMIN` (`requireAdmin`) y ejecución estrictamente *best-effort* (un fallo de hardware nunca revierte una `Venta` ni un `Ticket`).

---

## 5. Datos Persistentes: Desarrollo vs Producción

| Entorno | Ubicación | Contenido | Resolución |
| :--- | :--- | :--- | :--- |
| **Desarrollo (actual)** | `<root>/data/` (ignorado en git) | `ticketflow.db`, `uploads/tickets/` | `packages/db/src/paths.ts` (`DATABASE_URL`, `UPLOADS_DIR`) |
| **Producción (objetivo)** | `AppData\Roaming\TicketFlow\` (`TICKETFLOW_DATA_DIR`) | `ticketflow.db`, `adjuntos/`, `whatsapp-auth/`, `config.json`, `backups/` | Binarios en `AppData\Local\Programs\TicketFlow\` separados de los datos |

---

## 6. Estado Actual vs Roadmap

### Implementado hoy
- Monorepo Bun completo (`apps/server`, `apps/web`, `packages/shared`, `packages/db`, `data/`).
- Los 8 módulos verticales del backend con validación Zod compartida y Drizzle ORM (`bun:sqlite` WAL).
- Estación de trabajo web (`apps/web`) con diseño dual-theme OKLCH ([DESIGN.md](../DESIGN.md)).

### Roadmap y Extensiones Previstas
- **Instalador único Windows (`apps/desktop` — Tauri v2):** `TicketFlow-Server-Setup.exe` viviendo en la bandeja del sistema, gestionando dos sidecars:
  1. `ticketflow-server.exe` (`bun build --compile` con Hono + estáticos de `apps/web/dist` + SQLite WAL + `packages/whatsapp` basado en `@whiskeysockets/baileys` sin Chromium + anuncio mDNS `ticketflow.local`).
  2. `cloudflared.exe` (Cloudflare Tunnel configurado desde la UI).
- **One-Click Update:** manifiesto `latest.json` firmado (GitHub Releases / Cloudflare R2) → apagado limpio de `ticketflow-server.exe` y `cloudflared.exe` → respaldo automático `backups/pre-vX.Y.Z.db` antes de migraciones → reinicio.
- **Conectividad multi-dispositivo sin instaladores extra:** PC servidor vía Tauri/`localhost:3000`; PCs secundarias vía `http://ticketflow.local:3000` (PWA); iPhones de técnicos vía HTTPS (Cloudflare Tunnel) o LAN Wi-Fi subiendo evidencias comprimidas en navegador (`~250–350 KB`). La impresión térmica RAW se sirve centralizada desde `apps/server` para USB local y LAN ([ADR-0006](../docs/adr/0006-server-side-raw-printing-zpl-escpos.md)), por lo que un instalador ligero `TicketFlow-Client-Setup.exe` solo se agregará si una caja secundaria exige hardware USB dedicado no compartido en red.
- **Backups nocturnos:** sincronización automatizada de `TICKETFLOW_DATA_DIR` / `data/` hacia **Google Drive**.
- **Portal público de clientes (`apps/portal`):** consulta de estado de reparación compartiendo [DESIGN.md](../DESIGN.md) global y `@ticketflow/shared`.

---

## 7. Deuda Técnica Conocida

- **ESLint en `apps/web`:** existen 39 hallazgos preexistentes (35 errores y 4 advertencias por `no-explicit-any` y `react-hooks/set-state-in-effect`) pendientes de limpieza gradual.
