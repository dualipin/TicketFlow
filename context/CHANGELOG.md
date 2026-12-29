# Registro de Cambios (Changelog)

Todos los cambios notables en la especificación y el proyecto se documentan en este archivo.

El formato está basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.0.0/),
y este proyecto adhiere a [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed
- Despacho único de impresión térmica en `@ticketflow/web` (`apps/web/src/lib/impresion-dispatch.ts`, `impresion-dispatch.test.ts` y `apps/web/src/queries/impresion/useImpresionOperativa.ts`) con separación estricta de canales por rol y protocolo (`comprobantes` ESC/POS vs `etiquetas` ZPL), sin restricción de transporte (`WINDOWS_SPOOLER` o `TCP_RAW`), reintentos homogéneos con diagnóstico de conexión y migración de las 8 vistas operativas (`PosTerminal`, `PosSaleSuccessModal`, `VentaDetailDrawer`, `CorteCajaView`, `CreateTicketModal`, `TicketDetailDrawer`, `InventarioView` y `CustomLabelDialog`).
- Unificación de `CreateProductoModal` y `EditProductoModal` en un único módulo profundo para `Inventario` (`apps/web/src/components/inventario/ProductoEditorModal.tsx` y `producto-editor-engine.ts`) con estado único de `Variación`es, limpieza automática de fotografías temporales huérfanas y suite de pruebas unitarias (`producto-editor-engine.test.ts`).

### Added
- Costura inyectable de base de datos en `@ticketflow/db` (`createDatabase`, `TicketFlowDb`, `DatabaseConnection`, `seed(database)`) y módulo unificado `UploadsStorage` (`apps/server/src/lib/uploads-storage.ts`) para guardado, borrado seguro, protección anti *path-traversal* y servicio HTTP con `Range` de `/uploads/*`.
- Inyección de `db` y `UploadsStorage` desde `createServerApp` hacia los 9 módulos verticales del servidor, con transacciones atómicas síncronas (`bun:sqlite`) en `Taller`, `Inventario` y `Corte de Caja` (limpieza de archivos en disco tras commit y compensación ante fallos de inserción).
- Harness de pruebas aisladas (`apps/server/src/test/create-test-context.ts` sobre SQLite `:memory:` + `tmpdir`) con migración de las suites existentes y nuevas suites de integración para `taller`, `adjuntos`, `corte-caja`, `clientes`, `whatsapp` y `uploads-storage`.
- Módulo financiero compartido en `@ticketflow/shared` (`packages/shared/src/finanzas.ts`) con `validarPagoVenta`, `desglosarPagoVenta`, `resumirCorteCaja` y `resumirVentasPorMetodo` como fuente única de verdad para el desglose de `Venta` (`Pago Mixto`) y `Corte de Caja`.
- Columnas explícitas `montoEfectivo` y `montoTarjeta` (`REAL NOT NULL DEFAULT 0`) en la tabla `Venta` con migración Drizzle (`packages/db/drizzle/`).
- Descubrimiento automático de impresoras térmicas en red LAN (`GET /api/impresion/red/descubrir` para `ADMIN` y selector **Buscar en red LAN** en `ImpresoraFormDialog`) combinando escaneo TCP sin escritura en `:9100`, mDNS/DNS-SD y enriquecimiento con ARP/OUI, banner HTTP `:80`, reverse DNS y cruce con impresoras ya registradas.
- ADR-0006 (`docs/adr/0006-server-side-raw-printing-zpl-escpos.md`), especificación técnica de impresión térmica en `docs/hardware/impresion.md` (Ribetec RT-420ME vía ZPL II y EPSON TM-T20III Receipt vía ESC/POS) y términos canónicos (`Comprobante`, `Etiqueta`, `Impresora`) en `GLOSSARY.md`.
- Módulo completo de impresión térmica RAW en el monorepo:
  - `@ticketflow/shared`: contratos, límites, capacidades por perfil y schemas Zod en `packages/shared/src/impresion.ts`.
  - `@ticketflow/db`: tablas `Impresora` y `ConfiguracionNegocio` con migración versionada en `packages/db/drizzle/`.
  - `@ticketflow/server`: `PrinterError` (`502`/`503`), transportes `WINDOWS_SPOOLER` (`bun:ffi` → `winspool.drv` sin addons nativos C++ de npm) y `TCP_RAW` (`:9100`), generadores `ZplBuilder` (`^CI28`, sanitización anti-inyección, QR para `Ticket`/`Variación`/libre) y `EscPosBuilder` (CP858 español, 80/58 mm, raster `GS v 0`, corte `GS V`, pulso RJ12 `ESC p`), y vertical slice `/api/impresion` con protección `requireAuth`/`requireAdmin`.
  - `@ticketflow/web`: panel administrativo `/impresion` (solo `ADMIN`) con detección de colas de Windows, pruebas de impresión y conversor de logo monocromático 1-bit en `<canvas>`; modal global `CustomLabelDialog`; e integración *best-effort* con reintento en POS (`PosTerminal`, `PosSaleSuccessModal`, `VentaDetailDrawer`), `CorteCajaView` (*Abrir Cajón*), Taller (`TicketDetailDrawer`, `CreateTicketModal`) e Inventario (`InventarioView`).
  - Validación de compilación y smoke test en el sidecar Windows (`ticketflow-server-x86_64-pc-windows-msvc.exe`).
- Paquete interno `packages/shared` (`@ticketflow/shared`) como fuente única de verdad para schemas Zod, constantes de adjuntos y tipos de dominio entre servidor y clientes.
- Paquete interno `packages/db` (`@ticketflow/db`) con esquema Drizzle ORM (`bun:sqlite` WAL), relaciones v2, seed idempotente, `drizzle.config.ts` y resolución unificada de rutas hacia `data/`.
- Directorio centralizado `data/` en la raíz (`data/ticketflow.db` y `data/uploads/`) ignorado en git.
- `tsconfig.base.json` y scripts nativos de Bun en el `package.json` raíz (`dev`, `build`, `test`, `lint`, `db:*`).
- Helpers de servidor `apps/server/src/app.ts` (`createApp`, `registerErrorHandler`) y `apps/server/src/lib/validate.ts` (`throwOnValidationError`).
- Documentación estructurada del proyecto: `GLOSSARY.md`, `docs/adr/` (`0001`–`0003`), `README.md` raíz, `context/CHANGELOG.md` y especificación técnica completa en `context/spec.md`.
- ADR-0004 (`docs/adr/0004-variation-owned-catalog-photos-and-grouped-pos.md`) y actualización de `Variación` en `GLOSSARY.md` definiendo fotografías de catálogo por `Variación`, captura compatible con iOS Safari y agrupación de tarjetas por `Producto` con carrusel en el POS.
- Tabla `VariacionImagen`, endpoints `/api/inventario/imagenes` (almacenamiento en `<UPLOADS_DIR>/productos/`), validación de 1..5 fotos por `Variación` en Productos físicos, compresión con fallback a JPEG para iOS Safari, miniaturas en Inventario y Carrito del POS, y catálogo agrupado por `Producto` con selector rápido de `Variación` y carrusel automático en hover (`pointerType === "mouse"`, `prefers-reduced-motion`).
- ADR-0005 (`docs/adr/0005-pin-only-stateless-cookie-auth.md`): autenticación uniforme sin contraseñas con PIN de 4 dígitos, cookie `HttpOnly` firmada con HMAC-SHA256 (`Secure` condicional en HTTPS) y verificación inmediata por PK en SQLite (`requireAuth` / `requireAdmin`).
- Vista administrativa de **Usuarios** (`apps/web/src/components/usuarios/UsuariosView.tsx`) accesible solo para `ADMIN` con alta, edición de nombre/rol, restablecimiento de PIN y activación/desactivación sin borrado físico ni degradación del último `ADMIN` activo.
- Empaquetado para Windows e instalador único (`TicketFlow-Server-Setup.exe`):
  - Migraciones iniciales de Drizzle (`packages/db/drizzle/`), soporte de `TICKETFLOW_DATA_DIR` (`resolveBaseDataDir`, `resolveBackupsDir`, `resolveConfigPath`), `runStartupMigrations()` con respaldo automático previo (`backups/pre-v*.db`) y `ensureInitialAdmin()` para instalaciones limpias.
  - Modo standalone en `@ticketflow/server` (servicio embebido de `apps/web/dist`, `POST /__internal/shutdown` protegido por token y loopback, script `bun run build:sidecar` generando `ticketflow-server-x86_64-pc-windows-msvc.exe`).
  - Cascarón de escritorio `apps/desktop` (Tauri v2 NSIS per-user en español) con sidecars `ticketflow-server` y `cloudflared`, bandeja del sistema, inicio automático con Windows, instancia única, panel de control nativo y auto-actualizaciones firmadas vía `.github/workflows/release.yml` hacia `dualipin/ticketflow-releases`.

### Changed
- `pos.service.ts`, `corte-caja.service.ts` (`getActivo`, `cerrar`, `list`) e `impresion.service.ts` dejan de serializar/parsear `[Pago Mixto: ...]` en `Venta.notas` mediante expresiones regulares y delegan al módulo financiero compartido; se corrige el desglose de `MIXTO` en `CorteZTicketModal` (`corte-caja-engine.ts`), los KPIs de `VentasHistorial` y se muestra el desglose en `VentaDetailDrawer`.
- Reorganización del monorepo: `packages/backend` → `apps/server` (`@ticketflow/server`) y `packages/frontend` → `apps/web` (`@ticketflow/web`).
- Migración de persistencia de Prisma hacia Drizzle ORM (`drizzle-orm/bun-sqlite`).
- Refactorización de las 5 rutas legacy del servidor (`auth`, `corte-caja`, `pos`, `taller`, `whatsapp`) a módulos verticales en `apps/server/src/modules/<modulo>/` validados con `@ticketflow/shared`.
- `apps/web/src/api/types.ts` ahora re-exporta los contratos desde `@ticketflow/shared`, conservando localmente solo estado puro de UI (`CartItem`).
- `DESIGN.md` movido a la raíz del repositorio como sistema de diseño global para todas las interfaces frontend de TicketFlow.
- Refactorización de `AGENTS.md`, `PRODUCT.md`, `apps/server/README.md` y `apps/web/README.md` para alinearse con la nueva arquitectura.

### Removed
- `Architecture.md` obsoleto (consolidado en `context/spec.md`, `GLOSSARY.md` y `docs/adr/`).
- `apps/server/src/routes/` (incluyendo `upload.ts` sin uso) y copias redundantes de schemas locales en módulos del servidor.
