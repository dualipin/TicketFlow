import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import {
  clienteIdParamSchema,
  createClienteSchema,
  searchClientesQuerySchema,
  updateClienteSchema,
} from "@ticketflow/shared";
import { throwOnValidationError } from "../../lib/validate.ts";
import { createClientesService, type ClientesServiceOptions } from "./clientes.service.ts";

export function createClientesRoutes(options: ClientesServiceOptions = {}) {
  const routes = new Hono();
  const service = createClientesService(options);

  routes.get(
    "/",
    zValidator("query", searchClientesQuerySchema, throwOnValidationError),
    async (c) => {
      const query = c.req.valid("query");
      const clientes = await service.list(query);
      return c.json(clientes);
    }
  );

  routes.get(
    "/:id",
    zValidator("param", clienteIdParamSchema, throwOnValidationError),
    async (c) => {
      const { id } = c.req.valid("param");
      const cliente = await service.getById(id);
      return c.json(cliente);
    }
  );

  routes.post(
    "/",
    zValidator("json", createClienteSchema, throwOnValidationError),
    async (c) => {
      const body = c.req.valid("json");
      const cliente = await service.create(body);
      return c.json(cliente, 201);
    }
  );

  routes.put(
    "/:id",
    zValidator("param", clienteIdParamSchema, throwOnValidationError),
    zValidator("json", updateClienteSchema, throwOnValidationError),
    async (c) => {
      const { id } = c.req.valid("param");
      const body = c.req.valid("json");
      const updated = await service.update(id, body);
      return c.json(updated);
    }
  );

  return routes;
}

export const clientesRoutes = createClientesRoutes();
