---
status: accepted
---

# Server-side RAW thermal printing with ZPL II and ESC/POS adapters

TicketFlow opera en mostradores y talleres locales desde un servidor Windows (`apps/server` empaquetado en `apps/desktop`), con acceso simultáneo desde la PC principal, estaciones secundarias en red local (LAN) y dispositivos móviles de técnicos vía Wi-Fi o Cloudflare Tunnel (véase [ADR-0002](0002-monorepo-for-single-installer-packaging.md)). Para soportar impresión térmica rápida de `Comprobante`s de `Venta` y `Etiqueta`s con códigos QR sin exigir drivers ni puentes locales en cada navegador cliente, decidimos centralizar el envío de comandos RAW en `apps/server` mediante una capa de abstracción por protocolo (`ZPL II` y `ESC/POS`) y dos transportes físicos:

- **`WINDOWS_SPOOLER`:** envío directo en modo `RAW` contra la cola local de Windows (`winspool.drv`) usando `bun:ffi`, evitando por completo addons nativos C++ de npm (`node-printer`, `usb`, `sharp`) para mantener intacta la compilación en un único binario `ticketflow-server.exe` (`bun build --compile --target=bun-windows-x64`).
- **`TCP_RAW`:** conexión directa por socket TCP nativo (`node:net`) al puerto `9100` para impresoras conectadas por Ethernet en la LAN.

El soporte inicial estandariza dos perfiles de hardware documentados en [docs/hardware/impresion.md](../hardware/impresion.md):
1. **Ribetec RT-420ME (`ETIQUETAS`, ZPL II, 203 DPI):** `Etiqueta`s con dimensiones configurables en milímetros (preset inicial `50 × 25 mm`), codificación UTF-8 (`^CI28`) y tres plantillas iniciales (`Ticket` de taller, `Variación` de inventario y `Etiqueta` personalizada libre).
2. **EPSON TM-T20III Receipt (`COMPROBANTES`, ESC/POS, 203 DPI):** papel de `80 mm` (48 columnas) por defecto y `58 mm` (35 columnas) configurable, corte parcial automático (`GS V`), pulso opcional al cajón de dinero RJ12 (`ESC p`) y cabecera del negocio con logo monocromático raster (`GS v 0`). El alcance inicial de documentos ESC/POS cubre el `Comprobante` de `Venta` (con reimpresión), dejando preparados los contratos extensibles para `Comprobante` de `Ticket` y resumen de `Corte de Caja`.

La configuración de `Impresora`s y datos de cabecera del negocio se persiste en SQLite (`packages/db`), se administra únicamente por `Usuario`s con rol `ADMIN` (`requireAdmin`, véase [ADR-0005](0005-pin-only-stateless-cookie-auth.md)) a través del módulo `/api/impresion`, y toda operación de impresión se ejecuta de forma estrictamente desacoplada y *best-effort*: un fallo físico de impresora (desconectada, sin papel, timeout) **jamás revierte una `Venta` ni un `Ticket`**.

## Considered Options

- **Impresión desde el navegador (`window.print()`, WebUSB, WebSerial o QZ Tray):** descartado porque `window.print()` abre diálogos modales lentos e inconsistentes entre navegadores (especialmente en iOS Safari), WebUSB/WebSerial no funcionan de forma uniforme en iOS ni en conexiones LAN HTTP, y QZ Tray obliga a instalar y mantener agentes/certificados en cada estación cliente.
- **Dependencias nativas C++ en Node (`node-printer`, `usb`, `sharp`):** descartado porque complican o rompen el empaquetado standalone de `ticketflow-server.exe` en Windows.
- **Configuración en `config.json` o `.env` en lugar de SQLite:** descartado porque SQLite ya participa en el respaldo automático previo a migraciones (`backups/pre-v*.db`) y permite administración centralizada desde la interfaz web por `ADMIN` sin editar archivos ni reiniciar el servidor.
- **Cola persistente de reintentos en segundo plano (worker SQLite) en la primera versión:** descartado por sobreingeniería inicial; en mostrador el operador necesita retroalimentación inmediata del fallo y un botón explícito de **Reintentar / Reimprimir**.

## Consequences

- La redimensión y conversión a bitmap monocromático 1-bit del logo comercial se realiza en el `<canvas>` del navegador al guardarlo desde la vista de `ADMIN`, almacenando el resultado listo para emitir `GS v 0` sin librerías nativas de procesamiento de imágenes en `apps/server`.
- Los errores de comunicación con una `Impresora` se serializan como `AppError` (`502`/`503`) con detalle legible para que el frontend muestre alerta y acción de reintento sin comprometer la transacción comercial ya confirmada.
- No se requiere `TicketFlow-Client-Setup.exe` ([ADR-0002](0002-monorepo-for-single-installer-packaging.md)) mientras las `Impresora`s operen conectadas al servidor Windows o accesibles por Ethernet en la LAN.
