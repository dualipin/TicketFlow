# 02: Edición de fotografías de Variación, selección de portada y ciclo de vida en disco al archivar/eliminar

**What to build:** Permitir agregar, quitar y reordenar/marcar como portada las fotografías de cada `Variación` al editar un `Producto` (incluyendo productos legados sin foto, cambios entre `Producto` físico y `Servicio`, y transiciones entre modo simple y múltiples `Variaciones`), asegurando además que archivar un `Producto` con `Ventas` conserve sus fotografías en disco y BD mientras que eliminar definitivamente un `Producto`/`Variación` sin ventas o quitar fotos en edición elimine los archivos físicos del disco.

**Blocked by:** 01: Carga y persistencia de fotografías por Variación al crear un Producto (con soporte iOS Safari)

**Status:** completed

- [x] Al editar un `Producto` físico se exige ≥ 1 y ≤ 5 fotografías por `Variación` (incluidos `Productos` legados que previamente no tenían foto al ser editados), mientras que al convertir o editar como `Servicio` se permiten 0..5.
- [x] Al editar, se puede cambiar la portada de cualquier `Variación`, añadir nuevas fotos y quitar fotos existentes (limpiando temporales si se cancela sin guardar).
- [x] Al quitar fotos de una `Variación` o remover una `Variación` sin ventas durante la edición, los registros de `VariacionImagen` y sus archivos físicos en `<UPLOADS_DIR>/productos/` se eliminan del disco.
- [x] Al archivar un `Producto` con historial en `Ventas` (`activo = 0`), sus registros de `VariacionImagen` y archivos en disco se conservan intactos y vuelven a mostrarse al reactivar el `Producto`.
- [x] Al eliminar definitivamente un `Producto` sin ventas, todas las fotografías de sus `Variaciones` se eliminan de la BD y del disco.
- [x] Pruebas HTTP automatizadas con `UPLOADS_DIR` temporal verifican edición de portada, remoción, conservación al archivar y borrado físico en disco al eliminar definitivamente.

## Comments

- Resuelto en `feat/fotografias-catalogo-pos` (merge `a1dba68` y ajustes de revisión `859f521`).
