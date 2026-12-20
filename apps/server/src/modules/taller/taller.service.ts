import { eq } from "drizzle-orm";
import {
  Bitacora,
  Cliente,
  CorteCaja,
  HistorialPago,
  Ticket,
  db,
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
import { adjuntosService } from "../adjuntos/index.ts";

async function generarSiguienteFolio(): Promise<string> {
  const allTickets = await db
    .select({ id: Ticket.id, folio: Ticket.folio })
    .from(Ticket);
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

export const tallerService = {
  async listTickets(query: SearchTicketsQuery = {}) {
    const tickets = await db.query.Ticket.findMany({
      with: {
        cliente: true,
        tecnico: true,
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

  async getTicketById(id: number) {
    const ticket = await db.query.Ticket.findFirst({
      where: { id },
      with: {
        cliente: true,
        tecnico: true,
        adjuntos: true,
        bitacora: true,
        historialPagos: true,
      },
    });

    if (!ticket) {
      throw new NotFoundError("Ticket no encontrado");
    }

    return ticket;
  },

  async createTicket(input: CreateTicketParsed) {
    let clienteId = input.clienteId ?? null;
    if (!clienteId) {
      if (!input.nombreCliente || !input.telefonoCliente) {
        throw new BadRequestError(
          "Se requiere clienteId o (nombreCliente y telefonoCliente)"
        );
      }

      const telefono = input.telefonoCliente.trim().replace(/\s+/g, "");
      let [cliente] = await db
        .select()
        .from(Cliente)
        .where(eq(Cliente.telefono, telefono))
        .limit(1);
      if (!cliente) {
        [cliente] = await db
          .insert(Cliente)
          .values({
            nombre: input.nombreCliente.trim(),
            telefono,
            notas: input.notasCliente ? input.notasCliente.trim() : null,
          })
          .returning();
      }
      clienteId = cliente.id;
    }

    const folio = await generarSiguienteFolio();
    const costoTotal = Math.max(0, input.costoTotal ?? 0);
    const anticipo = Math.max(0, input.anticipo ?? 0);
    const saldoPendiente = Math.max(0, costoTotal - anticipo);

    const [ticket] = await db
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
      .returning();

    if (anticipo > 0 && input.usuarioId) {
      const [activeCorte] = await db
        .select({ id: CorteCaja.id })
        .from(CorteCaja)
        .where(eq(CorteCaja.estado, "ABIERTO"))
        .limit(1);

      await db.insert(HistorialPago).values({
        ticketId: ticket.id,
        usuarioId: input.usuarioId,
        corteCajaId: activeCorte ? activeCorte.id : null,
        monto: anticipo,
        metodoPago: input.metodoPago ?? "EFECTIVO",
        notas: "Anticipo de recepción",
      });
    }

    if (input.notaInicial && input.usuarioId) {
      await db.insert(Bitacora).values({
        ticketId: ticket.id,
        usuarioId: input.usuarioId,
        nota: input.notaInicial,
        esPrivada: input.notaEsPrivada ? 1 : 0,
      });
    }

    if (input.adjuntoIds && input.adjuntoIds.length > 0) {
      await adjuntosService.vincularATicket(ticket.id, input.adjuntoIds);
    }

    return await this.getTicketById(ticket.id);
  },

  async updateEstado(id: number, input: UpdateTicketEstadoBody) {
    const [ticket] = await db
      .select()
      .from(Ticket)
      .where(eq(Ticket.id, id))
      .limit(1);
    if (!ticket) {
      throw new NotFoundError("Ticket no encontrado");
    }

    await db
      .update(Ticket)
      .set({ estado: input.estado })
      .where(eq(Ticket.id, id));

    if (input.usuarioId) {
      const textoNota = input.nota
        ? input.nota.trim()
        : `Cambio de estado: ${ticket.estado} ➔ ${input.estado}`;

      await db.insert(Bitacora).values({
        ticketId: id,
        usuarioId: input.usuarioId,
        nota: textoNota,
        esPrivada: input.esPrivada ? 1 : 0,
      });
    }

    const full = await this.getTicketById(id);

    return {
      mensaje: `Estado actualizado a ${input.estado}`,
      aviso:
        input.estado === "ENTREGADO" && full.saldoPendiente > 0
          ? `Aviso: El equipo fue entregado manteniendo un saldo deudor de $${full.saldoPendiente.toFixed(2)} ("fiado por confianza").`
          : undefined,
      ticket: full,
    };
  },

  async updateCosto(id: number, input: UpdateTicketCostoBody) {
    const ticket = await db.query.Ticket.findFirst({
      where: { id },
      with: { historialPagos: true },
    });
    if (!ticket) {
      throw new NotFoundError("Ticket no encontrado");
    }

    const nuevoCosto = Math.max(0, input.costoTotal);
    const totalPagado = ticket.historialPagos.reduce((acc, p) => acc + p.monto, 0);
    const nuevoSaldo = Math.max(0, nuevoCosto - totalPagado);

    const [updated] = await db
      .update(Ticket)
      .set({
        costoTotal: nuevoCosto,
        saldoPendiente: nuevoSaldo,
      })
      .where(eq(Ticket.id, id))
      .returning();

    if (input.usuarioId) {
      await db.insert(Bitacora).values({
        ticketId: id,
        usuarioId: input.usuarioId,
        nota: `Actualización de costo: $${ticket.costoTotal} ➔ $${nuevoCosto}. Saldo restante: $${nuevoSaldo}`,
        esPrivada: 0,
      });
    }

    return updated;
  },

  async addBitacora(id: number, input: AddBitacoraBody) {
    const [ticket] = await db
      .select({ id: Ticket.id })
      .from(Ticket)
      .where(eq(Ticket.id, id))
      .limit(1);
    if (!ticket) {
      throw new NotFoundError("Ticket no encontrado");
    }

    const [bitacora] = await db
      .insert(Bitacora)
      .values({
        ticketId: id,
        usuarioId: input.usuarioId,
        nota: input.nota,
        esPrivada: input.esPrivada ? 1 : 0,
      })
      .returning();

    return bitacora;
  },

  async registerPago(id: number, input: RegisterPagoParsed) {
    const [ticket] = await db
      .select()
      .from(Ticket)
      .where(eq(Ticket.id, id))
      .limit(1);
    if (!ticket) {
      throw new NotFoundError("Ticket no encontrado");
    }

    const [activeCorte] = await db
      .select({ id: CorteCaja.id })
      .from(CorteCaja)
      .where(eq(CorteCaja.estado, "ABIERTO"))
      .limit(1);

    const metodoPago = input.metodoPago ?? "EFECTIVO";

    const [pago] = await db
      .insert(HistorialPago)
      .values({
        ticketId: id,
        usuarioId: input.usuarioId,
        corteCajaId: activeCorte ? activeCorte.id : null,
        monto: input.monto,
        metodoPago,
        notas: input.notas ?? null,
      })
      .returning();

    const nuevoSaldo = Math.max(0, ticket.saldoPendiente - input.monto);
    await db
      .update(Ticket)
      .set({ saldoPendiente: nuevoSaldo })
      .where(eq(Ticket.id, id));

    await db.insert(Bitacora).values({
      ticketId: id,
      usuarioId: input.usuarioId,
      nota: `Pago registrado: $${input.monto.toFixed(2)} (${metodoPago}). Saldo restante: $${nuevoSaldo.toFixed(2)}`,
      esPrivada: 0,
    });

    return {
      mensaje: "Pago registrado exitosamente",
      pago,
      saldoPendiente: nuevoSaldo,
      liquidado: nuevoSaldo === 0,
    };
  },
};
