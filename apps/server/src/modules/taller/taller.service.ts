import { eq } from "drizzle-orm";
import {
  Bitacora,
  Cliente,
  CorteCaja,
  HistorialPago,
  Ticket,
  TicketAdjunto,
  db as defaultDb,
  type TicketFlowDb,
} from "@ticketflow/db";
import type {
  AddBitacoraBody,
  CreateTicketParsed,
  RegisterPagoParsed,
  SearchTicketsQuery,
  UpdateTicketCostoBody,
  UpdateTicketEstadoBody,
} from "@ticketflow/shared";
import { BadRequestError, NotFoundError } from "../../lib/errors.ts";

type TxDb = Parameters<Parameters<TicketFlowDb["transaction"]>[0]>[0];

function generarSiguienteFolioTx(tx: TxDb): string {
  const allTickets = tx
    .select({ id: Ticket.id, folio: Ticket.folio })
    .from(Ticket)
    .all();

  if (allTickets.length === 0) {
    return "TK-1001";
  }

  let maxNum = 1000;
  for (const t of allTickets) {
    const match = t.folio.match(/TK-(\d+)/i);
    if (match) {
      const num = parseInt(match[1], 10);
      if (num > maxNum) maxNum = num;
    }
  }

  return `TK-${maxNum + 1}`;
}

export interface TallerServiceOptions {
  db?: TicketFlowDb;
}

export function createTallerService(options: TallerServiceOptions = {}) {
  const database = options.db ?? defaultDb;

  async function getTicketById(id: number) {
    const ticket = await database.query.Ticket.findFirst({
      where: { id },
      with: {
        cliente: true,
        tecnico: { columns: { pin: false } },
        adjuntos: true,
        bitacora: true,
        historialPagos: true,
      },
    });

    if (!ticket) {
      throw new NotFoundError("Ticket no encontrado");
    }

    return ticket;
  }

  return {
    async listTickets(query: SearchTicketsQuery = {}) {
      const tickets = await database.query.Ticket.findMany({
        with: {
          cliente: true,
          tecnico: { columns: { pin: false } },
          adjuntos: true,
          bitacora: true,
          historialPagos: true,
        },
      });

      let filtered = tickets;

      if (query.estado) {
        const targetEstado = query.estado.toUpperCase();
        filtered = filtered.filter((t) => t.estado.toUpperCase() === targetEstado);
      }

      if (query.tecnicoId !== undefined) {
        filtered = filtered.filter((t) => t.tecnicoId === query.tecnicoId);
      }

      if (query.conSaldo === "1") {
        filtered = filtered.filter((t) => t.saldoPendiente > 0);
      }

      if (query.q) {
        const lowerQ = query.q.toLowerCase();
        filtered = filtered.filter(
          (t) =>
            t.folio.toLowerCase().includes(lowerQ) ||
            t.dispositivo.toLowerCase().includes(lowerQ) ||
            t.falla.toLowerCase().includes(lowerQ) ||
            t.cliente.nombre.toLowerCase().includes(lowerQ) ||
            t.cliente.telefono.includes(lowerQ)
        );
      }

      filtered.sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );

      return filtered;
    },

    getTicketById,

    async createTicket(input: CreateTicketParsed, usuarioId: number) {
      const createdId = database.transaction((tx) => {
        let clienteId = input.clienteId ?? null;
        if (!clienteId) {
          if (!input.nombreCliente || !input.telefonoCliente) {
            throw new BadRequestError(
              "Se requiere clienteId o (nombreCliente y telefonoCliente)"
            );
          }

          const telefono = input.telefonoCliente.trim().replace(/\s+/g, "");
          let cliente = tx
            .select()
            .from(Cliente)
            .where(eq(Cliente.telefono, telefono))
            .limit(1)
            .get();
          if (!cliente) {
            cliente = tx
              .insert(Cliente)
              .values({
                nombre: input.nombreCliente.trim(),
                telefono,
                notas: input.notasCliente ? input.notasCliente.trim() : null,
              })
              .returning()
              .get();
          }
          clienteId = cliente.id;
        }

        const folio = generarSiguienteFolioTx(tx);
        const costoTotal = Math.max(0, input.costoTotal ?? 0);
        const anticipo = Math.max(0, input.anticipo ?? 0);
        const saldoPendiente = Math.max(0, costoTotal - anticipo);

        const ticket = tx
          .insert(Ticket)
          .values({
            folio,
            clienteId,
            tecnicoId: input.tecnicoId ?? null,
            estado: "RECIBIDO",
            dispositivo: input.dispositivo,
            falla: input.falla,
            contrasena: input.contrasena ?? null,
            accesorios: input.accesorios ?? null,
            fotoRecepcion: input.fotoRecepcion ?? null,
            fotoAccesorios: input.fotoAccesorios ?? null,
            costoTotal,
            saldoPendiente,
          })
          .returning()
          .get();

        if (anticipo > 0) {
          const activeCorte = tx
            .select({ id: CorteCaja.id })
            .from(CorteCaja)
            .where(eq(CorteCaja.estado, "ABIERTO"))
            .limit(1)
            .get();

          tx.insert(HistorialPago)
            .values({
              ticketId: ticket.id,
              usuarioId,
              corteCajaId: activeCorte ? activeCorte.id : null,
              monto: anticipo,
              metodoPago: input.metodoPago ?? "EFECTIVO",
              notas: "Anticipo de recepción",
            })
            .run();
        }

        if (input.notaInicial) {
          tx.insert(Bitacora)
            .values({
              ticketId: ticket.id,
              usuarioId,
              nota: input.notaInicial,
              esPrivada: input.notaEsPrivada ? 1 : 0,
            })
            .run();
        }

        if (input.adjuntoIds && input.adjuntoIds.length > 0) {
          for (const adjuntoId of input.adjuntoIds) {
            const existingAdj = tx
              .select({ id: TicketAdjunto.id })
              .from(TicketAdjunto)
              .where(eq(TicketAdjunto.id, adjuntoId))
              .limit(1)
              .get();
            if (existingAdj) {
              tx.update(TicketAdjunto)
                .set({ ticketId: ticket.id })
                .where(eq(TicketAdjunto.id, adjuntoId))
                .run();
            }
          }
        }

        return ticket.id;
      });

      return await getTicketById(createdId);
    },

    async updateEstado(id: number, input: UpdateTicketEstadoBody, usuarioId: number) {
      database.transaction((tx) => {
        const ticket = tx
          .select()
          .from(Ticket)
          .where(eq(Ticket.id, id))
          .limit(1)
          .get();
        if (!ticket) {
          throw new NotFoundError("Ticket no encontrado");
        }

        tx.update(Ticket)
          .set({ estado: input.estado })
          .where(eq(Ticket.id, id))
          .run();

        const textoNota = input.nota
          ? input.nota.trim()
          : `Cambio de estado: ${ticket.estado} ➔ ${input.estado}`;

        tx.insert(Bitacora)
          .values({
            ticketId: id,
            usuarioId,
            nota: textoNota,
            esPrivada: input.esPrivada ? 1 : 0,
          })
          .run();
      });

      const full = await getTicketById(id);

      return {
        mensaje: `Estado actualizado a ${input.estado}`,
        aviso:
          input.estado === "ENTREGADO" && full.saldoPendiente > 0
            ? `Aviso: El equipo fue entregado manteniendo un saldo deudor de $${full.saldoPendiente.toFixed(2)} ("fiado por confianza").`
            : undefined,
        ticket: full,
      };
    },

    async updateCosto(id: number, input: UpdateTicketCostoBody, usuarioId: number) {
      return database.transaction((tx) => {
        const ticket = tx
          .select()
          .from(Ticket)
          .where(eq(Ticket.id, id))
          .limit(1)
          .get();
        if (!ticket) {
          throw new NotFoundError("Ticket no encontrado");
        }

        const pagos = tx
          .select({ monto: HistorialPago.monto })
          .from(HistorialPago)
          .where(eq(HistorialPago.ticketId, id))
          .all();

        const nuevoCosto = Math.max(0, input.costoTotal);
        const totalPagado = pagos.reduce((acc, p) => acc + p.monto, 0);
        const nuevoSaldo = Math.max(0, nuevoCosto - totalPagado);

        const updated = tx
          .update(Ticket)
          .set({
            costoTotal: nuevoCosto,
            saldoPendiente: nuevoSaldo,
          })
          .where(eq(Ticket.id, id))
          .returning()
          .get();

        tx.insert(Bitacora)
          .values({
            ticketId: id,
            usuarioId,
            nota: `Actualización de costo: $${ticket.costoTotal} ➔ $${nuevoCosto}. Saldo restante: $${nuevoSaldo}`,
            esPrivada: 0,
          })
          .run();

        return updated;
      });
    },

    async addBitacora(id: number, input: AddBitacoraBody, usuarioId: number) {
      const [ticket] = await database
        .select({ id: Ticket.id })
        .from(Ticket)
        .where(eq(Ticket.id, id))
        .limit(1);
      if (!ticket) {
        throw new NotFoundError("Ticket no encontrado");
      }

      const [bitacora] = await database
        .insert(Bitacora)
        .values({
          ticketId: id,
          usuarioId,
          nota: input.nota,
          esPrivada: input.esPrivada ? 1 : 0,
        })
        .returning();

      return bitacora;
    },

    async registerPago(id: number, input: RegisterPagoParsed, usuarioId: number) {
      const metodoPago = input.metodoPago ?? "EFECTIVO";

      const { pago, nuevoSaldo } = database.transaction((tx) => {
        const ticket = tx
          .select()
          .from(Ticket)
          .where(eq(Ticket.id, id))
          .limit(1)
          .get();
        if (!ticket) {
          throw new NotFoundError("Ticket no encontrado");
        }

        const activeCorte = tx
          .select({ id: CorteCaja.id })
          .from(CorteCaja)
          .where(eq(CorteCaja.estado, "ABIERTO"))
          .limit(1)
          .get();

        const createdPago = tx
          .insert(HistorialPago)
          .values({
            ticketId: id,
            usuarioId,
            corteCajaId: activeCorte ? activeCorte.id : null,
            monto: input.monto,
            metodoPago,
            notas: input.notas ?? null,
          })
          .returning()
          .get();

        const saldo = Math.max(0, ticket.saldoPendiente - input.monto);
        tx.update(Ticket)
          .set({ saldoPendiente: saldo })
          .where(eq(Ticket.id, id))
          .run();

        tx.insert(Bitacora)
          .values({
            ticketId: id,
            usuarioId,
            nota: `Pago registrado: $${input.monto.toFixed(2)} (${metodoPago}). Saldo restante: $${saldo.toFixed(2)}`,
            esPrivada: 0,
          })
          .run();

        return { pago: createdPago, nuevoSaldo: saldo };
      });

      return {
        mensaje: "Pago registrado exitosamente",
        pago,
        saldoPendiente: nuevoSaldo,
        liquidado: nuevoSaldo === 0,
      };
    },
  };
}

export const tallerService = createTallerService();
