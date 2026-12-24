# 04: Carrusel automático en hover sobre tarjetas del POS (con protección táctil iOS y prefers-reduced-motion)

**What to build:** Agregar un carrusel automático (~1.2 s) al pasar el cursor con mouse sobre las tarjetas del catálogo del POS cuando el `Producto` tiene más de 1 fotografía o más de 1 `Variación`, mostrando indicadores finos de posición, pastilla discreta de la `Variación` visible en productos múltiples, retorno a la portada al retirar el cursor, respeto a `prefers-reduced-motion` y protección estricta contra *sticky hover* en iOS/dispositivos táctiles.

**Blocked by:** 03: Catálogo del POS agrupado por Producto, selector rápido de Variación y miniaturas en Carrito

**Status:** completed

- [x] En `Productos` con ≥ 2 `Variaciones`, el carrusel recorre la foto portada de cada `Variación` (mostrando una pastilla discreta con el nombre de la `Variación` visible); en `Productos` simples con > 1 foto, recorre todas las fotos de su galería.
- [x] El carrusel avanza automáticamente cada ~1.2 s únicamente mientras el cursor está encima (`pointerType === "mouse"` y soporte de hover fino), muestra indicadores finos de posición y vuelve a la foto portada (índice 0) al retirar el cursor.
- [x] En dispositivos táctiles (iPhone/iPad/tablets) no se activa rotación en hover ni queda *sticky hover*; en su lugar se muestra la portada con un indicador sutil de cantidad de fotos o variaciones.
- [x] Con `prefers-reduced-motion: reduce` activo, no se inicia rotación automática.
- [x] El diseño visual cumple estrictamente `DESIGN.md` (escala monocromática, tokens semánticos, sin sombras elevadas ni `font-bold`).
- [x] Pruebas unitarias en el motor puro del POS verifican construcción de slides (simple vs múltiple vs legado/servicio), compuerta de hover por `pointerType` y avance cíclico de índices.

## Comments

- Resuelto en `feat/fotografias-catalogo-pos` (merge `de2aa04` y ajustes de revisión `859f521`).
