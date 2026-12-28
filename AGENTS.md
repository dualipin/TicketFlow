# Reglas y Estándares de Desarrollo — TicketFlow

Guía operativa para agentes de IA y desarrolladores en el monorepo TicketFlow.

---

## Mapa de Documentación (Context Pointers)

Consulta estos documentos según la rama de trabajo (no dupliques su contenido):

| Documento | Cuándo leerlo / actualizarlo |
| :--- | :--- |
| [context/spec.md](context/spec.md) | Arquitectura del monorepo, límites entre paquetes, invariantes de dominio y roadmap. Leer antes de diseñar o modificar flujos transversales. |
| [context/CHANGELOG.md](context/CHANGELOG.md) | Registro de cambios notables en especificación, contratos o arquitectura (formato Keep a Changelog). **Actualizar** ante cambios relevantes. |
| [GLOSSARY.md](GLOSSARY.md) | Vocabulario canónico del dominio (`Ticket`, `Venta`, `Corte de Caja`, `Variación`, etc.). Usar estos términos exactamente en código, issues y docs. |
| [docs/adr/](docs/adr/) | Decisiones arquitectónicas aceptadas (`0001`–`0006`). Respetar o señalar explícitamente si una tarea requiere reabrirlas. |
| [docs/hardware/impresion.md](docs/hardware/impresion.md) | Especificación de impresión térmica RAW (Ribetec RT-420ME vía ZPL II y EPSON TM-T20III Receipt vía ESC/POS), transportes, plantillas y checklist físico. |
| [PRODUCT.md](PRODUCT.md) | Propósito del producto, usuarios y principios operativos. |
| [DESIGN.md](DESIGN.md) | Sistema de diseño global (tokens OKLCH, tipografía, layout, shadcn/Base UI) para `apps/web` y futuras interfaces como `apps/portal`. |
| `docs/agents/` | Convenciones de issue tracker local ([issue-tracker.md](docs/agents/issue-tracker.md)), [triage-labels.md](docs/agents/triage-labels.md) y [domain.md](docs/agents/domain.md). |

---

## 1. Estructura del Monorepo

- `apps/server` (`@ticketflow/server`): API HTTP en Bun + Hono organizada por vertical slices.
- `apps/web` (`@ticketflow/web`): estación de trabajo web en React 19 + Vite + Tailwind CSS v4 + Base UI.
- `packages/shared` (`@ticketflow/shared`): fuente única de verdad para schemas Zod, constantes de dominio y tipos inferidos (consumido en TS directo).
- `packages/db` (`@ticketflow/db`): esquema Drizzle ORM (`bun:sqlite` WAL), relaciones v2, seed idempotente y resolución de rutas.
- `data/`: datos locales persistentes en desarrollo (`ticketflow.db`, `uploads/`), ignorado en git.

---

## 2. Frontend (`apps/web`): Shadcn UI & Composición

### 2.1 Selección de Componentes
1. Reutilizar primitivas instaladas en `apps/web/src/components/ui/` antes de crear elementos nuevos.
2. Instalar componentes faltantes mediante `bunx --bun shadcn@latest add <componente>` desde `apps/web`.
3. Si no existe en shadcn: ubicar primitivas genéricas en `apps/web/src/components/ui/<componente>.tsx` (Base UI + CVA + `cn()` de `@/lib/utils`), y componentes de dominio en `apps/web/src/components/<modulo>/<Componente>.tsx` componiendo exclusivamente primitivas de `ui/`.

### 2.2 Reglas Críticas de Estilo
- **Tokens semánticos:** usar variables semánticas (`bg-background`, `bg-card`, `text-foreground`, `text-muted-foreground`, `bg-primary`, `bg-destructive`, `border-border`) definidas en [DESIGN.md](DESIGN.md).
- **Espaciado y dimensiones:** usar `flex` / `grid` con `gap-*` en lugar de `space-y-*`/`space-x-*`, y `size-*` en lugar de `w-* h-*` para iconos o cajas cuadradas.
- **Estado y feedback:** `Alert`, `Empty`, `Spinner`/`Skeleton`, `Badge` semántico y `Separator` en lugar de `<hr />`.
- **Formularios:** componer con `FieldGroup` + `Field` (`FieldLabel`, `FieldDescription`, `FieldError`), `InputGroup` (`InputGroupInput`, `InputGroupAddon`), y estados `data-invalid` + `aria-invalid`.
- **Iconos:** importar exclusivamente de `lucide-react`; en botones usar `data-icon="inline-start"` o `data-icon="inline-end"` sin clases `size-*`.

---

## 3. Backend (`apps/server`): Vertical Slices & Manejo de Errores

### 3.1 Estructura por Módulo (`apps/server/src/modules/<modulo>/`)
```text
apps/server/src/modules/<modulo>/
├── <modulo>.service.ts  # Lógica de negocio pura y Drizzle ORM (sin Context HTTP)
├── <modulo>.routes.ts   # Endpoints Hono con zValidator(..., throwOnValidationError)
├── <modulo>.test.ts     # Pruebas unitarias / HTTP con registerErrorHandler(app)
└── index.ts             # Exportador público de rutas y servicio
```

- **Routes:** validar `param`, `query` o `json` con `zValidator(target, schema, throwOnValidationError)` ([validate.ts](apps/server/src/lib/validate.ts)) usando schemas de `@ticketflow/shared`, leer `c.req.valid(...)` y delegar al `service`.
- **Service:** usar tablas y `db` de `@ticketflow/db`; lanzar subclases de `AppError` ([errors.ts](apps/server/src/lib/errors.ts): `NotFoundError`, `ConflictError`, `BadRequestError`, `UnauthorizedError`, `ForbiddenError`, `TooManyRequestsError`).
- **Errores centralizados:** `registerErrorHandler` ([app.ts](apps/server/src/app.ts)) serializa todos los `AppError` como `{ error: string, details?: unknown }`.
- **Módulo de referencia:** [apps/server/src/modules/clientes/](apps/server/src/modules/clientes/).

---

## 4. Contratos Compartidos (`@ticketflow/shared`)

- Definir todo schema Zod y tipo de API en `packages/shared/src/` (respetando `erasableSyntaxOnly: true` y `verbatimModuleSyntax: true`).
- Re-exportar desde [apps/web/src/api/types.ts](apps/web/src/api/types.ts) sin duplicar interfaces manualmente.

---

## 5. Comandos de Verificación (Raíz)

- `bun run build`: compila `@ticketflow/server` (`tsdown`) y `@ticketflow/web` (`tsc -b && vite build`).
- `bun run test`: ejecuta las suites de `@ticketflow/server` y `@ticketflow/web`.
- `bun run --cwd packages/shared typecheck && bun run --cwd packages/shared test`: valida schemas y tipos compartidos.
- `bun run --cwd packages/db typecheck && bun run --cwd packages/db test`: valida rutas y conexión SQLite.
- `bun run db:check`: verifica consistencia de migraciones Drizzle.
- `bun run lint`: ejecuta ESLint sobre `@ticketflow/web`.
