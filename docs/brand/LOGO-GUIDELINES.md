# TicketFlow — Guía Rápida de Identidad (Logo Guidelines)

> Referencia operativa para desarrolladores, imprenta y material de mostrador. Alinea la identidad con el sistema **The Precision Bench** ([DESIGN.md](../../DESIGN.md)).

## 1. El logotipo (*Folio en Flujo*)
- **Idea:** Una placa de ticket técnico con muescas de registro descentradas en el tercio del talón (`1/3`) y dos canales escalonados en espacio negativo que trazan el flujo continuo del taller al cobro.
- **Versiones oficiales:**
  - **Símbolo solo:** `ticketflow-symbol-color.svg` (fondo claro), `ticketflow-symbol-dark.svg` (fondo oscuro, afinado ópticamente contra irradiación), `ticketflow-symbol-small-dark.svg` (corte reforzado para `16–24 px`).
  - **Monocromo / 1 bit:** `ticketflow-symbol-black.svg`, `ticketflow-symbol-white.svg`, `ticketflow-symbol-mono-f3632f.svg`, `ticketflow-symbol-mono-2f2f2f.svg`.
  - **Lockups:** `ticketflow-horizontal-color.svg` / `-dark.svg`, `ticketflow-stacked-color.svg` / `-dark.svg`, y `ticketflow-wordmark-black.svg` / `-white.svg`.
- **Archivos:** `docs/brand/svg/` (maestros vectoriales), `docs/brand/png/` (ráster de alta resolución) y `docs/brand/web-icons/` (set web y PWA).

## 2. Zona de resguardo (Clear space)
Mantener un margen libre mínimo de **`1 × d`** alrededor de los cuatro lados del logotipo, donde `d` equivale al diámetro del punto circular del talón (`30` unidades en el lienzo base de `256 × 256`, es decir, ~`12 %` del alto del símbolo). Esta zona escala proporcionalmente con el tamaño del logo.

## 3. Tamaños mínimos
| Versión | Pantalla | Impresión / Recibo térmico |
| :--- | :--- | :--- |
| **Horizontal** | `96 px` de ancho | `25 mm` de ancho |
| **Apilado (Stacked)** | `72 px` de ancho | `20 mm` de ancho |
| **Símbolo solo** | `16 px` (usar corte `small` o `favicon`) | `6 mm` (usar `ticketflow-symbol-black.svg`) |

## 4. Paleta cromática
| Nombre | HEX | RGB | CMYK (aprox.) | Pantone (aprox.) | Uso |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Obsidian Ink** | `#111111` | `17, 17, 17` | `0, 0, 0, 95` | Black 6 C | Tinta principal sobre fondos claros y contenedor app-icon |
| **Graphite Ink** | `#2f2f2f` | `47, 47, 47` | `0, 0, 0, 85` | 447 C | Variante monocroma suavizada |
| **Signal Ember** | `#f3632f` | `243, 99, 47` | `0, 72, 88, 0` | 1655 C | Punto indicador de estado activo (< 5 % de superficie) |
| **Chalk / Alabaster** | `#f3f3f3` / `#ffffff` | `243, 243, 243` | `0, 0, 0, 4` | — | Tinta principal sobre fondos oscuros / lienzo claro |

**Combinaciones aprobadas:**
- **Modo claro:** símbolo y tipografía `#111111` + punto `#f3632f` sobre `#ffffff` o `#fafafa`.
- **Modo oscuro / App icon:** símbolo y tipografía `#f3f3f3` + punto `#f3632f` sobre `#111111` o `#161716`.
- **Impresión térmica (58 / 80 mm) y sello 1 bit:** usar exclusivamente `ticketflow-symbol-black.svg` (todos los recortes, incluido el punto del talón, permanecen abiertos en transparencia real con `fill-rule="evenodd"`).

## 5. Tipografía y licencias
- **Wordmark:** **Inter Variable** peso `500` (`Medium`), `letter-spacing: -0.026em`.
- **Licencia:** **SIL Open Font License (OFL) 1.1**, incluida en el proyecto mediante `@fontsource-variable/inter`.
- **Nota de producción:** Todos los **símbolos** son trazados vectoriales puros (`<path>` y `<circle>`). Los archivos de **lockup** conservan `<text>` editable; antes de enviar a imprenta comercial, corte de vinilo o bordado, convertir el texto a contornos (*Create Outlines* / *Object to Path*).

## 6. Usos incorrectos (Don'ts)
- No estirar, aplastar ni rotar el símbolo o los lockups.
- No añadir sombras paralelas, brillos, biseles ni gradientes (prohibido por [DESIGN.md](../../DESIGN.md)).
- No recolorear el punto del talón ni el cuerpo fuera de la paleta aprobada.
- No rellenar los recortes negativos con blanco sólido artificial; usar los maestros con agujeros reales (`evenodd`).
- No recrear el wordmark escribiendo `TicketFlow` con otra tipografía o peso (`font-bold` / `font-black`).

## 7. Notas de entrega y propiedad intelectual
- El kit web (`TicketFlowLogo.tsx`, `favicon.svg`, `apple-touch-icon.png`, `site.webmanifest`) está integrado directamente en `apps/web/`.
- Este diseño no sustituye una búsqueda formal de registro marcario ante el IMPI, USPTO o bases de datos de propiedad industrial antes de un registro comercial.
