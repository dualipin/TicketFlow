# Especificación Técnica de Impresión Térmica — TicketFlow

> Decisión arquitectónica: [ADR-0006](../adr/0006-server-side-raw-printing-zpl-escpos.md) · Vocabulario canónico: [GLOSSARY.md](../../GLOSSARY.md) · Especificación general: [context/spec.md](../../context/spec.md)

## 1. Propósito y Alcance Inicial

TicketFlow centraliza la impresión térmica RAW en `@ticketflow/server` para que cualquier operador en mostrador, PC secundaria en LAN o dispositivo móvil (vía Wi-Fi o Cloudflare Tunnel) pueda emitir `Comprobante`s y `Etiqueta`s sin instalar drivers, certificados ni puentes locales (como QZ Tray) en el cliente.

El soporte inicial cubre dos equipos de referencia:
- **Ribetec RT-420ME (`ETIQUETAS`):** impresión de códigos QR e información personalizada mediante **ZPL II**.
- **EPSON TM-T20III Receipt (`COMPROBANTES`):** impresión de `Comprobante` de `Venta` mediante **ESC/POS**, con soporte para corte parcial, cajón de dinero RJ12 y logo monocromático.

---

## 2. Matriz de Hardware Soportado Inicialmente

| Característica | Ribetec RT-420ME | EPSON TM-T20III Receipt |
| :--- | :--- | :--- |
| **Rol en TicketFlow** | `ETIQUETAS` | `COMPROBANTES` |
| **Perfil (`modeloPerfil`)** | `RIBETEC_RT420ME` | `EPSON_TM_T20III` |
| **Tecnología** | Térmica directa (sin ribbon) | Térmica lineal |
| **Resolución** | `203 DPI` (`8 dots/mm`) | `203 × 203 DPI` |
| **Ancho físico / área útil** | Rollos `25–104 mm` (máx. `104 mm` / `832 dots`) | Papel `80 mm` (`79.5 ± 0.5 mm`, **48 cols**) o `58 mm` (`57.5 ± 0.5 mm`, **35 cols** con guía) |
| **Velocidad máxima** | Hasta `152 mm/s` (`5–6 ips`) | Hasta `250 mm/s` |
| **Protocolo adoptado** | **ZPL II** (`^CI28` UTF-8) *(el equipo también emula EPL/TSPL)* | **ESC/POS** (`ESC t 19` CP858) |
| **Conectividad física** | `USB 2.0` + `Ethernet RJ45` | `USB 2.0` / `USB + Serial` / `Ethernet 10/100Base-TX` *(según variante)* |
| **Transportes soportados** | `WINDOWS_SPOOLER` (RAW) y `TCP_RAW` (`:9100`) | `WINDOWS_SPOOLER` (RAW) y `TCP_RAW` (`:9100`) |
| **Periféricos / extras** | Detección de gap/marca negra por calibración | Guillotina auto-cutter (`GS V`), puerto modular **RJ12** para cajón (`ESC p`, 24V) |

---

## 3. Arquitectura de Capas y Extensibilidad

```mermaid
flowchart LR
    Clients["Clientes Web / Móvil\n(Mostrador, LAN, Tunnel)"] --> Api["/api/impresion\n(requireAuth / requireAdmin)"]
    Api --> Service["impresion.service.ts\n(best-effort, sin rollback)"]
    Service --> Zpl["ZplBuilder\n(RIBETEC_RT420ME)"]
    Service --> EscPos["EscPosBuilder\n(EPSON_TM_T20III)"]
    Zpl --> Spooler["WindowsSpoolerTransport\n(bun:ffi -> winspool.drv RAW)"]
    Zpl --> Tcp["TcpRawTransport\n(node:net -> IP:9100)"]
    EscPos --> Spooler
    EscPos --> Tcp
```

### Restricción de empaquetado (`ticketflow-server.exe`)
El sidecar de servidor (`apps/server/scripts/build-sidecar.ts`) se compila en un único binario Windows x64 mediante `bun build --compile`. Por esta razón:
- **No se utilizan addons C++ nativos de npm** (`node-printer`, `usb`, `sharp`).
- `WindowsSpoolerTransport` invoca directamente la DLL del sistema `winspool.drv` mediante `bun:ffi` (`OpenPrinterW`, `StartDocPrinterW` con tipo `"RAW"`, `StartPagePrinter`, `WritePrinter`, `EndPagePrinter`, `EndDocPrinter`, `ClosePrinter`).
- `TcpRawTransport` utiliza sockets TCP estándar (`node:net`) con timeout de `5000 ms` hacia el puerto `9100`.
- La conversión del logo del negocio a raster monocromático 1-bit (`GS v 0`) se ejecuta en `<canvas>` desde el navegador al configurarlo en `ADMIN`.

### Cómo agregar un nuevo modelo de impresora
1. Registrar el nuevo identificador en `PERFILES_IMPRESORA` dentro de `packages/shared/src/impresion.ts` indicando su rol (`COMPROBANTES` o `ETIQUETAS`), protocolo (`ESC_POS` o `ZPL`) y límites físicos (DPI, ancho máximo en mm o columnas).
2. Reutilizar `WindowsSpoolerTransport` y `TcpRawTransport` sin cambios.
3. Si el modelo respeta ZPL II o ESC/POS estándar, reutilizar `ZplBuilder` / `EscPosBuilder` parametrizado por capacidades; solo agregar un adaptador dedicado si un fabricante requiere secuencias propietarias distintas.

---

## 4. Especificación ZPL II — Ribetec RT-420ME

### 4.1 Conversión de milímetros a dots y límites
- Fórmula: `dots = Math.round(mm * dpi / 25.4)` (a `203 DPI`, `1 mm ≈ 7.992 dots`).
- Límites validados en `@ticketflow/shared`:
  - `anchoMm`: `20` a `104` mm (`160` a `832` dots).
  - `altoMm`: `15` a `300` mm.
  - **Preset inicial por defecto:** `50 × 25 mm` (`400 × 200 dots`).

### 4.2 Codificación y sanitización obligatoria
- Toda etiqueta inicia con `^XA` y `^CI28` (UTF-8) para soportar acentos, `ñ`, `¿`, `¡` y símbolos monetarios, y cierra con `^XZ`.
- Todo texto proveniente de usuario (`clienteNombre`, `dispositivo`, `productoNombre`, `variacionNombre`, líneas personalizadas, contenido QR) **debe sanitizarse** eliminando o sustituyendo los caracteres de control ZPL (`^`, `~`) y saltos de línea no esperados antes de interpolar en comandos `^FD...^FS`.

### 4.3 Plantillas Iniciales

| Plantilla | Contenido del QR | Campos impresos | Uso principal |
| :--- | :--- | :--- | :--- |
| **Etiqueta de `Ticket`** | Folio exacto `TK-XXXX` *(o URL del portal público cuando `urlPortalBase` esté configurado)* | Folio `TK-XXXX`, dispositivo, nombre de `Cliente`, fecha de recepción | Pegar al equipo o bolsa en taller |
| **Etiqueta de `Variación`** | Código SKU exacto (`Variación.codigo`, compatible con adición 1-clic en POS) | Nombre de `Producto`, nombre de `Variación`, SKU, precio base *(opcional)* | Etiquetar mercancía en inventario |
| **Etiqueta Personalizada** | Cadena libre definida por el operador | Título opcional + hasta 5 líneas editables | QR de Wi-Fi, ubicaciones, notas rápidas |

### 4.4 Ejemplo ZPL II (`50 × 25 mm` — `400 × 200 dots`, 203 DPI)

```zpl
^XA
^CI28
^PW400
^LL200
^LH0,0
^FO16,20^BQN,2,4^FDQA,TK-0042^FS
^FO144,24^A0N,26,26^FDTK-0042^FS
^FO144,58^A0N,20,20^FB240,2,0,L^FDMacBook Air M1^FS
^FO144,108^A0N,18,18^FB240,1,0,L^FDCli: Ana Pérez^FS
^FO144,136^A0N,16,16^FD27/12/2026^FS
^PQ1
^XZ
```

---

## 5. Especificación ESC/POS — EPSON TM-T20III Receipt

### 5.1 Comandos base y maquetación
- **Inicialización:** `ESC @` (`0x1B 0x40`).
- **Tabla de caracteres:** `ESC t 19` (`0x1B 0x74 0x13`, CP858 con soporte para `á é í ó ú ñ Á É Í Ó Ú Ñ ¿ ¡ $`).
- **Alineación y énfasis:** `ESC a n` (`0` izq, `1` centro, `2` der), `ESC E n` (negrita), `GS ! n` (escala de fuente).
- **Anchos soportados:**
  - `80 mm` (**por defecto**): `48` columnas estándar.
  - `58 mm` (con guía separadora física): `35` columnas estándar.
- **Logo monocromático opcional:** `GS v 0 m xL xH yL yH d1...dk` usando el bitmap 1-bit pre-procesado en `ConfiguracionNegocio.logoRasterBase64`.
- **Corte parcial automático:** `GS V 66 3` (`0x1D 0x56 0x42 0x03`).
- **Apertura de cajón de dinero RJ12:** `ESC p 0 25 250` (`0x1B 0x70 0x00 0x19 0xFA`) emitido únicamente cuando la impresora tiene habilitado `abrirCajonEfectivo` y la operación involucra efectivo (`EFECTIVO` o `MIXTO`) o solicitud explícita.

### 5.2 Alcance inicial y plantillas extensibles
- **Alcance inicial implementado:** **`Comprobante` de `Venta`** (y reimpresión desde historial):
  - Cabecera del negocio (logo opcional + nombre comercial, dirección, teléfono).
  - Folio de `Venta` (`#ID`), fecha/hora, `Usuario` cajero y `Cliente` (o `"Público en General"`).
  - Desglose de ítems (`cantidad x precioUnit` sellado y `subtotal` alineado a la derecha).
  - Total, método de pago (`EFECTIVO` con monto recibido/cambio si aplica, `TARJETA`, `TRANSFERENCIA` o `Pago Mixto` con desglose de efectivo y tarjeta).
  - Pie de comprobante configurable + corte parcial + pulso opcional a cajón RJ12.
- **Plantillas ESC/POS reservadas para fases posteriores:**
  - `Comprobante` de `Ticket` (recepción, abonos y entrega con saldo pendiente en *Fiado por Confianza*).
  - Resumen de `Corte de Caja` y `Arqueo` al cerrar turno.

---

## 6. Persistencia (`packages/db`) y API (`/api/impresion`)

### 6.1 Tablas SQLite propuestas
- **`Impresora`:** `id`, `nombre`, `rol` (`COMPROBANTES | ETIQUETAS`), `modeloPerfil` (`EPSON_TM_T20III | RIBETEC_RT420ME`), `protocolo` (`ESC_POS | ZPL`), `transporte` (`WINDOWS_SPOOLER | TCP_RAW`), `destino` (nombre exacto de cola Windows o dirección IP), `puertoTcp` (default `9100`), `esPredeterminada` (`0 | 1`), `activa` (`1 | 0`), `opcionesJson` (JSON validado con Zod según protocolo), `createdAt`, `updatedAt`.
- **`ConfiguracionNegocio`:** singleton (`id = 1`) con `nombreComercial`, `direccion`, `telefono`, `pieComprobante`, `urlPortalPublico`, `logoRasterBase64`, `logoAnchoDots`, `logoAltoDots`, `updatedAt`.

### 6.2 Endpoints REST (`/api/impresion`)

| Método y ruta | Permiso | Descripción |
| :--- | :--- | :--- |
| `GET /api/impresion/impresoras` | `requireAuth` | Lista impresoras configuradas y su estado predeterminado |
| `POST /api/impresion/impresoras` | `requireAdmin` | Registra una nueva `Impresora` |
| `PATCH /api/impresion/impresoras/:id` | `requireAdmin` | Actualiza parámetros o impresora predeterminada |
| `DELETE /api/impresion/impresoras/:id` | `requireAdmin` | Elimina una `Impresora` |
| `GET /api/impresion/colas-locales` | `requireAdmin` | Lista colas instaladas en Windows (`Get-Printer`) |
| `GET /api/impresion/red/descubrir` | `requireAdmin` | Escanea subredes LAN privadas (`:9100` sin enviar bytes + mDNS) y devuelve impresoras detectadas |
| `POST /api/impresion/impresoras/:id/prueba` | `requireAdmin` | Envía página/etiqueta de prueba al hardware |
| `GET /api/impresion/negocio` | `requireAuth` | Consulta datos de cabecera y logo del negocio |
| `PUT /api/impresion/negocio` | `requireAdmin` | Actualiza cabecera y logo raster 1-bit |
| `POST /api/impresion/comprobantes/venta/:ventaId` | `requireAuth` | Imprime o reimprime `Comprobante` de `Venta` |
| `POST /api/impresion/cajon/abrir` | `requireAuth` | Envía pulso `ESC p` al cajón RJ12 |
| `POST /api/impresion/etiquetas/ticket/:ticketId` | `requireAuth` | Imprime `Etiqueta` ZPL de un `Ticket` (`copias`) |
| `POST /api/impresion/etiquetas/variacion/:variacionId` | `requireAuth` | Imprime `Etiqueta` ZPL de una `Variación` (`copias`) |
| `POST /api/impresion/etiquetas/personalizada` | `requireAuth` | Imprime `Etiqueta` ZPL libre (QR + texto) |

---

## 7. Operación, Resiliencia y Manejo de Errores

- **Principio *best-effort*:** la impresión nunca forma parte de la transacción SQLite de `Venta` ni de `Ticket`. Si la `Impresora` está apagada, sin papel o desconectada, el servidor devuelve `502`/`503` con mensaje descriptivo y la UI muestra una alerta no bloqueante con botón **Reintentar / Reimprimir**.
- **Disparadores en UI:**
  - **POS:** auto-impresión configurable al finalizar la `Venta` + botón manual **"Imprimir Comprobante"** y reimpresión en el historial de ventas.
  - **Taller / Inventario:** impresión bajo demanda con selector de copias (y opción configurable de auto-impresión al recibir `Ticket`).

---

## 8. Configuración en Windows y Checklist de Validación Física

### 8.1 Preparación en Windows
1. **Conexión USB (`WINDOWS_SPOOLER`):** instalar el driver oficial del fabricante (o cola *Generic / Text Only* en modo RAW passthrough) verificando en *Panel de control → Dispositivos e impresoras* el **nombre exacto** de la cola (sin espacios extra ni sufijos distintos) y seleccionándolo desde **Detectar colas de Windows** en TicketFlow.
2. **Conexión Ethernet (`TCP_RAW`):** conectar la impresora al router/switch de la red local (DHCP o IP estática) y usar **Buscar en red LAN** dentro de TicketFlow (o ingresar manualmente IP y puerto `9100`). El escaneo detecta equipos en `:9100` y mDNS sin enviar datos de impresión.
3. **Ribetec RT-420ME:** ejecutar calibración física de papel/etiqueta (`50 × 25 mm`) antes de la primera prueba para evitar desplazamientos entre etiquetas.

### 8.2 Checklist de Aceptación Física
- [ ] **RT-420ME USB y Ethernet:** impresión de etiqueta de prueba `50 × 25 mm` centrada y sin desbordes.
- [ ] **RT-420ME Escaneo QR:** lectura de `Etiqueta` de `Ticket` (`TK-XXXX`) con cámara móvil y de `Etiqueta` de `Variación` (SKU) con escáner de mostrador agregando 1-clic en POS.
- [ ] **RT-420ME UTF-8 y copias:** impresión de `Etiqueta` personalizada con `áéíóúñ` y `^PQ3` generando exactamente 3 copias limpias.
- [ ] **TM-T20III USB y Ethernet:** impresión de `Comprobante` de `Venta` en `80 mm` (48 cols) y `58 mm` (35 cols) con logo monocromático, acentos y símbolo `$`.
- [ ] **TM-T20III Periféricos:** corte parcial limpio (`GS V`) y apertura automática del cajón RJ12 (`ESC p`) en ventas en `EFECTIVO` y `MIXTO`.
- [ ] **Resiliencia:** desconectar o abrir la tapa de la impresora al cobrar una `Venta`; confirmar que la `Venta` se registra correctamente en SQLite, la UI muestra alerta de impresión y el botón **Reintentar** imprime al reconectar.
