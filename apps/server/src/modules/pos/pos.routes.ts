import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import {
  createVentaSchema,
  searchVentasQuerySchema,
  ventaIdParamSchema,
} from "@ticketflow/shared";
import type { AppEnv } from "../../lib/session.ts";
import { throwOnValidationError } from "../../lib/validate.ts";
import { createPosService, type PosServiceOptions } from "./pos.service.ts";

export function createPosRoutes(options: PosServiceOptions = {}) {
  const routes = new Hono<AppEnv>();
  const service = createPosService(options);

  // POST /api/pos/ventas - Registrar una venta de mostrador
  routes.post(
    "/ventas",
    zValidator("json", createVentaSchema, throwOnValidationError),
    async (c) => {
      const body = c.req.valid("json");
      const usuarioId = c.get("user").id;
      const result = await service.createVenta(body, usuarioId);
      return c.json(result, 201);
    }
  );

  // GET /api/pos/ventas - Historial de ventas
  routes.get(
    "/ventas",
    zValidator("query", searchVentasQuerySchema, throwOnValidationError),
    async (c) => {
      const query = c.req.valid("query");
      const ventas = await service.listVentas(query);
      return c.json(ventas);
    }
  );

  // GET /api/pos/ventas/:id - Detalle de ticket de venta para impresión
  routes.get(
    "/ventas/:id",
    zValidator("param", ventaIdParamSchema, throwOnValidationError),
    async (c) => {
      const { id } = c.req.valid("param");
      const venta = await service.getVentaById(id);
      return c.json(venta);
    }
  );

  return routes;
}

export const posRoutes = createPosRoutes();
