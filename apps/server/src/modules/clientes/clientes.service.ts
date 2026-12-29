import { eq } from "drizzle-orm";
import { Cliente, db as defaultDb, type TicketFlowDb } from "@ticketflow/db";
import type {
  CreateClienteParsed,
  SearchClientesQuery,
  UpdateClienteParsed,
} from "@ticketflow/shared";
import { ConflictError, NotFoundError } from "../../lib/errors.ts";

export interface ClientesServiceOptions {
  db?: TicketFlowDb;
}

export function createClientesService(options: ClientesServiceOptions = {}) {
  const database = options.db ?? defaultDb;

  return {
    async list(query: SearchClientesQuery = {}) {
      const { q, telefono } = query;

      if (telefono) {
        const [cliente] = await database
          .select()
          .from(Cliente)
          .where(eq(Cliente.telefono, telefono))
          .limit(1);
        return cliente ? [cliente] : [];
      }

      const clientes = await database.select().from(Cliente);
      if (!q) {
        return clientes;
      }

      const lowerQ = q.toLowerCase();
      return clientes.filter(
        (cl) =>
          cl.nombre.toLowerCase().includes(lowerQ) ||
          cl.telefono.toLowerCase().includes(lowerQ)
      );
    },

    async getById(id: number) {
      const cliente = await database.query.Cliente.findFirst({
        where: { id },
        with: {
          tickets: true,
          ventas: true,
        },
      });

      if (!cliente) {
        throw new NotFoundError(`Cliente con ID ${id} no encontrado`);
      }

      return cliente;
    },

    async create(input: CreateClienteParsed) {
      const [existing] = await database
        .select()
        .from(Cliente)
        .where(eq(Cliente.telefono, input.telefono))
        .limit(1);
      if (existing) {
        throw new ConflictError("Ya existe un cliente registrado con este número telefónico", {
          clienteId: existing.id,
        });
      }

      const [created] = await database
        .insert(Cliente)
        .values({
          nombre: input.nombre,
          telefono: input.telefono,
          notas: input.notas ?? null,
        })
        .returning();

      return created;
    },

    async update(id: number, input: UpdateClienteParsed) {
      const [existing] = await database
        .select()
        .from(Cliente)
        .where(eq(Cliente.id, id))
        .limit(1);
      if (!existing) {
        throw new NotFoundError(`Cliente con ID ${id} no encontrado`);
      }

      const updateData: Partial<typeof Cliente.$inferInsert> = {};

      if (input.nombre !== undefined) {
        updateData.nombre = input.nombre;
      }

      if (input.telefono !== undefined && input.telefono !== existing.telefono) {
        const [duplicate] = await database
          .select()
          .from(Cliente)
          .where(eq(Cliente.telefono, input.telefono))
          .limit(1);
        if (duplicate) {
          throw new ConflictError("El teléfono ya pertenece a otro cliente", {
            clienteId: duplicate.id,
          });
        }
        updateData.telefono = input.telefono;
      }

      if (input.notas !== undefined) {
        updateData.notas = input.notas ?? null;
      }

      if (Object.keys(updateData).length === 0) {
        return existing;
      }

      const [updated] = await database
        .update(Cliente)
        .set(updateData)
        .where(eq(Cliente.id, id))
        .returning();

      return updated;
    },
  };
}

export const clientesService = createClientesService();
