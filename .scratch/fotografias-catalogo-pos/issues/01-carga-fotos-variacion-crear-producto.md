# 01: Carga y persistencia de fotografías por Variación al crear un Producto (con soporte iOS Safari)

**What to build:** Permitir subir o capturar fotografías de catálogo (hasta 5 por `Variación`, con selección de portada) al crear un `Producto` simple o con múltiples `Variaciones`, exigiendo al menos 1 fotografía para `Productos` físicos y dejándola opcional para `Servicios`, con almacenamiento local en el subdirectorio de productos dentro de uploads, compresión resiliente para iOS Safari (fallback a JPEG si Safari degrada WebP a PNG y captura nativa móvil compatible con LAN HTTP) y miniaturas de portada (o placeholder en registros legados) en la tabla de Inventario.

**Blocked by:** None (can start immediately).

**Status:** completed

- [x] Existe la tabla `VariacionImagen` en SQLite (vía Drizzle `db:push`) vinculada `1..N` a `Variación` con orden explícito (`0` = portada) y relación `variacionId` nullable para subidas previas al guardado.
- [x] Existen los contratos compartidos en `@ticketflow/shared` y re-exportados en el cliente (`PRODUCTO_IMAGEN_LIMITS` máx. 5 / 10 MB, MIME permitidos, `VariacionImagen` e `imagenIds`).
- [x] Los endpoints de subida y borrado de imágenes de catálogo guardan en `<UPLOADS_DIR>/productos/`, devuelven URL `/uploads/productos/...` y validan MIME y tamaño.
- [x] Al crear un `Producto` físico (`esServicio = 0`), cada `Variación` requiere entre 1 y 5 fotografías válidas no asignadas a otra `Variación`; en `Servicios` (`esServicio = 1`) permite 0 a 5 fotografías.
- [x] La compresión en cliente limita a 1600 px y hace fallback automático a `image/jpeg` cuando el navegador degrada `image/webp` a `image/png`, y la captura móvil usa `capture="environment"` sin depender de `getUserMedia` en HTTP LAN.
- [x] El modal de creación de `Producto` permite subir/capturar, marcar portada y eliminar fotos antes de guardar (limpiando temporales si se cancela), tanto en modo simple como en múltiples `Variaciones`.
- [x] La tabla de Inventario muestra la miniatura portada en la fila del `Producto` y junto a cada `Variación`, con placeholder limpio para registros legados sin foto.
- [x] Pruebas automatizadas pasan en la costura HTTP del servidor (incluyendo actualización de pruebas existentes de creación de productos físicos) y en la costura pura de compresión/fallback Safari.

## Comments

- Resuelto en `feat/fotografias-catalogo-pos` (merge `4c54303` y ajustes de revisión `859f521`).
