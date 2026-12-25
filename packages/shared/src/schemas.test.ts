import { describe, expect, it } from "bun:test";
import {
  abrirCorteSchema,
  cerrarCorteSchema,
  createProductoSchema,
  createTicketSchema,
  createUsuarioSchema,
  createVentaSchema,
  loginPinSchema,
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
    it("createTicketSchema enforces clienteId or (nombreCliente and telefonoCliente)", () => {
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
      });
      expect(withInlineClient.success).toBe(true);
    });

    it("updateTicketEstadoSchema normalizes lowercase estado to uppercase and rejects invalid", () => {
      const valid = updateTicketEstadoSchema.safeParse({ estado: "listo" });
      expect(valid.success).toBe(true);
      if (valid.success) {
        expect(valid.data.estado).toBe("LISTO");
      }

      const invalid = updateTicketEstadoSchema.safeParse({ estado: "INVALIDO" });
      expect(invalid.success).toBe(false);
    });
  });

  describe("pos & corte-caja schemas", () => {
    it("createVentaSchema requires non-empty items and allows MIXTO tender fields", () => {
      const emptyItems = createVentaSchema.safeParse({
        usuarioId: 1,
        items: [],
      });
      expect(emptyItems.success).toBe(false);

      const mixto = createVentaSchema.safeParse({
        usuarioId: 1,
        metodoPago: "MIXTO",
        montoEfectivo: 100,
        montoTarjeta: 50,
        items: [{ variacionId: 1, cantidad: 1, precioUnit: 150 }],
      });
      expect(mixto.success).toBe(true);
    });

    it("abrirCorteSchema and cerrarCorteSchema validate required fields", () => {
      expect(abrirCorteSchema.safeParse({ montoInicial: 100 }).success).toBe(false);
      expect(abrirCorteSchema.safeParse({ usuarioId: 1, montoInicial: 500 }).success).toBe(true);

      expect(cerrarCorteSchema.safeParse({}).success).toBe(false);
      expect(cerrarCorteSchema.safeParse({ montoReal: 500 }).success).toBe(true);
    });
  });
});
