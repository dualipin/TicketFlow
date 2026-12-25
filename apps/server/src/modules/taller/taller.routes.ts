import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import {
  addBitacoraSchema,
  createTicketSchema,
  registerPagoSchema,
  searchTicketsQuerySchema,
  tallerTicketIdParamSchema,
  updateTicketCostoSchema,
  updateTicketEstadoSchema,
} from "@ticketflow/shared";
import type { AppEnv } from "../../lib/session.ts";
import { throwOnValidationError } from "../../lib/validate.ts";
import { tallerService } from "./taller.service.ts";

export const tallerRoutes = new Hono<AppEnv>();

// GET /api/taller/tickets - Listar tickets con filtros
tallerRoutes.get(
  "/tickets",
  zValidator("query", searchTicketsQuerySchema, throwOnValidationError),
  async (c) => {
    const query = c.req.valid("query");
    const tickets = await tallerService.listTickets(query);
    return c.json(tickets);
  }
);

// GET /api/taller/tickets/:id - Detalle completo de un ticket
tallerRoutes.get(
  "/tickets/:id",
  zValidator("param", tallerTicketIdParamSchema, throwOnValidationError),
  async (c) => {
    const { id } = c.req.valid("param");
    const ticket = await tallerService.getTicketById(id);
    return c.json(ticket);
  }
);

// POST /api/taller/tickets - Recepción de un equipo (Creación de Ticket)
tallerRoutes.post(
  "/tickets",
  zValidator("json", createTicketSchema, throwOnValidationError),
  async (c) => {
    const body = c.req.valid("json");
    const usuarioId = c.get("user").id;
    const createdFull = await tallerService.createTicket(body, usuarioId);
    return c.json(createdFull, 201);
  }
);

// PATCH /api/taller/tickets/:id/estado - Transición de estado del equipo
tallerRoutes.patch(
  "/tickets/:id/estado",
  zValidator("param", tallerTicketIdParamSchema, throwOnValidationError),
  zValidator("json", updateTicketEstadoSchema, throwOnValidationError),
  async (c) => {
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const usuarioId = c.get("user").id;
    const result = await tallerService.updateEstado(id, body, usuarioId);
    return c.json(result);
  }
);

// PATCH /api/taller/tickets/:id/costo - Ajustar costo total
tallerRoutes.patch(
  "/tickets/:id/costo",
  zValidator("param", tallerTicketIdParamSchema, throwOnValidationError),
  zValidator("json", updateTicketCostoSchema, throwOnValidationError),
  async (c) => {
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const usuarioId = c.get("user").id;
    const updated = await tallerService.updateCosto(id, body, usuarioId);
    return c.json(updated);
  }
);

// POST /api/taller/tickets/:id/bitacora - Agregar nota técnica o pública
tallerRoutes.post(
  "/tickets/:id/bitacora",
  zValidator("param", tallerTicketIdParamSchema, throwOnValidationError),
  zValidator("json", addBitacoraSchema, throwOnValidationError),
  async (c) => {
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const usuarioId = c.get("user").id;
    const bitacora = await tallerService.addBitacora(id, body, usuarioId);
    return c.json(bitacora, 201);
  }
);

// POST /api/taller/tickets/:id/pagos - Registrar pago parcial o liquidación
tallerRoutes.post(
  "/tickets/:id/pagos",
  zValidator("param", tallerTicketIdParamSchema, throwOnValidationError),
  zValidator("json", registerPagoSchema, throwOnValidationError),
  async (c) => {
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const usuarioId = c.get("user").id;
    const result = await tallerService.registerPago(id, body, usuarioId);
    return c.json(result, 201);
  }
);
