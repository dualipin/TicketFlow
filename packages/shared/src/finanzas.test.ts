import { describe, expect, it } from "bun:test";
import {
  desglosarPagoVenta,
  resumirCorteCaja,
  resumirVentasPorMetodo,
  roundMoney,
  validarPagoVenta,
} from "./finanzas.ts";

describe("finanzas (módulo financiero compartido)", () => {
  describe("roundMoney", () => {
    it("redondea a 2 decimales y maneja no finitos", () => {
      expect(roundMoney(10.005)).toBe(10.01);
      expect(roundMoney(0.1 + 0.2)).toBe(0.3);
      expect(roundMoney(Number.NaN)).toBe(0);
      expect(roundMoney(Number.POSITIVE_INFINITY)).toBe(0);
    });
  });

  describe("validarPagoVenta", () => {
    it("normaliza EFECTIVO, TARJETA y TRANSFERENCIA", () => {
      expect(validarPagoVenta({ metodoPago: "EFECTIVO", total: 250.5 })).toEqual({
        ok: true,
        montoEfectivo: 250.5,
        montoTarjeta: 0,
      });
      expect(validarPagoVenta({ metodoPago: "TARJETA", total: 199.99 })).toEqual({
        ok: true,
        montoEfectivo: 0,
        montoTarjeta: 199.99,
      });
      expect(validarPagoVenta({ metodoPago: "TRANSFERENCIA", total: 500 })).toEqual({
        ok: true,
        montoEfectivo: 0,
        montoTarjeta: 0,
      });
    });

    it("acepta MIXTO dentro de la tolerancia de 0.01", () => {
      const res = validarPagoVenta({
        metodoPago: "MIXTO",
        total: 100,
        montoEfectivo: 33.33,
        montoTarjeta: 66.67,
      });
      expect(res).toEqual({
        ok: true,
        montoEfectivo: 33.33,
        montoTarjeta: 66.67,
      });

      const tol = validarPagoVenta({
        metodoPago: "MIXTO",
        total: 100,
        montoEfectivo: 40,
        montoTarjeta: 60.009,
      });
      expect(tol.ok).toBe(true);
    });

    it("rechaza MIXTO faltante, negativo o descuadrado", () => {
      expect(
        validarPagoVenta({ metodoPago: "MIXTO", total: 100 }).ok
      ).toBe(false);
      expect(
        validarPagoVenta({
          metodoPago: "MIXTO",
          total: 100,
          montoEfectivo: -10,
          montoTarjeta: 110,
        }).ok
      ).toBe(false);
      const mismatch = validarPagoVenta({
        metodoPago: "MIXTO",
        total: 100,
        montoEfectivo: 40,
        montoTarjeta: 50,
      });
      expect(mismatch.ok).toBe(false);
      if (!mismatch.ok) {
        expect(mismatch.error).toContain("no coincide con el total");
      }
    });
  });

  describe("desglosarPagoVenta", () => {
    it("desglosa ventas simples y mixtas sin depender de notas", () => {
      expect(
        desglosarPagoVenta({ total: 300, metodoPago: "EFECTIVO", montoEfectivo: 0, montoTarjeta: 0 })
      ).toEqual({ efectivo: 300, tarjeta: 0, transferencia: 0 });

      expect(
        desglosarPagoVenta({ total: 450, metodoPago: "TARJETA" })
      ).toEqual({ efectivo: 0, tarjeta: 450, transferencia: 0 });

      expect(
        desglosarPagoVenta({ total: 600, metodoPago: "TRANSFERENCIA" })
      ).toEqual({ efectivo: 0, tarjeta: 0, transferencia: 600 });

      expect(
        desglosarPagoVenta({
          total: 350,
          metodoPago: "MIXTO",
          montoEfectivo: 150,
          montoTarjeta: 200,
        })
      ).toEqual({ efectivo: 150, tarjeta: 200, transferencia: 0 });

      expect(
        desglosarPagoVenta({
          total: 350,
          metodoPago: "MIXTO",
          montoEfectivo: null,
          montoTarjeta: null,
        })
      ).toEqual({ efectivo: 0, tarjeta: 0, transferencia: 0 });
    });
  });

  describe("resumirCorteCaja", () => {
    it("consolida ventas mixtas y pagos de taller en efectivo", () => {
      const resumen = resumirCorteCaja({
        montoInicial: 500,
        ventas: [
          { total: 200, metodoPago: "EFECTIVO", montoEfectivo: 200, montoTarjeta: 0 },
          { total: 300, metodoPago: "TARJETA", montoEfectivo: 0, montoTarjeta: 300 },
          { total: 100, metodoPago: "TRANSFERENCIA", montoEfectivo: 0, montoTarjeta: 0 },
          { total: 350, metodoPago: "MIXTO", montoEfectivo: 150, montoTarjeta: 200 },
        ],
        pagosCobrados: [
          { monto: 250, metodoPago: "EFECTIVO" },
          { monto: 400, metodoPago: "TARJETA" },
        ],
      });

      expect(resumen).toEqual({
        ventasEfectivo: 350,
        ventasTarjeta: 500,
        ventasTransferencia: 100,
        ventasTotal: 950,
        pagosEfectivo: 250,
        pagosOtros: 400,
        montoCalculado: 1100,
      });
    });
  });

  describe("resumirVentasPorMetodo", () => {
    it("reparte correctamente las ventas MIXTO entre efectivo y electrónico", () => {
      const resumen = resumirVentasPorMetodo([
        { total: 200, metodoPago: "EFECTIVO", montoEfectivo: 200, montoTarjeta: 0 },
        { total: 350, metodoPago: "MIXTO", montoEfectivo: 150, montoTarjeta: 200 },
        { total: 100, metodoPago: "TRANSFERENCIA", montoEfectivo: 0, montoTarjeta: 0 },
      ]);

      expect(resumen).toEqual({
        totalVendido: 650,
        totalEfectivo: 350,
        totalTarjeta: 200,
        totalTransferencia: 100,
        totalElectronico: 300,
      });
      expect(resumen.totalEfectivo + resumen.totalElectronico).toBe(resumen.totalVendido);
    });
  });
});
