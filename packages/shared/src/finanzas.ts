import type { MetodoPagoVenta } from "./common.ts";

export interface VentaPagoLike {
  total: number;
  metodoPago: MetodoPagoVenta | string;
  montoEfectivo?: number | null;
  montoTarjeta?: number | null;
}

export interface PagoTicketLike {
  monto: number;
  metodoPago: string;
}

export interface DesglosePagoVenta {
  efectivo: number;
  tarjeta: number;
  transferencia: number;
}

export interface ValidarPagoVentaInput {
  metodoPago: MetodoPagoVenta;
  total: number;
  montoEfectivo?: number;
  montoTarjeta?: number;
}

export type ResultadoValidacionPagoVenta =
  | { ok: true; montoEfectivo: number; montoTarjeta: number }
  | { ok: false; error: string };

export interface ResumenFinancieroCorte {
  ventasEfectivo: number;
  ventasTarjeta: number;
  ventasTransferencia: number;
  ventasTotal: number;
  pagosEfectivo: number;
  pagosOtros: number;
  montoCalculado: number;
}

export interface ResumenVentasPorMetodo {
  totalVendido: number;
  totalEfectivo: number;
  totalTarjeta: number;
  totalTransferencia: number;
  totalElectronico: number;
}

/**
 * Redondea una cifra monetaria a 2 decimales evitando artefactos de punto flotante.
 */
export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

function isValidNonNegativeAmount(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

/**
 * Valida y normaliza los montos de efectivo y tarjeta para una Venta según su método de pago.
 */
export function validarPagoVenta(
  input: ValidarPagoVentaInput
): ResultadoValidacionPagoVenta {
  const total = roundMoney(input.total);

  if (input.metodoPago === "EFECTIVO") {
    return { ok: true, montoEfectivo: total, montoTarjeta: 0 };
  }

  if (input.metodoPago === "TARJETA") {
    return { ok: true, montoEfectivo: 0, montoTarjeta: total };
  }

  if (input.metodoPago === "TRANSFERENCIA") {
    return { ok: true, montoEfectivo: 0, montoTarjeta: 0 };
  }

  if (input.metodoPago === "MIXTO") {
    const montoEfectivo =
      input.montoEfectivo !== undefined ? input.montoEfectivo : Number.NaN;
    const montoTarjeta =
      input.montoTarjeta !== undefined ? input.montoTarjeta : Number.NaN;

    if (
      !isValidNonNegativeAmount(montoEfectivo) ||
      !isValidNonNegativeAmount(montoTarjeta)
    ) {
      return {
        ok: false,
        error:
          "Para pagos mixtos se requiere especificar montoEfectivo y montoTarjeta válidos (>= 0)",
      };
    }

    if (Math.abs(montoEfectivo + montoTarjeta - total) > 0.01) {
      return {
        ok: false,
        error: `La suma de pago mixto (Efectivo: $${montoEfectivo.toFixed(2)} + Tarjeta: $${montoTarjeta.toFixed(2)} = $${(montoEfectivo + montoTarjeta).toFixed(2)}) no coincide con el total ($${total.toFixed(2)})`,
      };
    }

    return {
      ok: true,
      montoEfectivo: roundMoney(montoEfectivo),
      montoTarjeta: roundMoney(montoTarjeta),
    };
  }

  return {
    ok: false,
    error: `Método de pago no soportado: ${String(input.metodoPago)}`,
  };
}

/**
 * Desglosa el aporte de una Venta por método de pago leyendo columnas explícitas.
 */
export function desglosarPagoVenta(venta: VentaPagoLike): DesglosePagoVenta {
  const total = roundMoney(venta.total || 0);

  switch (venta.metodoPago) {
    case "EFECTIVO":
      return { efectivo: total, tarjeta: 0, transferencia: 0 };
    case "TARJETA":
      return { efectivo: 0, tarjeta: total, transferencia: 0 };
    case "TRANSFERENCIA":
      return { efectivo: 0, tarjeta: 0, transferencia: total };
    case "MIXTO":
      return {
        efectivo: isValidNonNegativeAmount(venta.montoEfectivo)
          ? roundMoney(venta.montoEfectivo)
          : 0,
        tarjeta: isValidNonNegativeAmount(venta.montoTarjeta)
          ? roundMoney(venta.montoTarjeta)
          : 0,
        transferencia: 0,
      };
    default:
      return { efectivo: 0, tarjeta: 0, transferencia: 0 };
  }
}

/**
 * Calcula el resumen financiero completo de un Corte de Caja (activo, historial o cierre).
 */
export function resumirCorteCaja(params: {
  montoInicial: number;
  ventas: readonly VentaPagoLike[];
  pagosCobrados: readonly PagoTicketLike[];
}): ResumenFinancieroCorte {
  let ventasEfectivo = 0;
  let ventasTarjeta = 0;
  let ventasTransferencia = 0;
  let ventasTotal = 0;

  for (const venta of params.ventas) {
    const desglose = desglosarPagoVenta(venta);
    ventasEfectivo += desglose.efectivo;
    ventasTarjeta += desglose.tarjeta;
    ventasTransferencia += desglose.transferencia;
    ventasTotal += venta.total || 0;
  }

  let pagosEfectivo = 0;
  let pagosOtros = 0;

  for (const pago of params.pagosCobrados) {
    const monto = pago.monto || 0;
    if (pago.metodoPago === "EFECTIVO") {
      pagosEfectivo += monto;
    } else {
      pagosOtros += monto;
    }
  }

  const ventasEf = roundMoney(ventasEfectivo);
  const pagosEf = roundMoney(pagosEfectivo);

  return {
    ventasEfectivo: ventasEf,
    ventasTarjeta: roundMoney(ventasTarjeta),
    ventasTransferencia: roundMoney(ventasTransferencia),
    ventasTotal: roundMoney(ventasTotal),
    pagosEfectivo: pagosEf,
    pagosOtros: roundMoney(pagosOtros),
    montoCalculado: roundMoney((params.montoInicial || 0) + ventasEf + pagosEf),
  };
}

/**
 * Agrupa totales vendidos por método de pago (dividiendo correctamente cada Pago Mixto).
 */
export function resumirVentasPorMetodo(
  ventas: readonly VentaPagoLike[]
): ResumenVentasPorMetodo {
  let totalVendido = 0;
  let totalEfectivo = 0;
  let totalTarjeta = 0;
  let totalTransferencia = 0;

  for (const venta of ventas) {
    const desglose = desglosarPagoVenta(venta);
    totalVendido += venta.total || 0;
    totalEfectivo += desglose.efectivo;
    totalTarjeta += desglose.tarjeta;
    totalTransferencia += desglose.transferencia;
  }

  const tarjetaRounded = roundMoney(totalTarjeta);
  const transferenciaRounded = roundMoney(totalTransferencia);

  return {
    totalVendido: roundMoney(totalVendido),
    totalEfectivo: roundMoney(totalEfectivo),
    totalTarjeta: tarjetaRounded,
    totalTransferencia: transferenciaRounded,
    totalElectronico: roundMoney(tarjetaRounded + transferenciaRounded),
  };
}
