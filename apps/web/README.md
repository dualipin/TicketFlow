# @ticketflow/web

Estación de trabajo web de TicketFlow construida con **React 19**, **Vite**, **Tailwind CSS v4**, **Base UI** (`shadcn/ui` estilo `base-maia`) y **TanStack Query**.

## Desarrollo local

Desde la raíz del monorepo:

```bash
bun run dev:web
```

Levanta Vite en `http://localhost:5173` con proxy automático de `/api` y `/uploads` hacia `http://localhost:3000` (`@ticketflow/server`).

## Contratos y Sistema de Diseño

- **Contratos de API:** re-exportados desde `@ticketflow/shared` en `src/api/types.ts`.
- **Sistema de diseño global:** definido en [../../DESIGN.md](../../DESIGN.md) (tokens OKLCH dual-theme, tipografía y reglas de composición).

## Scripts

```bash
bun run build:web    # tsc -b && vite build
bun run test         # pruebas unitarias y de lógica de dominio
bun run lint         # ESLint
```
