# 02: Protección de módulos operativos con requireAuth y autoría derivada de sesión

**What to build:** Proteger todas las rutas operativas del servidor (Taller, Punto de Venta, Corte de Caja, Inventario, Clientes, subida de adjuntos y servicio de archivos subidos) con el middleware `requireAuth`, manteniendo públicos únicamente el chequeo de salud, el módulo de WhatsApp y el conjunto mínimo de autenticación; derivar la autoría (`usuarioId`) exclusivamente de la sesión autenticada en Punto de Venta, Corte de Caja y Taller (manteniendo `tecnicoId` seleccionable en `Ticket` y ocultando el hash `pin` en relaciones de `Usuario` devueltas por el API); eliminar `usuarioId` de los payloads de entrada y todos los fallbacks `?? 1`, `?? 2` y `?? 3` en el frontend; actualizar las pruebas existentes de Punto de Venta, Inventario y contratos compartidos para operar autenticadas.

**Blocked by:** 01: Autenticación por PIN de 4 dígitos con cookie HttpOnly firmada y LockScreen simplificado.

**Status:** completed

- [x] Todos los endpoints operativos y el servicio de archivos subidos responden `401` sin sesión válida, mientras el chequeo de salud y las consultas de WhatsApp siguen públicos.
- [x] Los contratos compartidos y endpoints de Punto de Venta, Corte de Caja y Taller ya no requieren ni aceptan `usuarioId` en el cuerpo de entrada y toman el autor exclusivamente de `requireAuth` (conservando `tecnicoId` opcional en la creación de `Ticket`).
- [x] Ninguna relación `usuario` o `tecnico` incluida en respuestas de Ventas, Cortes de Caja o Tickets expone el campo `pin`.
- [x] El frontend elimina por completo los envíos manuales de `usuarioId` y los fallbacks `?? 1`, `?? 2` y `?? 3` en POS, Corte de Caja y Taller.
- [x] Las pruebas de contratos compartidos y las suites HTTP de Punto de Venta e Inventario pasan autenticadas mediante cookies reales, y existen pruebas de bloqueo `401` y autoría derivada de sesión.

## Comments

- Implementado y fusionado en `feat/auth-usuarios-pin` (`74b7a91`, merge `96d1d3d`).
