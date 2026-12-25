# 01: Autenticación por PIN de 4 dígitos con cookie HttpOnly firmada y LockScreen simplificado

**What to build:** Reemplazar el acceso dual y el estado en `localStorage` por autenticación uniforme sin contraseñas: `Usuario` con PIN numérico obligatorio de 4 dígitos (Argon2) para todos los roles y seed actualizado (`1234`, `2222`, `3333`), sesión en cookie `HttpOnly` firmada con HMAC-SHA256 (duración de 8 horas, `SameSite=Lax`, `Path=/`, `Secure` condicional para HTTPS/túnel y desactivado en LAN HTTP, secreto en `AUTH_SECRET` o generado una sola vez en el directorio de datos persistente), límite progresivo de intentos por `usuarioId` (5 fallos → 5 min; siguiente fallo tras expirar → 15 min; éxito reinicia, con reloj inyectable opcional), endpoints públicos mínimos (`/api/auth/operadores`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/me`), middlewares `requireAuth` (verificación de firma/expiración + consulta por PK en SQLite de `activo = 1` y `rol` vigente) y `requireAdmin`, migración del cliente web de `localStorage` a `/api/auth/me` con `credentials: "include"` y manejo global de `401`, y `LockScreen` exclusivo (sin montar el dashboard detrás) con envío automático al cuarto dígito y cierre/cambio de operador limpiando caché.

**Blocked by:** None (can start immediately).

**Status:** completed

- [x] `Usuario` en base de datos elimina la columna `password`, exige `pin` `NOT NULL` hasheado con Argon2 y el seed inicial crea los operadores con PIN de 4 dígitos (`1234`, `2222`, `3333`) sin contraseñas.
- [x] Contratos compartidos de `@ticketflow/shared` eliminan todo esquema y tipo de contraseña, validan PIN numérico exacto de 4 dígitos (`^\d{4}$`) y definen `OperadorPublico` y `MeResponse` re-exportados en el cliente web.
- [x] El servidor emite y verifica cookies de sesión `HttpOnly` firmadas con HMAC-SHA256 (`SameSite=Lax`, `Path=/`, `Max-Age=28800`, `Secure` solo bajo HTTPS / `X-Forwarded-Proto: https`) usando `AUTH_SECRET` o `.auth-secret` en el directorio de datos persistente.
- [x] El rate limit progresivo por `usuarioId` bloquea 5 minutos tras 5 fallos, 15 minutos ante cualquier fallo posterior tras expirar ese bloqueo, reinicia a cero al acertar y admite reloj inyectable para pruebas deterministas.
- [x] Los endpoints `GET /api/auth/operadores`, `POST /api/auth/login`, `POST /api/auth/logout` y `GET /api/auth/me` operan según especificación, sin exponer hashes ni secretos, y existen los middlewares `requireAuth` (con lookup por PK en SQLite) y `requireAdmin`.
- [x] El cliente HTTP web envía `credentials: "include"` e invoca un manejador global ante respuestas `401` (excluyendo `/auth/login`).
- [x] `AuthProvider` consulta `/api/auth/me` sin `localStorage`, `App` no monta el dashboard detrás de `LockScreen` hasta confirmar sesión, `LockScreen` usa solo selector visual + PIN de 4 dígitos con envío automático al cuarto dígito, y el botón de bloquear/cambiar operador cierra sesión y limpia la caché.
- [x] Pruebas automatizadas pasan en `@ticketflow/shared`, `apps/server` (costura HTTP completa con cookies, `Secure` condicional, expiración 8h y rate limit 5 min → 15 min) y `apps/web` (`apiFetch`).

## Comments

- Implementado y fusionado en `feat/auth-usuarios-pin` (`439f043`, merge `20f2d72` y ajustes de revisión `f1aebe3`).
