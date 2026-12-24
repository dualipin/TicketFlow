# 03: Catálogo del POS agrupado por Producto, selector rápido de Variación y miniaturas en Carrito

**What to build:** Agrupar el catálogo de la terminal de Punto de Venta en una sola tarjeta por `Producto` con su foto portada (o placeholder), rango de precios y stock agregado, abriendo un selector rápido de `Variación` al hacer clic cuando el `Producto` tiene 2 o más `Variaciones` (y agregando en 1 clic si es simple o `Servicio`), preservando la adición inmediata por escaneo de SKU exacto + `Enter` y mostrando una miniatura compacta en cada partida del Carrito del POS (sin alterar el recibo térmico impreso).

**Blocked by:** 01: Carga y persistencia de fotografías por Variación al crear un Producto (con soporte iOS Safari)

**Status:** completed

- [x] El catálogo del POS renderiza una sola tarjeta por `Producto` activo mostrando foto portada (o placeholder limpio), categoría/SKU o conteo de variantes, rango de precios y stock total (`Agotado` únicamente cuando todas sus `Variaciones` físicas tienen stock 0).
- [x] Hacer clic en un `Producto` con 1 `Variación` o en un `Servicio` agrega directamente al carrito en un paso; hacer clic en un `Producto` con ≥ 2 `Variaciones` abre un selector rápido con foto portada (y galería si tiene más de 1), nombre, SKU, precio y stock de cada `Variación`, deshabilitando las agotadas.
- [x] Escanear o escribir un código SKU exacto y presionar `Enter` en el buscador agrega directamente la `Variación` correspondiente al carrito sin abrir el selector rápido.
- [x] Cada ítem agregado al carrito muestra su miniatura compacta (o placeholder si no tiene foto) en el Carrito del POS, dejando el recibo térmico imprimible libre de imágenes.
- [x] Los filtros de tipo (`Todos`, `Productos Físicos`, `Servicios de Taller`), categoría y búsqueda por nombre/descripción/SKU/variación funcionan correctamente sobre el catálogo agrupado.
- [x] Pruebas unitarias en el motor puro del POS cubren agrupación, stock agregado, búsqueda por SKU exacto y preservación de `imagenUrl` en `CartItem`.

## Comments

- Resuelto en `feat/fotografias-catalogo-pos` (merge `54ed46a` y ajustes de revisión `859f521`).
