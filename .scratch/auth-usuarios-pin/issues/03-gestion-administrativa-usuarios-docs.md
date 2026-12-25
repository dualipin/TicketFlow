# 03: Gestión administrativa de Usuarios (ADMIN) y actualización de documentación

**What to build:** Completar la gestión administrativa de `Usuario`s para `ADMIN` de extremo a extremo: proteger los endpoints administrativos de usuarios con `requireAuth` + `requireAdmin`, impedir desactivar o degradar al último `ADMIN` activo, verificar efecto inmediato en `requireAuth` al desactivar o cambiar el rol de un operador con sesión abierta, construir la vista de **Usuarios** en la aplicación web (visible en el sidebar solo para `ADMIN`, con redirección a Taller para otros roles) para listar activos e inactivos, crear operadores con PIN de 4 dígitos, editar nombre/rol, restablecer PIN y activar/desactivar sin borrado físico, añadir pruebas HTTP de administración y actualizar la especificación técnica y el registro de cambios del proyecto.

**Blocked by:** 01: Autenticación por PIN de 4 dígitos con cookie HttpOnly firmada y LockScreen simplificado.

**Status:** completed

- [x] Los endpoints administrativos de `Usuario`s exigen sesión `ADMIN` (`401` sin sesión, `403` para `TECNICO` o `MOSTRADOR`) y nunca exponen hashes `pin`.
- [x] El servidor permite listar activos/inactivos, crear usuarios con PIN de 4 dígitos (Argon2), editar nombre/rol, restablecer PIN y activar/desactivar sin borrado físico, rechazando desactivar o cambiar el rol al último `ADMIN` activo.
- [x] Desactivar un `Usuario` o cambiarle el rol mientras posee una cookie vigente surte efecto inmediato en su siguiente petición (`401` si inactivo, `403` si perdió rol `ADMIN`).
- [x] La aplicación web incluye la vista de **Usuarios** acorde a `DESIGN.md` y primitivas `ui/` existentes, visible en el sidebar solo para `ADMIN` y con guarda de ruta que redirige a Taller a otros roles.
- [x] Pruebas HTTP de administración y efecto inmediato pasan en verde, y `context/spec.md` junto con `context/CHANGELOG.md` reflejan el nuevo diseño.

## Comments

- Implementado y fusionado en `feat/auth-usuarios-pin` (`ccb93de`, merge `88df604` y ajustes de revisión `f1aebe3`).
