import { eq } from "drizzle-orm";
import { Hono } from "hono";
import {
  Cliente,
  CorteCaja,
  Usuario,
  Variacion,
  Venta,
  VentaDetalle,
  db,
} from "../db/index.ts";

export const posRoutes = new Hono();

// POST /api/pos/ventas - Registrar una venta de mostrador
posRoutes.post("/ventas", async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body || !body.usuarioId || !Array.isArray(body.items) || body.items.length === 0) {
    return c.json({ error: "usuarioId e items (lista de productos) son obligatorios" }, 400);
  }

  const usuarioId = Number(body.usuarioId);
  const [usuario] = await db
    .select({ id: Usuario.id })
    .from(Usuario)
    .where(eq(Usuario.id, usuarioId))
    .limit(1);
  if (!usuario) return c.json({ error: "Usuario cobrador no encontrado" }, 404);

  const [activeCorte] = await db
    .select({ id: CorteCaja.id })
    .from(CorteCaja)
    .where(eq(CorteCaja.estado, "ABIERTO"))
    .limit(1);

  const metodoPago =
    body.metodoPago && ["EFECTIVO", "TARJETA", "TRANSFERENCIA", "MIXTO"].includes(body.metodoPago)
      ? body.metodoPago
      : "EFECTIVO";

  let clienteId: number | null = null;
  if (body.clienteId) {
    const [cl] = await db
      .select({ id: Cliente.id })
      .from(Cliente)
      .where(eq(Cliente.id, Number(body.clienteId)))
      .limit(1);
    if (cl) clienteId = cl.id;
  }

  // Validar items y calcular subtotales y total
  let totalCalculado = 0;
  const itemsProcesados: {
    variacionId: number;
    cantidad: number;
    precioUnit: number;
    subtotal: number;
    esServicio: boolean;
    stockActual: number;
  }[] = [];

  for (const item of body.items) {
    const variacionId = Number(item.variacionId);
    const cantidad = Math.max(1, Math.floor(Number(item.cantidad || 1)));

    const variacion = await db.query.Variacion.findFirst({
      where: { id: variacionId },
      with: { producto: true },
    });
    if (!variacion) {
      return c.json({ error: `La variación con ID ${variacionId} no existe` }, 404);
    }

    // Regla de Negocio: precio acordado dinámico o precio base de catálogo
    const precioUnit = item.precioUnit !== undefined ? Number(item.precioUnit) : variacion.precioBase;
    const subtotal = precioUnit * cantidad;
    totalCalculado += subtotal;

    const esServicio = Boolean(variacion.producto.esServicio);

    // Si es producto físico, validar existencias
    if (!esServicio && variacion.stock < cantidad) {
      return c.json(
        {
          error: `Stock insuficiente para '${variacion.producto.nombre} (${variacion.nombre})'. Disponible: ${variacion.stock}, Solicitado: ${cantidad}`,
        },
        400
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

  let notasFinales = body.notas ? String(body.notas).trim() : null;

  if (metodoPago === "MIXTO") {
    const montoEfectivo = body.montoEfectivo !== undefined ? Number(body.montoEfectivo) : NaN;
    const montoTarjeta = body.montoTarjeta !== undefined ? Number(body.montoTarjeta) : NaN;

    if (Number.isNaN(montoEfectivo) || Number.isNaN(montoTarjeta) || montoEfectivo < 0 || montoTarjeta < 0) {
      return c.json(
        { error: "Para pagos mixtos se requiere especificar montoEfectivo y montoTarjeta válidos (>= 0)" },
        400
      );
    }

    if (Math.abs(montoEfectivo + montoTarjeta - totalCalculado) > 0.01) {
      return c.json(
        {
          error: `La suma de pago mixto (Efectivo: $${montoEfectivo.toFixed(2)} + Tarjeta: $${montoTarjeta.toFixed(2)} = $${(montoEfectivo + montoTarjeta).toFixed(2)}) no coincide con el total ($${totalCalculado.toFixed(2)})`,
        },
        400
      );
    }

    const tagMixto = `[Pago Mixto: efectivo=$${montoEfectivo.toFixed(2)}, tarjeta=$${montoTarjeta.toFixed(2)}]`;
    notasFinales = notasFinales ? `${tagMixto} ${notasFinales}` : tagMixto;
  }

  // Transacción síncrona (bun:sqlite): crear venta, detalles y descontar inventario de físicos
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

      // Descontar inventario solo si es producto físico (esServicio === false)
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
      usuario: true,
    },
  });

  return c.json(
    {
      mensaje: "Venta registrada exitosamente",
      venta: fullVenta,
    },
    201
  );
});

// GET /api/pos/ventas - Historial de ventas
posRoutes.get("/ventas", async (c) => {
  const corteCajaId = c.req.query("corteCajaId");
  const usuarioId = c.req.query("usuarioId");

  const ventas = await db.query.Venta.findMany({
    with: {
      detalles: true,
      cliente: true,
      usuario: true,
    },
  });

  let filtered = ventas;
  if (corteCajaId) {
    const cid = Number(corteCajaId);
    filtered = filtered.filter((v) => v.corteCajaId === cid);
  }
  if (usuarioId) {
    const uid = Number(usuarioId);
    filtered = filtered.filter((v) => v.usuarioId === uid);
  }

  // Ordenar de más reciente a más antiguo
  filtered.sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());

  return c.json(filtered);
});

// GET /api/pos/ventas/:id - Detalle de ticket de venta para impresión
posRoutes.get("/ventas/:id", async (c) => {
  const id = Number(c.req.param("id"));
  if (Number.isNaN(id)) return c.json({ error: "ID inválido" }, 400);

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
      usuario: true,
    },
  });

  if (!venta) return c.json({ error: "Venta no encontrada" }, 404);

  return c.json(venta);
});
