import { eq } from "drizzle-orm";
import { CorteCaja, Usuario, db } from "@ticketflow/db";
import {
  resumirCorteCaja,
  roundMoney,
  type AbrirCorteParsed,
  type CerrarCorteParsed,
  type PagoTicketLike,
  type VentaPagoLike,
} from "@ticketflow/shared";
import { BadRequestError, ConflictError, NotFoundError } from "../../lib/errors.ts";

function enrichCorte<
  T extends {
    estado: string;
    montoInicial: number;
    montoCalculado: number;
    ventas: readonly VentaPagoLike[];
    pagosCobrados: readonly PagoTicketLike[];
  },
>(corte: T) {
  const resumen = resumirCorteCaja({
    montoInicial: corte.montoInicial,
    ventas: corte.ventas,
    pagosCobrados: corte.pagosCobrados,
  });

  return {
    ...corte,
    ventasEfectivo: resumen.ventasEfectivo,
    pagosEfectivo: resumen.pagosEfectivo,
    ventasTarjeta: resumen.ventasTarjeta,
    ventasTransferencia: resumen.ventasTransferencia,
    montoCalculado:
      corte.estado === "ABIERTO" ? resumen.montoCalculado : corte.montoCalculado,
  };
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

    return {
      activo: true,
      corte: enrichCorte(corte),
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

    return {
      ...corte,
      ventasEfectivo: 0,
      pagosEfectivo: 0,
      ventasTarjeta: 0,
      ventasTransferencia: 0,
    };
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

    const resumenFinanciero = resumirCorteCaja({
      montoInicial: corte.montoInicial,
      ventas: corte.ventas,
      pagosCobrados: corte.pagosCobrados,
    });

    const montoCalculado = resumenFinanciero.montoCalculado;
    const diferencia = roundMoney(input.montoReal - montoCalculado);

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
        ventasEfectivo: resumenFinanciero.ventasEfectivo,
        pagosEfectivo: resumenFinanciero.pagosEfectivo,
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
      corte: {
        ...cerrado,
        ventasEfectivo: resumenFinanciero.ventasEfectivo,
        pagosEfectivo: resumenFinanciero.pagosEfectivo,
        ventasTarjeta: resumenFinanciero.ventasTarjeta,
        ventasTransferencia: resumenFinanciero.ventasTransferencia,
      },
    };
  },

  async list() {
    const cortes = await db.query.CorteCaja.findMany({
      with: {
        usuario: { columns: { pin: false } },
        ventas: true,
        pagosCobrados: true,
      },
    });

    return cortes.map(enrichCorte);
  },
};
