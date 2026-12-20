import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { whatsappTelefonoParamSchema } from "@ticketflow/shared";
import { throwOnValidationError } from "../../lib/validate.ts";
import { whatsappService } from "./whatsapp.service.ts";

export const whatsappRoutes = new Hono();

// GET /api/whatsapp/consultar/:telefono - Consulta del estado de tickets para un cliente por su WhatsApp
whatsappRoutes.get(
  "/consultar/:telefono",
  zValidator("param", whatsappTelefonoParamSchema, throwOnValidationError),
  async (c) => {
    const { telefono } = c.req.valid("param");
    const result = await whatsappService.consultarPorTelefono(telefono);
    return c.json(result);
  }
);

// GET /api/whatsapp/status - Estado del servicio del bot de WhatsApp
whatsappRoutes.get("/status", (c) => {
  return c.json(whatsappService.getStatus());
});
