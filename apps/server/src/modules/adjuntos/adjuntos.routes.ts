import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { adjuntoIdParamSchema, ticketIdParamSchema } from "@ticketflow/shared";
import { BadRequestError } from "../../lib/errors.ts";
import { throwOnValidationError } from "../../lib/validate.ts";
import { createAdjuntosService, type AdjuntosServiceOptions } from "./adjuntos.service.ts";

export function createAdjuntosRoutes(options: AdjuntosServiceOptions = {}) {
  const routes = new Hono();
  const service = createAdjuntosService(options);

  // POST /api/upload/ticket-adjuntos - Subida de evidencia multimedia (Imagen, Audio o Video)
  routes.post("/ticket-adjuntos", async (c) => {
    const body = await c.req.parseBody().catch(() => null);
    const rawFile = body?.archivo ?? body?.file ?? body?.foto;

    if (!rawFile || !(rawFile instanceof File)) {
      throw new BadRequestError("No se proporcionó un archivo válido en el campo 'archivo'");
    }

    const rawTicketId = body?.ticketId ? Number(body.ticketId) : undefined;
    const ticketId =
      rawTicketId !== undefined && !Number.isNaN(rawTicketId) && rawTicketId > 0
        ? rawTicketId
        : undefined;

    const rawDuracion = body?.duracionSegundos ? Number(body.duracionSegundos) : undefined;
    const duracionSegundos =
      rawDuracion !== undefined && !Number.isNaN(rawDuracion) && rawDuracion >= 0
        ? rawDuracion
        : undefined;

    const adjunto = await service.upload({
      file: rawFile,
      ticketId,
      duracionSegundos,
    });

    return c.json(adjunto, 201);
  });

  // POST /api/upload/ticket-foto - Endpoint legacy retrocompatible
  routes.post("/ticket-foto", async (c) => {
    const body = await c.req.parseBody().catch(() => null);
    const rawFile = body?.foto ?? body?.archivo;

    if (!rawFile || !(rawFile instanceof File)) {
      throw new BadRequestError("No se proporcionó ningún archivo en el campo 'foto'");
    }

    const adjunto = await service.upload({ file: rawFile });
    return c.json(
      {
        mensaje: "Fotografía guardada localmente",
        url: adjunto.url,
        filename: adjunto.nombreOriginal,
        size: adjunto.tamanoBytes,
        adjunto,
      },
      201
    );
  });

  // GET /api/upload/ticket/:ticketId - Listar adjuntos de un ticket
  routes.get(
    "/ticket/:ticketId",
    zValidator("param", ticketIdParamSchema, throwOnValidationError),
    async (c) => {
      const { ticketId } = c.req.valid("param");
      const adjuntos = await service.listByTicket(ticketId);
      return c.json(adjuntos);
    }
  );

  // DELETE /api/upload/adjuntos/:id - Eliminar adjunto por ID (temporal o vinculado)
  routes.delete(
    "/adjuntos/:id",
    zValidator("param", adjuntoIdParamSchema, throwOnValidationError),
    async (c) => {
      const { id } = c.req.valid("param");
      const result = await service.remove(id);
      return c.json(result);
    }
  );

  return routes;
}

export const adjuntosRoutes = createAdjuntosRoutes();
