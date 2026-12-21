# TicketFlow

Sistema integral de **Punto de Venta (POS)** y gestión de **Taller de Reparaciones** con arquitectura Edge local (Bun + Hono + SQLite + React 19).

## Estructura del Monorepo

```text
ticketflow/
├── apps/
│   ├── server/          # @ticketflow/server — API Hono + Bun (8 módulos verticales)
│   └── web/             # @ticketflow/web — Estación de trabajo React 19 + Vite + Base UI
├── packages/
│   ├── shared/          # @ticketflow/shared — Schemas Zod, constantes y tipos compartidos
│   └── db/              # @ticketflow/db — Esquema Drizzle ORM, bun:sqlite (WAL) y seed
├── data/                # Datos locales en desarrollo (ticketflow.db y uploads/, gitignored)
├── context/             # Especificación técnica (spec.md) y CHANGELOG.md
└── docs/                # ADRs (docs/adr/) y guías de agentes (docs/agents/)
```

## Requisitos y Arranque Rápido

- **Bun** `>= 1.4`

```bash
bun install
bun run dev
```

- **Backend API:** `http://localhost:3000`
- **Frontend Web:** `http://localhost:5173` (con proxy `/api` y `/uploads` hacia `localhost:3000`)

## Scripts Principales (Raíz)

| Comando | Descripción |
| :--- | :--- |
| `bun run dev` | Inicia servidor y frontend en paralelo en modo watch. |
| `bun run build` | Compila `@ticketflow/server` (`tsdown`) y `@ticketflow/web` (`tsc -b && vite build`). |
| `bun run test` | Ejecuta las suites de pruebas de `@ticketflow/server` y `@ticketflow/web`. |
| `bun run lint` | Ejecuta ESLint en `@ticketflow/web`. |
| `bun run db:check` | Valida el esquema y migraciones Drizzle en `@ticketflow/db`. |
| `bun run db:studio` | Abre Drizzle Studio sobre `data/ticketflow.db`. |

## Documentación

- [context/spec.md](context/spec.md) — Especificación técnica, arquitectura, invariantes y roadmap.
- [context/CHANGELOG.md](context/CHANGELOG.md) — Registro de cambios.
- [GLOSSARY.md](GLOSSARY.md) — Vocabulario canónico del dominio.
- [docs/adr/](docs/adr/) — Decisiones arquitectónicas registradas.
- [PRODUCT.md](PRODUCT.md) — Visión de producto, usuarios y principios operativos.
- [DESIGN.md](DESIGN.md) — Sistema de diseño global (OKLCH, tipografía, shadcn/Base UI).
- [AGENTS.md](AGENTS.md) — Estándares de ingeniería y guía para agentes.
