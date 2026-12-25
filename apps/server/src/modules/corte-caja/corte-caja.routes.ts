import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import {
  abrirCorteSchema,
  cerrarCorteSchema,
  corteIdParamSchema,
} from "@ticketflow/shared";
import type { AppEnv } from "../../lib/session.ts";
import { throwOnValidationError } from "../../lib/validate.ts";
import { corteCajaService } from "./corte-caja.service.ts";

export const corteCajaRoutes = new Hono<AppEnv>();

// GET /api/corte-caja/activo - Obtiene el corte de caja actualmente abierto (si existe)
corteCajaRoutes.get("/activo", async (c) => {
  const result = await corteCajaService.getActivo();
  return c.json(result);
});

// POST /api/corte-caja/abrir - Abrir nuevo turno / corte de caja
corteCajaRoutes.post(
  "/abrir",
  zValidator("json", abrirCorteSchema, throwOnValidationError),
  async (c) => {
    const body = c.req.valid("json");
    const usuarioId = c.get("user").id;
    const corte = await corteCajaService.abrir(body, usuarioId);
    return c.json(corte, 201);
  }
);

// POST /api/corte-caja/:id/cerrar - Realizar arqueo y cierre de caja con dinero físico real
corteCajaRoutes.post(
  "/:id/cerrar",
  zValidator("param", corteIdParamSchema, throwOnValidationError),
  zValidator("json", cerrarCorteSchema, throwOnValidationError),
  async (c) => {
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const result = await corteCajaService.cerrar(id, body);
    return c.json(result);
  }
);

// GET /api/corte-caja - Historial de cortes
corteCajaRoutes.get("/", async (c) => {
  const cortes = await corteCajaService.list();
  return c.json(cortes);
});
