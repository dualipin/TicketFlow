import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import {
  createVentaSchema,
  searchVentasQuerySchema,
  ventaIdParamSchema,
} from "@ticketflow/shared";
import type { AppEnv } from "../../lib/session.ts";
import { throwOnValidationError } from "../../lib/validate.ts";
import { posService } from "./pos.service.ts";

export const posRoutes = new Hono<AppEnv>();

// POST /api/pos/ventas - Registrar una venta de mostrador
posRoutes.post(
  "/ventas",
  zValidator("json", createVentaSchema, throwOnValidationError),
  async (c) => {
    const body = c.req.valid("json");
    const usuarioId = c.get("user").id;
    const result = await posService.createVenta(body, usuarioId);
    return c.json(result, 201);
  }
);

// GET /api/pos/ventas - Historial de ventas
posRoutes.get(
  "/ventas",
  zValidator("query", searchVentasQuerySchema, throwOnValidationError),
  async (c) => {
    const query = c.req.valid("query");
    const ventas = await posService.listVentas(query);
    return c.json(ventas);
  }
);

// GET /api/pos/ventas/:id - Detalle de ticket de venta para impresión
posRoutes.get(
  "/ventas/:id",
  zValidator("param", ventaIdParamSchema, throwOnValidationError),
  async (c) => {
    const { id } = c.req.valid("param");
    const venta = await posService.getVentaById(id);
    return c.json(venta);
  }
);
