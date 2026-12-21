---
status: accepted
---

# Edge-local SQLite and persistent data directory

El sistema opera en mostradores de taller con conectividad a internet inestable, por lo que elegimos SQLite local en modo WAL (`bun:sqlite` con Drizzle ORM) como única fuente de verdad transaccional en lugar de una base de datos remota en la nube.

Para garantizar que futuras actualizaciones de la aplicación en producción nunca borren ventas, fotografías ni sesiones de WhatsApp, separamos estrictamente los binarios ejecutables del directorio de datos persistentes: `data/` en desarrollo (resuelto vía `DATABASE_URL` y `UPLOADS_DIR`) y `TICKETFLOW_DATA_DIR` (`AppData\Roaming\TicketFlow\`) en producción.

## Consequences

- Antes de cualquier migración o actualización en producción, el servidor debe apagarse limpiamente para cerrar el WAL sin corrupción y copiar `ticketflow.db` a `backups/pre-vX.Y.Z.db` antes de aplicar cambios de esquema.
- Los respaldos nocturnos hacia Google Drive sincronizan el directorio persistente completo (`ticketflow.db`, adjuntos y configuración).
