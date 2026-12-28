import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import {
  abrirCajonSchema,
  createImpresoraSchema,
  discoverImpresorasRedQuerySchema,
  impresoraIdParamSchema,
  printComprobanteVentaSchema,
  printEtiquetaPersonalizadaSchema,
  printEtiquetaTicketSchema,
  printEtiquetaVariacionSchema,
  ticketIdPrintParamSchema,
  updateConfiguracionNegocioSchema,
  updateImpresoraSchema,
  variacionIdPrintParamSchema,
  ventaIdPrintParamSchema,
} from "@ticketflow/shared";
import type { AppEnv } from "../../lib/session.ts";
import { throwOnValidationError } from "../../lib/validate.ts";
import { requireAdmin } from "../auth/auth.middleware.ts";
import {
  createImpresionService,
  type ImpresionServiceOptions,
} from "./impresion.service.ts";

export function createImpresionRoutes(
  options: ImpresionServiceOptions = {}
): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  const service = createImpresionService(options);

  // Impresoras
  routes.get("/impresoras", async (c) => {
    const impresoras = await service.listImpresoras();
    return c.json(impresoras);
  });

  routes.post(
    "/impresoras",
    requireAdmin,
    zValidator("json", createImpresoraSchema, throwOnValidationError),
    async (c) => {
      const body = c.req.valid("json");
      const created = await service.createImpresora(body);
      return c.json(created, 201);
    }
  );

  routes.patch(
    "/impresoras/:id",
    requireAdmin,
    zValidator("param", impresoraIdParamSchema, throwOnValidationError),
    zValidator("json", updateImpresoraSchema, throwOnValidationError),
    async (c) => {
      const { id } = c.req.valid("param");
      const body = c.req.valid("json");
      const updated = await service.updateImpresora(id, body);
      return c.json(updated);
    }
  );

  routes.delete(
    "/impresoras/:id",
    requireAdmin,
    zValidator("param", impresoraIdParamSchema, throwOnValidationError),
    async (c) => {
      const { id } = c.req.valid("param");
      const deleted = await service.deleteImpresora(id);
      return c.json(deleted);
    }
  );

  routes.get("/colas-locales", requireAdmin, async (c) => {
    const colas = await service.listColasLocales();
    return c.json(colas);
  });

  routes.get(
    "/red/descubrir",
    requireAdmin,
    zValidator("query", discoverImpresorasRedQuerySchema, throwOnValidationError),
    async (c) => {
      const query = c.req.valid("query");
      const result = await service.discoverImpresorasRed(query, c.req.raw.signal);
      return c.json(result);
    }
  );

  routes.post(
    "/impresoras/:id/prueba",
    requireAdmin,
    zValidator("param", impresoraIdParamSchema, throwOnValidationError),
    async (c) => {
      const { id } = c.req.valid("param");
      const result = await service.testImpresora(id);
      return c.json(result);
    }
  );

  // Configuración del Negocio (cabecera / logo térmico)
  routes.get("/negocio", async (c) => {
    const config = await service.getConfiguracionNegocio();
    return c.json(config);
  });

  routes.put(
    "/negocio",
    requireAdmin,
    zValidator("json", updateConfiguracionNegocioSchema, throwOnValidationError),
    async (c) => {
      const body = c.req.valid("json");
      const updated = await service.updateConfiguracionNegocio(body);
      return c.json(updated);
    }
  );

  // Impresión operativa (cualquier usuario autenticado)
  routes.post(
    "/comprobantes/venta/:ventaId",
    zValidator("param", ventaIdPrintParamSchema, throwOnValidationError),
    zValidator("json", printComprobanteVentaSchema, throwOnValidationError),
    async (c) => {
      const { ventaId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await service.printComprobanteVenta(ventaId, body);
      return c.json(result);
    }
  );

  routes.post(
    "/cajon/abrir",
    zValidator("json", abrirCajonSchema, throwOnValidationError),
    async (c) => {
      const body = c.req.valid("json");
      const result = await service.abrirCajon(body);
      return c.json(result);
    }
  );

  routes.post(
    "/etiquetas/ticket/:ticketId",
    zValidator("param", ticketIdPrintParamSchema, throwOnValidationError),
    zValidator("json", printEtiquetaTicketSchema, throwOnValidationError),
    async (c) => {
      const { ticketId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await service.printEtiquetaTicket(ticketId, body);
      return c.json(result);
    }
  );

  routes.post(
    "/etiquetas/variacion/:variacionId",
    zValidator("param", variacionIdPrintParamSchema, throwOnValidationError),
    zValidator("json", printEtiquetaVariacionSchema, throwOnValidationError),
    async (c) => {
      const { variacionId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await service.printEtiquetaVariacion(variacionId, body);
      return c.json(result);
    }
  );

  routes.post(
    "/etiquetas/personalizada",
    zValidator("json", printEtiquetaPersonalizadaSchema, throwOnValidationError),
    async (c) => {
      const body = c.req.valid("json");
      const result = await service.printEtiquetaPersonalizada(body);
      return c.json(result);
    }
  );

  return routes;
}

export const impresionRoutes = createImpresionRoutes();
