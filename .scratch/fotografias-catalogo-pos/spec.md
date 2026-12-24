# Spec: Fotografías de Catálogo por Variación y Tarjetas Agrupadas con Carrusel en POS

Status: ready-for-agent

## Problem Statement

Los operadores de inventario y cajeros de TicketFlow carecen de apoyo visual en el catálogo comercial:
1. Los `Productos` y sus `Variaciones` no cuentan con fotografías asociadas, obligando a identificar colores, modelos o calidades únicamente por texto y SKU.
2. En el Punto de Venta, cada `Variación` se renderiza como una tarjeta independiente en la cuadrícula, multiplicando el ruido visual cuando un mismo `Producto` tiene múltiples opciones (por ejemplo, fundas en distintos colores o pantallas en distintas calidades).
3. El personal móvil en mostrador opera principalmente desde iPhone (iOS Safari) sobre red local HTTP sin HTTPS, donde la captura directa vía `getUserMedia` no está disponible y la compresión en navegador puede fallar silenciosamente si Safari degrada WebP a PNG sin comprimir.
4. En dispositivos táctiles, los efectos basados únicamente en `:hover` provocan estados pegajosos (*sticky hover*) tras tocar una tarjeta.

## Solution

Incorporar fotografías de catálogo propiedad exclusiva de `Variación` (obligatorias en `Productos` físicos y opcionales en `Servicios`) junto con una vista agrupada por `Producto` y carrusel automático en hover en el Punto de Venta:

1. **Fotografías propiedad de `Variación` (1..N, máx. 5 por `Variación`):**
   - Cada `Variación` admite hasta 5 fotografías ordenadas, donde la primera (`orden = 0`) funciona como portada.
   - Al crear o editar un `Producto` físico (`esServicio = 0`), cada `Variación` debe tener al menos 1 fotografía. En `Servicios` (`esServicio = 1`), las fotografías son opcionales.
   - Los registros legados ya existentes sin fotografías continúan operando con un placeholder limpio hasta que sean editados.
2. **Almacenamiento local y ciclo de vida en disco:**
   - Las imágenes se almacenan en el subdirectorio de productos dentro del directorio configurado de uploads y se sirven bajo la ruta pública de uploads de productos.
   - Al archivar un `Producto` con historial de `Ventas` (`activo = 0`), sus fotografías se conservan en base de datos y disco para preservar el historial y permitir su reactivación.
   - Al eliminar definitivamente un `Producto` o `Variación` sin ventas, o al quitar fotografías durante una edición, los archivos físicos correspondientes se eliminan del disco.
3. **Captura y compresión compatible con iPhone / iOS Safari:**
   - Subida múltiple desde galería/archivos y captura nativa con cámara (`capture="environment"`) compatible con iOS Safari sobre LAN HTTP; la vista previa en vivo vía `getUserMedia` queda restringida a contextos seguros en escritorio no táctil.
   - La compresión en cliente acota la dimensión máxima a 1600 px, verifica el tipo MIME real del `Blob` generado y realiza fallback automático a `image/jpeg` si el navegador no soporta `image/webp` y degrada la salida a PNG.
4. **Catálogo del POS agrupado por `Producto` con selector rápido y carrusel en hover:**
   - El catálogo del Punto de Venta muestra una única tarjeta por `Producto` activo con su foto portada (o placeholder), rango de precios y stock agregado (marcando `Agotado` únicamente cuando todas sus `Variaciones` físicas tienen stock 0).
   - Un clic en un `Producto` simple (1 `Variación`) o `Servicio` agrega directo al carrito; un clic en un `Producto` con 2 o más `Variaciones` abre un selector rápido con foto, galería adicional si existe, nombre, SKU, precio y stock (deshabilitando las agotadas). El escaneo por SKU exacto + `Enter` sigue agregando la `Variación` directo al carrito sin abrir selector.
   - Al pasar el cursor con mouse real (`pointerType === "mouse"` en dispositivos con soporte de hover, respetando `prefers-reduced-motion`) sobre tarjetas con más de 1 imagen, un carrusel automático (~1.2 s) recorre la portada de cada `Variación` (mostrando una pastilla discreta con el nombre de la `Variación` cuando hay ≥ 2) o todas las fotos cuando es un `Producto` simple, regresando a la portada al retirar el cursor. En dispositivos táctiles se muestra la portada con un contador sutil de fotos/variaciones.
5. **Miniaturas en otras vistas:**
   - Se muestran miniaturas de portada en la tabla de Inventario (producto y cada `Variación`) y en cada partida del Carrito del POS, excluyendo el recibo térmico impreso.

## User Stories

1. Como administrador o encargado de inventario, quiero subir al menos una fotografía (hasta 5) por cada `Variación` al crear un `Producto` físico, para que el catálogo tenga respaldo visual completo desde el alta.
2. Como encargado de inventario, quiero poder elegir cuál fotografía es la portada de cada `Variación`, para controlar la imagen principal que ve el cajero.
3. Como encargado de inventario, quiero que los `Servicios` permitan guardar sin fotografía obligatoria (mostrando un icono/placeholder limpio), para no frenar el alta rápida de mano de obra.
4. Como operador en iPhone (iOS Safari) conectado por LAN HTTP, quiero capturar fotos directamente con la cámara nativa del teléfono y subirlas comprimidas sin errores de WebP ni bloqueos de `getUserMedia`, para fotografiar refacciones y accesorios desde mostrador.
5. Como encargado de inventario, quiero ver miniaturas de portada en la tabla de Inventario (tanto en la fila del `Producto` como en cada `Variación`), para identificar artículos rápidamente.
6. Como encargado de inventario, quiero agregar, quitar y cambiar la portada de fotografías al editar cualquier `Producto` (incluidos registros legados sin fotos, cambios entre `Producto` físico y `Servicio`, y transiciones entre simple y múltiples `Variaciones`), para mantener el catálogo actualizado.
7. Como encargado de inventario, quiero que al cancelar la creación o edición sin guardar se limpien los archivos temporales recién subidos, para no acumular basura en disco.
8. Como administrador, quiero que al archivar un `Producto` con historial de `Ventas` sus fotografías se conserven intactas, para poder reactivarlo sin perder sus imágenes.
9. Como administrador, quiero que al eliminar definitivamente un `Producto` o `Variación` sin ventas, o al quitar una foto al editar, el archivo físico se borre del disco, para no desperdiciar almacenamiento local.
10. Como cajero en el Punto de Venta, quiero ver una sola tarjeta por `Producto` agrupando sus `Variaciones`, para explorar el catálogo sin tarjetas duplicadas.
11. Como cajero, quiero agregar un `Producto` simple o `Servicio` con un solo clic y ver el selector rápido con foto, SKU, precio y stock cuando el `Producto` tiene 2 o más `Variaciones`, para cobrar sin equivocarme de color o calidad.
12. Como cajero usando lector de código de barras, quiero que escanear un SKU exacto y presionar `Enter` agregue la `Variación` directo al carrito sin abrir el selector rápido, para mantener la velocidad de mostrador.
13. Como cajero usando mouse en escritorio, quiero que al pasar el cursor sobre una tarjeta del POS con múltiples fotos o `Variaciones` las imágenes roten automáticamente cada ~1.2 s con indicadores finos y regresen a la portada al salir, para previsualizar variantes sin hacer clic.
14. Como cajero usando iPad o pantalla táctil, quiero que tocar una tarjeta no deje el carrusel atrapado en estado hover y ver un indicador discreto de cuántas fotos o `Variaciones` tiene el `Producto`, para tener una experiencia táctil predecible.
15. Como usuario con preferencia de movimiento reducido (`prefers-reduced-motion`), quiero que el carrusel no rote automáticamente, para evitar fatiga o incomodidad visual.
16. Como cajero, quiero ver una miniatura compacta de cada artículo agregado en el Carrito del POS sin que aparezca en el recibo térmico impreso, para validar visualmente el cobro sin afectar la impresión.

## Implementation Decisions

- **Persistencia y esquema:** Tabla `VariacionImagen` vinculada a `Variación` (`variacionId` nullable mientras la imagen está temporalmente subida antes de guardar el `Producto`), con `url`, `nombreOriginal`, `mimeType`, `tamanoBytes`, `orden` (`0` = portada) y `createdAt`, más relación `1..N` en Drizzle.
- **Contratos compartidos:** Constantes `PRODUCTO_IMAGEN_LIMITS` (máximo 5 por `Variación`, 10 MB por imagen antes de comprimir) y `ALLOWED_PRODUCTO_IMAGE_MIME_TYPES` (`image/jpeg`, `image/jpg`, `image/png`, `image/webp`, `image/heic`, `image/heif`), schema de parámetro `imagenIdParamSchema`, tipo `VariacionImagen`, propiedad opcional `imagenes` en `Variación`, arreglo opcional `imagenIds` en payloads de creación/edición y `imagenUrl` en `CartItem`.
- **API de Inventario:**
  - `POST /api/inventario/imagenes` para subir una imagen multipart al subdirectorio de productos dentro de uploads (resolviendo dinámicamente la ruta de uploads desde entorno para aislar pruebas).
  - `DELETE /api/inventario/imagenes/:id` para eliminar imágenes temporales no vinculadas (rechazando borrar directamente la última foto de una `Variación` física activa).
  - `createProducto` y `updateProducto` validan ≥ 1 y ≤ 5 imágenes por `Variación` cuando `esServicio === 0` (0..5 cuando `esServicio === 1`), rechazan vincular imágenes ya asignadas a otra `Variación`, persisten el `orden` según el índice recibido y eliminan del disco los archivos físicos de imágenes removidas o de `Productos`/`Variaciones` eliminados definitivamente.
  - `listProductos`, `getProductoById` y `listVariaciones` incluyen `imagenes` ordenadas por `orden ASC, id ASC`.
- **Compresión y captura en cliente:** Helpers puros para cálculo de dimensiones (máx. 1600 px) y decisión de fallback MIME (`image/webp` solo si el `Blob` resultante conserva `image/webp`; de lo contrario `image/jpeg`), integrados en el flujo de compresión de imágenes y un gestor reutilizable de imágenes por `Variación` con soporte de archivos, drag-and-drop y captura nativa móvil.
- **Motor y UI del Punto de Venta:** Funciones puras en el motor del POS para filtrar y agrupar `Productos` activos, resumir rango de precios y stock agregado, buscar SKU exacto, construir slides del carrusel (portada de cada `Variación` si ≥ 2 variaciones, o galería completa si es simple), validar activación del hover (`pointerType === "mouse"` y soporte de hover fino) y adjuntar `imagenUrl` al `CartItem`. La interfaz sigue estrictamente `DESIGN.md` (escala monocromática, sin sombras elevadas, sin `font-bold`, usando `flex`/`grid` con `gap-*`).

## Testing Decisions

- **¿Qué constituye una buena prueba?** Probar únicamente el comportamiento observable externo y las reglas de negocio deterministas en las costuras de más alto nivel, sin acoplarse a detalles internos de componentes React ni requerir navegador real.
- **Costuras y módulos a probar:**
  1. **Costura HTTP del servidor (existente):** pruebas `bun:test` contra las rutas Hono de inventario con `registerErrorHandler`, SQLite real y `UPLOADS_DIR` temporal para verificar subida de imágenes, obligatoriedad ≥ 1 / máx. 5 en físicos, opcionalidad en servicios, orden de portada, edición con reemplazo/remoción, conservación de archivos al archivar y borrado físico en disco al eliminar definitivamente (actualizando los casos existentes de creación física en inventario para incluir una imagen subida).
  2. **Costura del motor puro del POS (existente):** pruebas unitarias en el motor puro del POS cubriendo agrupación por `Producto`, stock agregado y estado agotado, búsqueda por SKU exacto, construcción de slides de carrusel (simple vs múltiples `Variaciones` vs legado/servicio), compuerta de hover (`pointerType === "mouse"` vs táctil) y preservación de `imagenUrl` en `CartItem`.
  3. **Costura pura de compresión/fallback iOS Safari (nueva, mínima):** pruebas unitarias sobre los helpers puros de dimensionamiento (≤ 1600 px) y decisión de fallback `image/webp` → `image/jpeg` cuando Safari degrada a `image/png`.

## Out of Scope

- Almacenamiento en la nube o CDN externo (todas las imágenes viven en el almacenamiento local Edge).
- Editor de recorte, rotación manual o filtros de imagen en el navegador.
- Impresión de fotografías en el recibo térmico.
- Migración forzada o bloqueo de venta para `Productos` legados ya existentes sin fotografía.

## Further Notes

- Decisiones arquitectónicas y vocabulario canónico documentados en ADR-0004 (`Variation-owned catalog photos and grouped POS cards`), `GLOSSARY.md` y `DESIGN.md`.
- Se mantienen intactos los recibos térmicos imprimibles y la compatibilidad con escáneres USB de código de barras.
