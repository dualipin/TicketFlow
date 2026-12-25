import { eq } from "drizzle-orm";
import {
  Cliente,
  CorteCaja,
  Usuario,
  Variacion,
  Venta,
  VentaDetalle,
  db,
} from "@ticketflow/db";
import type { CreateVentaParsed, SearchVentasQuery } from "@ticketflow/shared";
import { BadRequestError, NotFoundError } from "../../lib/errors.ts";

export const posService = {
  async createVenta(input: CreateVentaParsed, usuarioId: number) {
    const { items, metodoPago } = input;

    const [usuario] = await db
      .select({ id: Usuario.id })
      .from(Usuario)
      .where(eq(Usuario.id, usuarioId))
      .limit(1);
    if (!usuario) {
      throw new NotFoundError("Usuario cobrador no encontrado");
    }

    const [activeCorte] = await db
      .select({ id: CorteCaja.id })
      .from(CorteCaja)
      .where(eq(CorteCaja.estado, "ABIERTO"))
      .limit(1);

    let clienteId: number | null = null;
    if (input.clienteId) {
      const [cl] = await db
        .select({ id: Cliente.id })
        .from(Cliente)
        .where(eq(Cliente.id, input.clienteId))
        .limit(1);
      if (cl) clienteId = cl.id;
    }

    let totalCalculado = 0;
    const itemsProcesados: {
      variacionId: number;
      cantidad: number;
      precioUnit: number;
      subtotal: number;
      esServicio: boolean;
      stockActual: number;
    }[] = [];

    for (const item of items) {
      const variacionId = item.variacionId;
      const cantidad = Math.max(1, Math.floor(item.cantidad));

      const variacion = await db.query.Variacion.findFirst({
        where: { id: variacionId },
        with: { producto: true },
      });
      if (!variacion) {
        throw new NotFoundError(`La variación con ID ${variacionId} no existe`);
      }

      const precioUnit =
        item.precioUnit !== undefined ? item.precioUnit : variacion.precioBase;
      const subtotal = precioUnit * cantidad;
      totalCalculado += subtotal;

      const esServicio = Boolean(variacion.producto.esServicio);

      if (!esServicio && variacion.stock < cantidad) {
        throw new BadRequestError(
          `Stock insuficiente para '${variacion.producto.nombre} (${variacion.nombre})'. Disponible: ${variacion.stock}, Solicitado: ${cantidad}`
        );
      }

      itemsProcesados.push({
        variacionId,
        cantidad,
        precioUnit,
        subtotal,
        esServicio,
        stockActual: variacion.stock,
      });
    }

    let notasFinales = input.notas ? input.notas.trim() : null;

    if (metodoPago === "MIXTO") {
      const montoEfectivo =
        input.montoEfectivo !== undefined ? input.montoEfectivo : Number.NaN;
      const montoTarjeta =
        input.montoTarjeta !== undefined ? input.montoTarjeta : Number.NaN;

      if (
        Number.isNaN(montoEfectivo) ||
        Number.isNaN(montoTarjeta) ||
        montoEfectivo < 0 ||
        montoTarjeta < 0
      ) {
        throw new BadRequestError(
          "Para pagos mixtos se requiere especificar montoEfectivo y montoTarjeta válidos (>= 0)"
        );
      }

      if (Math.abs(montoEfectivo + montoTarjeta - totalCalculado) > 0.01) {
        throw new BadRequestError(
          `La suma de pago mixto (Efectivo: $${montoEfectivo.toFixed(2)} + Tarjeta: $${montoTarjeta.toFixed(2)} = $${(montoEfectivo + montoTarjeta).toFixed(2)}) no coincide con el total ($${totalCalculado.toFixed(2)})`
        );
      }

      const tagMixto = `[Pago Mixto: efectivo=$${montoEfectivo.toFixed(2)}, tarjeta=$${montoTarjeta.toFixed(2)}]`;
      notasFinales = notasFinales ? `${tagMixto} ${notasFinales}` : tagMixto;
    }

    const nuevaVenta = db.transaction((tx) => {
      const venta = tx
        .insert(Venta)
        .values({
          corteCajaId: activeCorte ? activeCorte.id : null,
          clienteId,
          usuarioId,
          total: totalCalculado,
          metodoPago,
          notas: notasFinales,
        })
        .returning()
        .get();

      for (const item of itemsProcesados) {
        tx.insert(VentaDetalle)
          .values({
            ventaId: venta.id,
            variacionId: item.variacionId,
            cantidad: item.cantidad,
            precioUnit: item.precioUnit,
            subtotal: item.subtotal,
          })
          .run();

        if (!item.esServicio) {
          tx.update(Variacion)
            .set({ stock: item.stockActual - item.cantidad })
            .where(eq(Variacion.id, item.variacionId))
            .run();
        }
      }

      return venta;
    });

    const fullVenta = await db.query.Venta.findFirst({
      where: { id: nuevaVenta.id },
      with: {
        detalles: true,
        cliente: true,
        usuario: { columns: { pin: false } },
      },
    });

    return {
      mensaje: "Venta registrada exitosamente",
      venta: fullVenta,
    };
  },

  async listVentas(query: SearchVentasQuery = {}) {
    const ventas = await db.query.Venta.findMany({
      with: {
        detalles: true,
        cliente: true,
        usuario: { columns: { pin: false } },
      },
    });

    let filtered = ventas;
    if (query.corteCajaId !== undefined) {
      filtered = filtered.filter((v) => v.corteCajaId === query.corteCajaId);
    }
    if (query.usuarioId !== undefined) {
      filtered = filtered.filter((v) => v.usuarioId === query.usuarioId);
    }

    filtered.sort(
      (a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime()
    );

    return filtered;
  },

  async getVentaById(id: number) {
    const venta = await db.query.Venta.findFirst({
      where: { id },
      with: {
        detalles: {
          with: {
            variacion: {
              with: {
                producto: true,
              },
            },
          },
        },
        cliente: true,
        usuario: { columns: { pin: false } },
      },
    });

    if (!venta) {
      throw new NotFoundError("Venta no encontrada");
    }

    return venta;
  },
};
