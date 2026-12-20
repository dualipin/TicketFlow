# backend

Backend API de TicketFlow construido con **Bun**, **Hono** y **Drizzle ORM** (`bun:sqlite`).

## Desarrollo local

```bash
bun run dev
```

Inicia el servidor en modo watch (`src/index.ts`), usando `DATABASE_URL` (por defecto `./ticketflow.db`). Los datos iniciales se insertan de forma idempotente desde `src/db/seed.ts` en el arranque si la base de datos está vacía.

## Build y producción

```bash
bun run build
bun run start
```

Compila `src/index.ts` con `tsdown` hacia `dist/server.mjs` y lo ejecuta con `bun`.

## Drizzle ORM

- Configuración: `drizzle.config.ts`
- Esquema SQLite: `src/db/schema.ts`
- Relaciones (v2): `src/db/relations.ts`
- Conexión y cliente: `src/db/index.ts`

Comandos útiles:

```bash
bun run db:generate  # Generar migraciones SQL desde src/db/schema.ts
bun run db:migrate   # Aplicar migraciones pendientes
bun run db:push      # Sincronizar esquema directo en desarrollo
bun run db:check     # Validar consistencia de migraciones
bun run db:studio    # Abrir Drizzle Studio
```

## Pruebas

```bash
bun test
```
