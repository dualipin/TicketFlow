import { Cliente, db as defaultDb, type TicketFlowDb } from "@ticketflow/db";

export interface WhatsappServiceOptions {
  db?: TicketFlowDb;
}

export function createWhatsappService(options: WhatsappServiceOptions = {}) {
  const database = options.db ?? defaultDb;

  return {
    async consultarPorTelefono(rawTelefono: string) {
      const cleanPhone = rawTelefono.replace(/\D/g, "");

      const clientes = await database.select().from(Cliente);
      const cliente = clientes.find((cl) => {
        const clDigits = cl.telefono.replace(/\D/g, "");
        return (
          clDigits === cleanPhone ||
          cleanPhone.endsWith(clDigits) ||
          clDigits.endsWith(cleanPhone)
        );
      });

      if (!cliente) {
        return {
          encontrado: false,
          mensaje: "No encontramos reparaciones registradas con este número de teléfono.",
          tickets: [],
        };
      }

      const tickets = await database.query.Ticket.findMany({
        where: { clienteId: cliente.id },
        with: {
          bitacora: true,
          historialPagos: true,
        },
      });

      // El bot de WhatsApp solo expone notas públicas (`esPrivada === 0`).
      const ticketsPublicos = tickets.map((t) => {
        const bitacoraPublica = t.bitacora
          .filter((b) => b.esPrivada === 0)
          .map((b) => ({
            fecha: b.createdAt,
            nota: b.nota,
          }));

        const totalPagado = t.historialPagos.reduce((acc, p) => acc + p.monto, 0);

        return {
          folio: t.folio,
          dispositivo: t.dispositivo,
          falla: t.falla,
          estado: t.estado,
          costoTotal: t.costoTotal,
          totalPagado,
          saldoPendiente: t.saldoPendiente,
          estaListo: t.estado === "LISTO" || t.estado === "ENTREGADO",
          bitacora: bitacoraPublica,
          fechaRecepcion: t.createdAt,
        };
      });

      return {
        encontrado: true,
        cliente: {
          id: cliente.id,
          nombre: cliente.nombre,
          telefono: cliente.telefono,
        },
        tickets: ticketsPublicos,
      };
    },

    getStatus() {
      return {
        activo: true,
        geminiConfigurado: Boolean(process.env.GEMINI_API_KEY),
        timestamp: new Date().toISOString(),
      };
    },
  };
}

export const whatsappService = createWhatsappService();
