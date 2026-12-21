---
status: accepted
---

# Monorepo structure for single-installer packaging

Organizamos el código en un monorepo de Bun workspaces (`apps/` para aplicaciones desplegables y `packages/` para paquetes internos en TypeScript fuente sin paso de compilación intermedio) en lugar de repositorios separados o una aplicación monolítica sin fronteras.

Esta estructura permite compartir contratos Zod (`@ticketflow/shared`) y acceso a base de datos (`@ticketflow/db`) en tiempo de desarrollo, y prepara el empaquetado de un único instalador de Windows (`TicketFlow-Server-Setup.exe`) mediante un cascarón ligero Tauri v2 (`apps/desktop`) que gestiona dos sidecars: `ticketflow-server.exe` (Bun + Hono + `apps/web/dist` + SQLite + futuro `packages/whatsapp` con `@whiskeysockets/baileys` + mDNS) y `cloudflared.exe`.

## Consequences

- Las PCs secundarias del mostrador y los iPhones de los técnicos operan vía navegador/PWA (`http://ticketflow.local:3000` en LAN o dominio HTTPS de Cloudflare Tunnel) sin requerir instaladores adicionales; actualizar el servidor actualiza automáticamente a todos los clientes al recargar.
- Un instalador secundario (`TicketFlow-Client-Setup.exe` desde `apps/desktop`) solo se añadirá si una caja secundaria requiere hardware local silencioso como impresión térmica USB directa.
