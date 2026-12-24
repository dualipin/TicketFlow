---
status: accepted
---

# Variation-owned catalog photos and grouped POS cards

En TicketFlow todo `Producto` posee al menos una `Variación` (un producto simple crea una `Variación` `"Estándar"` y uno con opciones agrupa múltiples `Variaciones`). Para evitar mantener dos galerías paralelas (`Producto` y `Variación`) y casos especiales al convertir un producto simple en uno múltiple, decidimos que todas las fotografías de catálogo pertenezcan exclusivamente a `Variación` con cardinalidad `1..N` (máximo 5 por `Variación`, con selección de portada), exigiendo al menos una fotografía en Productos físicos al crear o editar y dejándola opcional en Servicios.

En el Punto de Venta, decidimos agrupar el catálogo en una sola tarjeta por `Producto` en lugar de una tarjeta por `Variación`. Al pasar el cursor con mouse (`pointerType === "mouse"`, respetando `prefers-reduced-motion`), un carrusel automático (~1.2 s) recorre la portada de cada `Variación` en productos múltiples —o todas las fotos en productos simples— y regresa a la portada al retirar el cursor. Al hacer clic, un producto con una sola `Variación` se agrega directo al carrito y uno con dos o más abre un selector rápido de `Variación`, preservando la adición inmediata al escanear un código SKU exacto.

## Considered Options

- **Galerías separadas en `Producto` y `Variación` (o una columna única `fotoUrl` en `Variación`):** descartado porque duplica la gestión de archivos o impide múltiples ángulos en productos simples.
- **Mantener una tarjeta por `Variación` en el POS o agregar al carrito el slide activo del carrusel al hacer clic:** descartado porque multiplica tarjetas del mismo producto en mostrador o provoca errores de cobro si la imagen cambia justo antes del clic.

## Consequences

- Las imágenes se almacenan en `<UPLOADS_DIR>/productos/` (servidas en `/uploads/productos/*`): se conservan al archivar (`activo = 0`) para preservar el historial y reactivación, y se eliminan físicamente del disco al borrar definitivamente una `Variación`/`Producto` sin ventas o al quitar una foto al editar.
- Los productos legados ya existentes en SQLite sin fotografías continúan operando con un placeholder limpio hasta que sean editados.
- Dado que el personal móvil opera principalmente en iPhone (iOS Safari) sobre LAN HTTP sin HTTPS, la captura móvil debe usar `<input type="file" accept="image/*" capture="environment">` en lugar de depender de `getUserMedia`, la compresión en cliente debe validar el MIME real del `Blob` (haciendo fallback a `image/jpeg` si Safari degrada `image/webp` a PNG) y el carrusel debe ignorar eventos táctiles para evitar *sticky hover*.
- Las miniaturas se muestran en la tabla de Inventario y en el Carrito del POS, excluyendo el recibo térmico impreso.
