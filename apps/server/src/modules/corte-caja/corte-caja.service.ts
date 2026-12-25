import { eq } from "drizzle-orm";
import { CorteCaja, Usuario, db } from "@ticketflow/db";
import type { AbrirCorteParsed, CerrarCorteParsed } from "@ticketflow/shared";
import { BadRequestError, ConflictError, NotFoundError } from "../../lib/errors.ts";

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

export const corteCajaService = {
  async getActivo() {
    const corte = await db.query.CorteCaja.findFirst({
      where: { estado: "ABIERTO" },
      with: {
        usuario: { columns: { pin: false } },
        ventas: true,
        pagosCobrados: true,
      },
    });

    if (!corte) {
      return { activo: false, corte: null };
    }

    const ventasEfectivo = corte.ventas.reduce(
      (acc, v) => acc + calcularMontoEfectivoVenta(v),
      0
    );

    const pagosEfectivo = corte.pagosCobrados
      .filter((p) => p.metodoPago === "EFECTIVO")
      .reduce((acc, p) => acc + (p.monto || 0), 0);

    const totalCalculado = corte.montoInicial + ventasEfectivo + pagosEfectivo;

    return {
      activo: true,
      corte: {
        ...corte,
        ventasEfectivo,
        pagosEfectivo,
        montoCalculado: totalCalculado,
      },
    };
  },

  async abrir(input: AbrirCorteParsed, usuarioId: number) {
    const [activo] = await db
      .select()
      .from(CorteCaja)
      .where(eq(CorteCaja.estado, "ABIERTO"))
      .limit(1);
    if (activo) {
      throw new ConflictError(
        "Ya existe un corte de caja abierto. Ciérrelo antes de abrir uno nuevo.",
        { corte: activo }
      );
    }

    const [usuario] = await db
      .select({ id: Usuario.id })
      .from(Usuario)
      .where(eq(Usuario.id, usuarioId))
      .limit(1);
    if (!usuario) {
      throw new NotFoundError("Usuario no encontrado");
    }

    const montoInicial = Math.max(0, input.montoInicial ?? 0);

    const [corte] = await db
      .insert(CorteCaja)
      .values({
        usuarioId,
        montoInicial,
        montoCalculado: montoInicial,
        estado: "ABIERTO",
        notas: input.notas ?? null,
      })
      .returning();

    return corte;
  },

  async cerrar(id: number, input: CerrarCorteParsed) {
    const corte = await db.query.CorteCaja.findFirst({
      where: { id },
      with: {
        ventas: true,
        pagosCobrados: true,
      },
    });

    if (!corte) {
      throw new NotFoundError("Corte no encontrado");
    }
    if (corte.estado === "CERRADO") {
      throw new BadRequestError("El corte ya fue cerrado previamente");
    }

    const ventasEfectivo = corte.ventas.reduce(
      (acc, v) => acc + calcularMontoEfectivoVenta(v),
      0
    );

    const pagosEfectivo = corte.pagosCobrados
      .filter((p) => p.metodoPago === "EFECTIVO")
      .reduce((acc, p) => acc + (p.monto || 0), 0);

    const montoCalculado = corte.montoInicial + ventasEfectivo + pagosEfectivo;
    const diferencia = input.montoReal - montoCalculado;

    const [cerrado] = await db
      .update(CorteCaja)
      .set({
        estado: "CERRADO",
        fechaCierre: new Date().toISOString(),
        montoCalculado,
        montoReal: input.montoReal,
        diferencia,
        notas: input.notas ?? corte.notas,
      })
      .where(eq(CorteCaja.id, id))
      .returning();

    return {
      mensaje: "Corte de caja cerrado exitosamente",
      resumen: {
        id: cerrado.id,
        montoInicial: cerrado.montoInicial,
        ventasEfectivo,
        pagosEfectivo,
        montoCalculado,
        montoReal: input.montoReal,
        diferencia,
        resultado:
          diferencia === 0
            ? "Cuadrado exacto"
            : diferencia > 0
              ? `Sobrante de $${diferencia.toFixed(2)}`
              : `Faltante de $${Math.abs(diferencia).toFixed(2)}`,
      },
      corte: cerrado,
    };
  },

  async list() {
    return await db.query.CorteCaja.findMany({
      with: {
        usuario: { columns: { pin: false } },
        ventas: true,
        pagosCobrados: true,
      },
    });
  },
};
