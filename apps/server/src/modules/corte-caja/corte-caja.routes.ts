import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import {
  abrirCorteSchema,
  cerrarCorteSchema,
  corteIdParamSchema,
} from "@ticketflow/shared";
import type { AppEnv } from "../../lib/session.ts";
import { throwOnValidationError } from "../../lib/validate.ts";
import { createCorteCajaService, type CorteCajaServiceOptions } from "./corte-caja.service.ts";

export function createCorteCajaRoutes(options: CorteCajaServiceOptions = {}) {
  const routes = new Hono<AppEnv>();
  const service = createCorteCajaService(options);

  // GET /api/corte-caja/activo - Obtiene el corte de caja actualmente abierto (si existe)
  routes.get("/activo", async (c) => {
    const result = await service.getActivo();
    return c.json(result);
  });

  // POST /api/corte-caja/abrir - Abrir nuevo turno / corte de caja
  routes.post(
    "/abrir",
    zValidator("json", abrirCorteSchema, throwOnValidationError),
    async (c) => {
      const body = c.req.valid("json");
      const usuarioId = c.get("user").id;
      const corte = await service.abrir(body, usuarioId);
      return c.json(corte, 201);
    }
  );

  // POST /api/corte-caja/:id/cerrar - Realizar arqueo y cierre de caja con dinero físico real
  routes.post(
    "/:id/cerrar",
    zValidator("param", corteIdParamSchema, throwOnValidationError),
    zValidator("json", cerrarCorteSchema, throwOnValidationError),
    async (c) => {
      const { id } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await service.cerrar(id, body);
      return c.json(result);
    }
  );

  // GET /api/corte-caja - Historial de cortes
  routes.get("/", async (c) => {
    const cortes = await service.list();
    return c.json(cortes);
  });

  return routes;
}

export const corteCajaRoutes = createCorteCajaRoutes();
