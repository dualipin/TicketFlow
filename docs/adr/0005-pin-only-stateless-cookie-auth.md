---
status: accepted
---

# PIN-only authentication with stateless HMAC cookie and SQLite PK lookup

TicketFlow opera principalmente en mostradores y talleres locales con cambios rápidos de `Usuario`, pero también requiere acceso seguro en red local (HTTP) y remoto vía Cloudflare Tunnel (HTTPS). Para eliminar fricción operativa y evitar sobreingeniería, decidimos eliminar por completo las contraseñas (incluso para `ADMIN`), estandarizar la credencial de todos los `Usuario`s a un PIN numérico obligatorio de 4 dígitos hasheado con Argon2 y autenticar sesiones mediante una cookie `HttpOnly` firmada con HMAC-SHA256 (duración de 8 horas, `SameSite=Lax`, `Path=/`, y `Secure` activado únicamente cuando la petición llega por HTTPS / `X-Forwarded-Proto: https`).

Para obtener revocación inmediata al desactivar un `Usuario` o cambiar su rol sin introducir una tabla de sesiones ni Redis, el middleware `requireAuth` verifica la firma y expiración de la cookie y consulta la fila del `Usuario` por llave primaria en SQLite local en cada petición protegida. La defensa contra fuerza bruta sobre el espacio de 10,000 combinaciones del PIN de 4 dígitos recae en un límite progresivo por `usuarioId` (5 intentos fallidos → bloqueo de 5 minutos; cualquier fallo posterior tras expirar ese bloqueo → bloqueo de 15 minutos; login exitoso reinicia el contador).

## Considered Options

- **Mantener contraseña tradicional para `ADMIN` y PIN de 6 vs 4 dígitos según rol:** descartado porque duplica endpoints, UI y flujos de soporte sin aportar valor práctico en un taller pequeño y genera fricción en el uso diario.
- **Tabla de sesiones en SQLite / JWT con refresh tokens / Redis / OAuth:** descartado por sobreingeniería para el punto de partida; la consulta por PK en `bun:sqlite` local cubre desactivación inmediata y cambio de rol con latencia de microsegundos. Si más adelante se requiere revocación individual de sesiones activas sin desactivar al `Usuario`, podrá añadirse una tabla de sesiones de forma incremental.
- **Identificación por código o nombre de usuario escrito (o solo PIN único sin selector):** descartado frente al selector visual de `Usuario`s activos + PIN porque el selector evita memorizar códigos, impide colisiones de PIN y es comprensible a la primera en mostrador.
- **Autenticación solo en cliente (`localStorage`) confiando en `usuarioId` del payload:** descartado porque permite suplantar roles o autorías en LAN o acceso remoto y obliga a mantener fallbacks frágiles en el frontend.

## Consequences

- La clave de firma HMAC se lee de `AUTH_SECRET` y, si no existe, se genera y persiste automáticamente una clave aleatoria de 32 bytes dentro del directorio de datos persistente (`<dataDir>/.auth-secret`, siguiendo ADR-0001) para sobrevivir reinicios sin configuración manual.
- Las rutas operativas (`/api/taller/*`, `/api/pos/*`, `/api/corte-caja/*`, `/api/inventario/*`, `/api/clientes/*`, `/api/upload/*`, `/uploads/*`) exigen `requireAuth` y derivan la autoría (`usuarioId`) exclusivamente de la sesión; solo `/health`, `/api/whatsapp/*` y el conjunto mínimo de autenticación (`/api/auth/operadores`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/me`) permanecen públicos.
- La autorización por rol se limita a una única regla simple: solo `ADMIN` accede a `/api/auth/usuarios*` y a la vista de gestión de `Usuario`s (`requireAdmin`), impidiendo desactivar o degradar al último `ADMIN` activo; los módulos operativos siguen abiertos a todos los roles autenticados para no añadir fricción.
- En el cliente web desaparece `localStorage` para sesión y el dashboard nunca se monta detrás de `LockScreen` hasta confirmar sesión vía `/api/auth/me`.
