---
name: TicketFlow
description: "Estación de trabajo minimalista editorial y técnica para taller y punto de venta, construida con tokens y primitivas estándar de shadcn/ui y Base UI."
colors:
  signal-ember: "#f3632f"
  burnt-rust: "#b7410e"
  burnt-rust-dark: "#e8743f"
  graphite-ink: "#2f2f2f"
  obsidian-text: "#151515"
  carbon-title: "#1d1d1f"
  pewter-muted: "#6e6e73"
  silver-chart: "#a0a0a0"
  alabaster-canvas: "#ffffff"
  alabaster-card: "#fafafa"
  alabaster-popover: "#fafafadb"
  mist-surface: "#f1f1f1"
  hairline-light: "#1818180f"
  input-hairline-light: "#00000017"
  obsidian-canvas: "#111111"
  obsidian-sidebar: "#161716"
  obsidian-card: "#1a1b1a"
  obsidian-popover: "#242625db"
  chalk-primary: "#eeeeee"
  chalk-text: "#f3f3f3"
  frost-title: "#f5f5f7"
  ash-muted: "#a1a1a6"
  slate-chart: "#858585"
  frost-surface-dark: "#ffffff1a"
  hairline-dark: "#ffffff1c"
typography:
  headline:
    fontFamily: '"Inter Variable", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "1.25rem"
    fontWeight: 500
    lineHeight: 1.25
    letterSpacing: "-0.026em"
  title:
    fontFamily: '"Inter Variable", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "1rem"
    fontWeight: 500
    lineHeight: 1.35
    letterSpacing: "-0.026em"
  body:
    fontFamily: '"Inter Variable", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "-0.012em"
  label:
    fontFamily: '"Inter Variable", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "-0.012em"
  mono:
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace'
    fontSize: "0.8125rem"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0em"
rounded:
  sm: "0.5rem"
  md: "0.625rem"
  lg: "0.75rem"
  xl: "1rem"
  pill: "9999px"
spacing:
  xs: "0.25rem"
  sm: "0.5rem"
  md: "1rem"
  lg: "1.5rem"
  xl: "2rem"
components:
  button-primary:
    backgroundColor: "{colors.graphite-ink}"
    textColor: "{colors.alabaster-canvas}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "0 12px"
    height: "36px"
  button-outline:
    backgroundColor: "{colors.alabaster-canvas}"
    textColor: "{colors.obsidian-text}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "0 12px"
    height: "36px"
  button-secondary:
    backgroundColor: "{colors.mist-surface}"
    textColor: "{colors.obsidian-text}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "0 12px"
    height: "36px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.pewter-muted}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "0 12px"
    height: "36px"
  button-destructive:
    backgroundColor: "{colors.burnt-rust}"
    textColor: "{colors.alabaster-canvas}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "0 12px"
    height: "36px"
  card:
    backgroundColor: "{colors.alabaster-card}"
    textColor: "{colors.carbon-title}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: "24px"
  input:
    backgroundColor: "{colors.alabaster-canvas}"
    textColor: "{colors.obsidian-text}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "4px 12px"
    height: "36px"
  badge-secondary:
    backgroundColor: "{colors.mist-surface}"
    textColor: "{colors.obsidian-text}"
    typography: "{typography.label}"
    rounded: "6px"
    padding: "2px 8px"
    height: "20px"
  badge-destructive:
    backgroundColor: "{colors.burnt-rust}"
    textColor: "{colors.alabaster-canvas}"
    typography: "{typography.label}"
    rounded: "6px"
    padding: "2px 8px"
    height: "20px"
  sidebar-item-active:
    backgroundColor: "{colors.mist-surface}"
    textColor: "{colors.obsidian-text}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "8px 12px"
    height: "36px"
---

# Design System: TicketFlow

## Overview

**Creative North Star: "The Precision Bench"**

TicketFlow adopta la estética de una mesa de trabajo técnica calibrada al estilo de las herramientas nativas de desarrollo en macOS: silenciosa, monocromática y libre de ornamento. Toda la interfaz se construye exclusivamente con tokens semánticos estándar de shadcn/ui y primitivas accesibles de Base UI, priorizando la legibilidad inmediata de folios, montos y estados operativos en entornos de mostrador y taller.

La jerarquía visual se resuelve mediante espacio en blanco generoso, separación por capas tonales y bordes hairline de 1px, sin recurrir a sombras pesadas ni gradientes llamativos. El color queda contenido a una escala acromática de grises, blanco y negro, reservando el acento naranja cálido únicamente para anillos de foco, indicadores puntuales de estado activo y alertas destructivas.

Se rechazan explícitamente los badges multicolor saturados, las sombras elevadas (`shadow-md`–`shadow-2xl`), los efectos decorativos de brillo o bordes animados (`MetalFx`, `BorderBeam`, `ThinkingOrb`) y cualquier token propietario fuera del esquema estándar de shadcn/ui.

**Key Characteristics:**
- Sistema 100% compatible con tokens estándar de shadcn/ui en modo claro y modo oscuro sobre Tailwind CSS v4.
- Escala monocromática estricta con acento naranja mínimo para foco e indicadores puntuales.
- Superficies flotantes translúcidas tipo cristal esmerilado macOS con desenfoque de fondo y borde de 1px.
- Tipografía editorial en Inter Variable de peso medio (500) con tracking negativo y precisión tabular monospace.
- Micro-interacciones rápidas de 150ms con curva exponencial suave y respeto absoluto a `prefers-reduced-motion`.

## Colors

La paleta vive en escala de grises neutros de alto contraste para ambos modos, dejando al naranja como única señal cromática funcional del sistema.

### Primary
- **Signal Ember** (`signal-ember`): reservado exclusivamente para el anillo de foco (`--ring`), indicadores puntuales de turno activo y la serie principal de métricas (`--chart-1`).
- **Burnt Rust** (`burnt-rust` en modo claro / `burnt-rust-dark` en modo oscuro): asignado a estados destructivos, alertas críticas de saldo o stock agotado y confirmaciones de riesgo (`--destructive`).

### Neutral
- **Alabaster Canvas & Obsidian Canvas** (`alabaster-canvas` / `obsidian-canvas`): lienzo principal de trabajo de máximo contraste para contenido y tablas.
- **Alabaster Card & Obsidian Card** (`alabaster-card` / `obsidian-card`): superficie elevada sutil para tarjetas de resumen, paneles de arqueo y contenedores agrupados, acompañada por sus variantes de barra lateral (`obsidian-sidebar`).
- **Alabaster Popover & Obsidian Popover** (`alabaster-popover` / `obsidian-popover`): superficies translúcidas con canal alfa diseñadas para trabajar junto al desenfoque de fondo en cabeceras fijas, diálogos, drawers, popovers y selectores.
- **Graphite Ink & Chalk Primary** (`graphite-ink` / `chalk-primary`): color de acción primaria para botones principales, elementos seleccionados y estados activos de alto contraste.
- **Obsidian Text, Carbon Title & Chalk Text** (`obsidian-text`, `carbon-title` / `chalk-text`, `frost-title`): tinta principal para encabezados, datos tabulares y cuerpo de texto.
- **Pewter Muted & Ash Muted** (`pewter-muted` / `ash-muted`): metadatos, descripciones secundarias y enlaces de navegación en reposo, con transición suave hacia la tinta principal al hacer hover.
- **Mist Surface & Frost Surface Dark** (`mist-surface` / `frost-surface-dark`): fondos secundarios, estados activos del menú lateral y controles atenuados.
- **Hairline Borders** (`hairline-light`, `input-hairline-light` / `hairline-dark`): líneas divisorias ultra tenues de 1px para delimitar tarjetas, inputs y barras sin peso visual.

### Named Rules
**The Monochrome Quiet Rule.** El acento naranja (`signal-ember`) y el tono destructivo (`burnt-rust`) ocupan menos del 5% de cualquier pantalla; todo estado neutro, informativo o exitoso se expresa mediante contraste tipográfico y capas grises.

**The Standard Token Rule.** Ningún componente puede usar colores fijos de Tailwind (`emerald-*`, `amber-*`, `sky-*`, `gray-*`) ni valores hexadecimales literales fuera de la hoja de estilos raíz; toda superficie y texto debe consumir variables semánticas estándar de shadcn/ui.

## Typography

**Display & Heading Font:** `"Inter Variable"`, `"Inter"`, con respaldo del sistema (`-apple-system`, `BlinkMacSystemFont`, `"Segoe UI"`, `sans-serif`).
**Body Font:** `"Inter Variable"`, `"Inter"`, con el mismo respaldo nativo.
**Mono Font:** Pila monospace nativa del sistema (`ui-monospace`, `SFMono-Regular`, `Menlo`, `Monaco`, `Consolas`, monospace).

**Character:** Editorial, sobrio y mecánico. La ausencia de fuentes decorativas o pesos agresivos (`font-bold` / `font-black`) mantiene una lectura serena, mientras que el tracking negativo sutil compacta títulos y cifras sin sacrificar aire visual.

### Hierarchy
- **Headline** (`500`, `20px` / `1.25rem`, `line-height: 1.25`, `letter-spacing: -0.026em`): títulos principales de vista (`Taller`, `Inventario`, `Corte de Caja`, `Historial`).
- **Title** (`500`, `16px` / `1rem`, `line-height: 1.35`, `letter-spacing: -0.026em`): títulos de tarjetas, diálogos, drawers y cabecera contextual.
- **Body** (`400`, `14px` / `0.875rem`, `line-height: 1.5`, `letter-spacing: -0.012em`): texto base, descripciones (limitadas a un ancho cómodo de lectura `672px` / `max-w-2xl`) y celdas de tabla.
- **Label** (`500`, `12px` / `0.75rem`, `line-height: 1.4`, `letter-spacing: -0.012em`): etiquetas de formulario, badges, metadatos y botones compactos.
- **Mono** (`500`, `13px` / `0.8125rem`, `line-height: 1.4`, `tabular-nums`): folios de servicio (`#TK-1001`), SKUs, códigos de barras, atajos de teclado y montos monetarios (`<NumberFlow />`).

### Named Rules
**The Medium-Weight Authority Rule.** Los encabezados (`h1`, `h2`, `h3`) y títulos de tarjetas o modales utilizan peso medio (`500`) con tracking cerrado (`-0.026em`); se prohíbe el uso de `font-bold`, `font-extrabold` o `font-black` en la interfaz de trabajo.

**The Tabular Precision Rule.** Toda cifra monetaria, contador de inventario, folio o diferencia de arqueo debe renderizarse con alineación tabular (`tabular-nums`) y tipografía monospace para evitar saltos horizontales al actualizarse.

## Layout

TicketFlow utiliza la arquitectura de barra lateral colapsable inset (`SidebarProvider` + `AppSidebar` + `SidebarInset`), adaptada a pantallas de escritorio y tabletas/móviles:

- **Barra lateral (`AppSidebar`):** `16.5rem` (`264px`) expandida y `3.25rem` (`52px`) colapsada en modo icono (`Ctrl+B` / `Cmd+B`), transformándose automáticamente en un drawer táctil debajo de `768px`.
- **Cabecera (`SiteHeader`):** altura fija de `3.5rem` (`56px`), adherida en la parte superior (`sticky top-0`), con disparador de barra lateral, título contextual de ruta, indicador de turno activo, selector de tema (`Oscuro` / `Claro` / `Sistema`) y bloqueo rápido de operador.
- **Lienzo principal:** contenedor con queries (`@container/main`), ancho máximo de `1680px` centrado y relleno progresivo (`16px` en móvil, `24px` en tableta, `32px` en escritorio).
- **Rejillas de dominio:**
  - Tarjetas KPI (`SectionCards`): rejilla adaptable de `1` → `2` (`@xl/main`) → `4` (`@5xl/main`) columnas con `16px` (`gap-4`) de separación.
  - Terminal POS (`PosTerminal`): división asimétrica de 12 columnas en escritorio (`7` columnas para catálogo y `5` columnas para carrito/cobro), con hoja inferior fija en pantallas menores a `1024px`.
  - Bloques de texto y descripciones de vista: acotados a `672px` (`max-w-2xl`) para lectura cómoda.
- **Ritmo espacial:** toda alineación entre elementos usa `flex` o `grid` con `gap-*` (`4px`, `8px`, `12px`, `16px`, `24px`), evitando utilidades heredadas de margen entre hermanos.

## Elevation & Depth

El sistema prescinde de sombras proyectadas en reposo y construye la profundidad mediante dos planos bien diferenciados: contraste tonal sobre bordes hairline de 1px para elementos fijos, y cristal esmerilado translúcido para capas flotantes estilo macOS.

### Named Rules
**The Zero-Shadow Glass Rule.** Cards, botones, inputs y tablas permanecen completamente planos (`shadow-none`) delimitados por `border border-border`. Las superficies flotantes y adheridas (cabecera sticky, diálogos, drawers, popovers, selectores y notificaciones) usan fondo translúcido (`bg-popover`) con desenfoque de fondo (`backdrop-blur-xl`, `24px`) y borde hairline de 1px, sin `shadow-md`, `shadow-lg` ni `shadow-2xl`.

## Shapes

La geometría combina esquinas limpias de herramienta técnica con radios contenidos que evitan tanto el aspecto rígido cuadrado como las cápsulas excesivamente redondeadas:

- **Radio base (`--radius`):** `0.75rem` (`12px`).
- **Controles interactivos (`rounded-lg`, `8px`):** botones, inputs, textareas, triggers de select, ítems de menú lateral y pestañas activas.
- **Contenedores y superficies flotantes (`rounded-xl`, `12px`):** tarjetas, alertas, diálogos, popovers y menús desplegables.
- **Etiquetas y badges (`rounded-md`, `6px`):** badges de estado, métodos de pago y chips técnicos (con excepción de `TicketStatusBadge` en cápsula compacta).
- **Círculos (`9999px`):** reservados estrictamente para avatares de operador y puntos indicadores de estado.
- **Iconografía:** iconos exclusivamente de `lucide-react` con trazo fino uniforme (`strokeWidth={1.75}`), tamaño contenido (`14px`–`16px`) y alineación explícita (`data-icon="inline-start"` / `"inline-end"`).

## Components

Los componentes responden con transiciones rápidas de `150ms` y curva exponencial suave (`cubic-bezier(0.16, 1, 0.3, 1)`), desactivando animaciones automáticamente cuando el sistema solicita movimiento reducido (`motion-safe:` / `motion-reduce:`).

### Buttons
- **Shape:** rectángulo ligeramente redondeado (`8px` / `rounded-lg`), sin sombra (`shadow-none`).
- **Primary:** fondo de alto contraste (`graphite-ink` en claro, `chalk-primary` en oscuro), texto invertido, altura estándar `36px` (`32px` compacto, `40px` grande).
- **Hover / Focus:** atenuación sutil al `90%` de opacidad en `150ms`; foco accesible mediante borde y anillo `signal-ember` (`2px`).
- **Outline / Secondary / Ghost / Destructive:** `outline` sobre fondo limpio con borde hairline; `secondary` en gris suave; `ghost` transparente con transición de texto apagado a principal; `destructive` tintado suavemente con `burnt-rust`.

### Badges & Chips
- **Style:** formato compacto (`20px` de alto, radio de `6px`), tipografía `12px` peso medio sin sombras.
- **State:** `secondary` y `outline` para conteos, métodos de pago y etapas activas; `primary` invertido para órdenes `LISTO`; `destructive` para alertas de stock agotado, caja cerrada o tickets cancelados.

### Cards / Containers
- **Corner Style:** `12px` (`rounded-xl`).
- **Background:** superficie tonal `card` (`alabaster-card` / `obsidian-card`).
- **Shadow Strategy:** plano sin sombra (`shadow-none`).
- **Border:** borde hairline continuo de 1px (`border-border`).
- **Internal Padding:** `24px` por defecto (`16px` en variante compacta `size="sm"`).

### Inputs / Fields
- **Style:** altura `36px`, radio `8px`, fondo `background`, borde de 1px con transparencia sutil (`--input`).
- **Focus:** transición de borde a `signal-ember` con anillo suave de `2px`.
- **Error / Disabled:** borde y anillo `burnt-rust` con `aria-invalid="true"`; opacidad al `50%` en estado deshabilitado.

### Floating Surfaces
- **Dialogs, Sheets, Popovers, Select & Toasts:** comparten material translúcido macOS (`bg-popover` + desenfoque `backdrop-blur-xl` + borde `1px`), con entrada y salida en `150ms` respetando `motion-safe:`. El backdrop de modales y drawers atenúa el fondo sin oscurecer agresivamente (`bg-foreground/20` en claro, `bg-background/70` en oscuro + `backdrop-blur-xs`).

### Navigation
- **AppSidebar:** enlaces de texto en tinta secundaria que transicionan a tinta principal en `150ms` al pasar el cursor; estado activo sobre fondo `sidebar-accent` con peso `500`. Marca en cabecera sin efectos metálicos, sobre contenedor cuadrado de `28px` con borde hairline.
- **SiteHeader:** barra adherida translúcida con título `16px` peso `500`, indicador de turno con punto `signal-ember` y monto animado vía `<NumberFlow />`.

### KPI Metric Cards (`SectionCards`)
- Cuatro tarjetas planas en rejilla adaptable (`Taller Activo`, `Listos para Entrega`, `Ventas del Turno`, `Efectivo en Caja`) sin gradientes ni sombras, con cifras `24px` peso `500` en `<NumberFlow />` y badges monocromáticos de estado.

### LockScreen
- Superficie modal centrada translúcida sobre fondo desenfocado, tarjetas de selección de operador monocromáticas, teclado numérico táctil de alto contraste y soporte de cambio rápido de turno sin pérdida de contexto.

## Do's and Don'ts

### Do:
- **Do** usar exclusivamente tokens semánticos estándar de shadcn/ui (`bg-background`, `bg-card`, `bg-popover`, `text-foreground`, `text-muted-foreground`, `border-border`) para garantizar paridad total entre modo claro y modo oscuro.
- **Do** aplicar `font-medium` (`500`) y `tracking-[-0.026em]` en encabezados (`h1`, `h2`, `h3`) y títulos de diálogo/tarjeta, manteniendo `letter-spacing: -0.012em` en el texto base.
- **Do** mantener todas las tarjetas, botones e inputs sin sombra (`shadow-none`) y aplicar `bg-popover backdrop-blur-xl border border-border` en superficies flotantes y cabeceras adheridas.
- **Do** importar iconos únicamente de `lucide-react` con trazo fino (`strokeWidth={1.75}`) y tamaño contenido (`size-3.5` o `size-4`).
- **Do** respetar `motion-safe:` y `motion-reduce:` en toda transición o animación, manteniéndolas en `150ms` con curva `ease-[cubic-bezier(0.16,1,0.3,1)]`.
- **Do** envolver cifras monetarias y contadores dinámicos en `<NumberFlow />` con `tabular-nums` y acotar bloques de descripción a `max-w-2xl`.

### Don't:
- **Don't** crear tokens CSS custom fuera del esquema estándar de shadcn/ui (como `--base-*`, `--brand-*` o `--font-heading`) ni clases utilitarias propietarias.
- **Don't** usar colores Tailwind fijos (`emerald-*`, `amber-*`, `sky-*`, `purple-*`, `gray-*`, `bg-white`, `bg-black`) ni valores hexadecimales hardcodeados en componentes JSX (salvo estilos aislados de impresión térmica en `#printable-receipt`).
- **Don't** añadir sombras pesadas (`shadow-sm`, `shadow-md`, `shadow-lg`, `shadow-2xl`) ni efectos decorativos externos (`MetalFx`, `BorderBeam`, `ThinkingOrb`).
- **Don't** usar `font-bold`, `font-extrabold` o `font-black` en la interfaz operativa, ni forzar la clase `dark` dentro de portales como `SelectContent`.
- **Don't** usar utilidades `space-y-*` o `space-x-*`; maquetar siempre con `flex` o `grid` y `gap-*`.
