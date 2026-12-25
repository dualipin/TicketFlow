import { describe, expect, it } from "bun:test";
import {
  abrirCorteSchema,
  addBitacoraSchema,
  cerrarCorteSchema,
  createProductoSchema,
  createTicketSchema,
  createUsuarioSchema,
  createVentaSchema,
  loginPinSchema,
  registerPagoSchema,
  updateTicketCostoSchema,
  updateTicketEstadoSchema,
  updateUsuarioSchema,
} from "./index.ts";

describe("@ticketflow/shared Zod schemas", () => {
  describe("auth schemas", () => {
    it("loginPinSchema fails when usuarioId is missing with message containing usuarioId", () => {
      const res = loginPinSchema.safeParse({ pin: "1234" });
      expect(res.success).toBe(false);
      if (!res.success) {
        const messages = res.error.issues.map((i) => i.message).join(" ");
        expect(messages).toContain("usuarioId");
      }
    });

    it("loginPinSchema accepts exact 4-digit string or numeric pin and trims it", () => {
      const res = loginPinSchema.safeParse({ usuarioId: 3, pin: " 2222 " });
      expect(res.success).toBe(true);
      if (res.success) {
        expect(res.data.usuarioId).toBe(3);
        expect(res.data.pin).toBe("2222");
      }
    });

    it("loginPinSchema rejects non-4-digit or non-numeric pins", () => {
      expect(loginPinSchema.safeParse({ usuarioId: 1, pin: "123" }).success).toBe(false);
      expect(loginPinSchema.safeParse({ usuarioId: 1, pin: "123456" }).success).toBe(false);
      expect(loginPinSchema.safeParse({ usuarioId: 1, pin: "12ab" }).success).toBe(false);
    });

    it("createUsuarioSchema requires nombre and exact 4-digit numeric pin", () => {
      expect(
        createUsuarioSchema.safeParse({ nombre: "Ana", rol: "MOSTRADOR", pin: "4321" }).success
      ).toBe(true);
      expect(
        createUsuarioSchema.safeParse({ nombre: "Ana", rol: "ADMIN", pin: "123456" }).success
      ).toBe(false);
      expect(createUsuarioSchema.safeParse({ nombre: "Ana" }).success).toBe(false);
    });

    it("updateUsuarioSchema allows optional pin but enforces 4 digits when provided", () => {
      expect(updateUsuarioSchema.safeParse({ nombre: "Ana Actualizada" }).success).toBe(true);
      expect(updateUsuarioSchema.safeParse({ pin: "9876" }).success).toBe(true);
      expect(updateUsuarioSchema.safeParse({ pin: "12" }).success).toBe(false);
    });
  });

  describe("inventario schemas", () => {
    it("createProductoSchema transforms boolean esServicio to 0 | 1 and applies defaults", () => {
      const res = createProductoSchema.safeParse({
        nombre: "Diagnóstico General",
        categoriaId: 1,
        esServicio: true,
      });
      expect(res.success).toBe(true);
      if (res.success) {
        expect(res.data.esServicio).toBe(1);
      }
    });
  });

  describe("taller schemas", () => {
    it("createTicketSchema enforces clienteId or (nombreCliente and telefonoCliente), keeps tecnicoId optional, and strips usuarioId", () => {
      const missingClient = createTicketSchema.safeParse({
        dispositivo: "iPhone 13",
        falla: "No enciende",
      });
      expect(missingClient.success).toBe(false);

      const withInlineClient = createTicketSchema.safeParse({
        nombreCliente: "Juan Pérez",
        telefonoCliente: "5512345678",
        dispositivo: "iPhone 13",
        falla: "No enciende",
        tecnicoId: 2,
        usuarioId: 99,
      });
      expect(withInlineClient.success).toBe(true);
      if (withInlineClient.success) {
        expect(withInlineClient.data.tecnicoId).toBe(2);
        expect("usuarioId" in withInlineClient.data).toBe(false);
      }
    });

    it("updateTicketEstadoSchema normalizes lowercase estado to uppercase, strips usuarioId, and rejects invalid", () => {
      const valid = updateTicketEstadoSchema.safeParse({ estado: "listo", usuarioId: 99 });
      expect(valid.success).toBe(true);
      if (valid.success) {
        expect(valid.data.estado).toBe("LISTO");
        expect("usuarioId" in valid.data).toBe(false);
      }

      const invalid = updateTicketEstadoSchema.safeParse({ estado: "INVALIDO" });
      expect(invalid.success).toBe(false);
    });

    it("updateTicketCostoSchema, addBitacoraSchema, and registerPagoSchema do not require usuarioId and strip it", () => {
      const costo = updateTicketCostoSchema.safeParse({ costoTotal: 500, usuarioId: 99 });
      expect(costo.success).toBe(true);
      if (costo.success) {
        expect("usuarioId" in costo.data).toBe(false);
      }

      const bitacora = addBitacoraSchema.safeParse({ nota: "Pantalla revisada", usuarioId: 99 });
      expect(bitacora.success).toBe(true);
      if (bitacora.success) {
        expect("usuarioId" in bitacora.data).toBe(false);
      }

      const pago = registerPagoSchema.safeParse({ monto: 250, usuarioId: 99 });
      expect(pago.success).toBe(true);
      if (pago.success) {
        expect("usuarioId" in pago.data).toBe(false);
      }
    });
  });

  describe("pos & corte-caja schemas", () => {
    it("createVentaSchema requires non-empty items, does not require usuarioId, and allows MIXTO tender fields", () => {
      const emptyItems = createVentaSchema.safeParse({
        items: [],
      });
      expect(emptyItems.success).toBe(false);

      const mixto = createVentaSchema.safeParse({
        usuarioId: 99,
        metodoPago: "MIXTO",
        montoEfectivo: 100,
        montoTarjeta: 50,
        items: [{ variacionId: 1, cantidad: 1, precioUnit: 150 }],
      });
      expect(mixto.success).toBe(true);
      if (mixto.success) {
        expect("usuarioId" in mixto.data).toBe(false);
      }
    });

    it("abrirCorteSchema and cerrarCorteSchema validate required fields without usuarioId", () => {
      const abrirDefault = abrirCorteSchema.safeParse({});
      expect(abrirDefault.success).toBe(true);
      if (abrirDefault.success) {
        expect(abrirDefault.data.montoInicial).toBe(0);
      }

      const abrirConMonto = abrirCorteSchema.safeParse({ usuarioId: 99, montoInicial: 500 });
      expect(abrirConMonto.success).toBe(true);
      if (abrirConMonto.success) {
        expect(abrirConMonto.data.montoInicial).toBe(500);
        expect("usuarioId" in abrirConMonto.data).toBe(false);
      }

      expect(cerrarCorteSchema.safeParse({}).success).toBe(false);
      expect(cerrarCorteSchema.safeParse({ montoReal: 500 }).success).toBe(true);
    });
  });
});
