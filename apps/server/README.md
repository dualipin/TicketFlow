# @ticketflow/server

Backend API de TicketFlow construido con **Bun** y **Hono**, organizado en 8 módulos verticales (`auth`, `clientes`, `inventario`, `taller`, `pos`, `corte-caja`, `adjuntos`, `whatsapp`).

Consume `@ticketflow/shared` para validación Zod y `@ticketflow/db` para persistencia en SQLite (`bun:sqlite` + Drizzle ORM).

## Desarrollo local

Desde la raíz del monorepo (o dentro de `apps/server`):

```bash
bun run dev:server
```

Inicia el servidor en modo watch (`src/index.ts`) en `http://localhost:3000`. Utiliza `DATABASE_URL` y `UPLOADS_DIR` configurables en `.env` (por defecto `<root>/data/ticketflow.db` y `<root>/data/uploads`). Los datos iniciales se insertan de forma idempotente en el arranque si la base de datos está vacía.

## Build, producción y pruebas

```bash
bun run build        # o bun run --cwd apps/server build
bun run start        # ejecuta dist/server.mjs con bun
bun run test         # o bun run --cwd apps/server test
```

## Base de datos (Drizzle ORM)

El esquema, relaciones y configuración de `drizzle-kit` viven en `@ticketflow/db` (`packages/db`). Ejecuta los comandos desde la raíz:

```bash
bun run db:generate
bun run db:migrate
bun run db:push
bun run db:check
bun run db:studio
```
