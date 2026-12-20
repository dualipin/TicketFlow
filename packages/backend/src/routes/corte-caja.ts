import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { CorteCaja, Usuario, db } from "../db/index.ts";

export const corteCajaRoutes = new Hono();

/**
 * Calcula el monto en efectivo aportado por una venta al arqueo de caja.
 * Para EFECTIVO aporta el 100% del total.
 * Para MIXTO extrae la porción en efectivo de la nota sellada por el backend.
 */
export function calcularMontoEfectivoVenta(venta: {
  total: number;
  metodoPago: string;
  notas?: string | null;
}): number {
  if (venta.metodoPago === "EFECTIVO") {
    return venta.total || 0;
  }
  if (venta.metodoPago === "MIXTO" && venta.notas) {
    const match = venta.notas.match(
      /\[(?:Pago\s+)?Mixto:\s*efectivo=\$?([0-9]+(?:\.[0-9]+)?)/i
    );
    if (match) {
      return parseFloat(match[1]) || 0;
    }
  }
  return 0;
}

// GET /api/corte-caja/activo - Obtiene el corte de caja actualmente abierto (si existe)
corteCajaRoutes.get("/activo", async (c) => {
  const corte = await db.query.CorteCaja.findFirst({
    where: { estado: "ABIERTO" },
    with: {
      usuario: true,
      ventas: true,
      pagosCobrados: true,
    },
  });

  if (!corte) {
    return c.json({ activo: false, corte: null });
  }

  // Calcular ventas en efectivo (incluyendo porción en efectivo de ventas MIXTO) y pagos en efectivo
  const ventasEfectivo = corte.ventas
    .reduce((acc, v) => acc + calcularMontoEfectivoVenta(v), 0);

  const pagosEfectivo = corte.pagosCobrados
    .filter((p) => p.metodoPago === "EFECTIVO")
    .reduce((acc, p) => acc + (p.monto || 0), 0);

  const totalCalculado = corte.montoInicial + ventasEfectivo + pagosEfectivo;

  return c.json({
    activo: true,
    corte: {
      ...corte,
      ventasEfectivo,
      pagosEfectivo,
      montoCalculado: totalCalculado,
    },
  });
});

// POST /api/corte-caja/abrir - Abrir nuevo turno / corte de caja
corteCajaRoutes.post("/abrir", async (c) => {
  const [activo] = await db
    .select()
    .from(CorteCaja)
    .where(eq(CorteCaja.estado, "ABIERTO"))
    .limit(1);
  if (activo) {
    return c.json(
      { error: "Ya existe un corte de caja abierto. Ciérrelo antes de abrir uno nuevo.", corte: activo },
      409
    );
  }

  const body = await c.req.json().catch(() => null);
  if (!body || !body.usuarioId) {
    return c.json({ error: "usuarioId es obligatorio para abrir caja" }, 400);
  }

  const usuarioId = Number(body.usuarioId);
  const [usuario] = await db
    .select({ id: Usuario.id })
    .from(Usuario)
    .where(eq(Usuario.id, usuarioId))
    .limit(1);
  if (!usuario) return c.json({ error: "Usuario no encontrado" }, 404);

  const montoInicial = Math.max(0, Number(body.montoInicial ?? 0));

  const [corte] = await db
    .insert(CorteCaja)
    .values({
      usuarioId,
      montoInicial,
      montoCalculado: montoInicial,
      estado: "ABIERTO",
      notas: body.notas ? String(body.notas).trim() : null,
    })
    .returning();

  return c.json(corte, 201);
});

// POST /api/corte-caja/:id/cerrar - Realizar arqueo y cierre de caja con dinero físico real
corteCajaRoutes.post("/:id/cerrar", async (c) => {
  const id = Number(c.req.param("id"));
  if (Number.isNaN(id)) return c.json({ error: "ID inválido" }, 400);

  const corte = await db.query.CorteCaja.findFirst({
    where: { id },
    with: {
      ventas: true,
      pagosCobrados: true,
    },
  });

  if (!corte) return c.json({ error: "Corte no encontrado" }, 404);
  if (corte.estado === "CERRADO") {
    return c.json({ error: "El corte ya fue cerrado previamente" }, 400);
  }

  const body = await c.req.json().catch(() => null);
  if (!body || body.montoReal === undefined) {
    return c.json({ error: "Se requiere el montoReal (dinero físico contado)" }, 400);
  }

  const montoReal = Number(body.montoReal);
  const ventasEfectivo = corte.ventas
    .reduce((acc, v) => acc + calcularMontoEfectivoVenta(v), 0);

  const pagosEfectivo = corte.pagosCobrados
    .filter((p) => p.metodoPago === "EFECTIVO")
    .reduce((acc, p) => acc + (p.monto || 0), 0);

  const montoCalculado = corte.montoInicial + ventasEfectivo + pagosEfectivo;
  const diferencia = montoReal - montoCalculado; // Positivo = sobrante, Negativo = faltante

  const [cerrado] = await db
    .update(CorteCaja)
    .set({
      estado: "CERRADO",
      fechaCierre: new Date().toISOString(),
      montoCalculado,
      montoReal,
      diferencia,
      notas: body.notas ? String(body.notas).trim() : corte.notas,
    })
    .where(eq(CorteCaja.id, id))
    .returning();

  return c.json({
    mensaje: "Corte de caja cerrado exitosamente",
    resumen: {
      id: cerrado.id,
      montoInicial: cerrado.montoInicial,
      ventasEfectivo,
      pagosEfectivo,
      montoCalculado,
      montoReal,
      diferencia,
      resultado:
        diferencia === 0
          ? "Cuadrado exacto"
          : diferencia > 0
            ? `Sobrante de $${diferencia.toFixed(2)}`
            : `Faltante de $${Math.abs(diferencia).toFixed(2)}`,
    },
    corte: cerrado,
  });
});

// GET /api/corte-caja - Historial de cortes
corteCajaRoutes.get("/", async (c) => {
  const cortes = await db.query.CorteCaja.findMany({
    with: {
      usuario: true,
      ventas: true,
      pagosCobrados: true,
    },
  });

  return c.json(cortes);
});
