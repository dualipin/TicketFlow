import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { whatsappTelefonoParamSchema } from "@ticketflow/shared";
import { throwOnValidationError } from "../../lib/validate.ts";
import { createWhatsappService, type WhatsappServiceOptions } from "./whatsapp.service.ts";

export function createWhatsappRoutes(options: WhatsappServiceOptions = {}) {
  const routes = new Hono();
  const service = createWhatsappService(options);

  // GET /api/whatsapp/consultar/:telefono - Consulta del estado de tickets para un cliente por su WhatsApp
  routes.get(
    "/consultar/:telefono",
    zValidator("param", whatsappTelefonoParamSchema, throwOnValidationError),
    async (c) => {
      const { telefono } = c.req.valid("param");
      const result = await service.consultarPorTelefono(telefono);
      return c.json(result);
    }
  );

  // GET /api/whatsapp/status - Estado del servicio del bot de WhatsApp
  routes.get("/status", (c) => {
    return c.json(service.getStatus());
  });

  return routes;
}

export const whatsappRoutes = createWhatsappRoutes();
