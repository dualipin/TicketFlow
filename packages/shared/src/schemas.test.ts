import { describe, expect, it } from "bun:test";
import {
  abrirCorteSchema,
  addBitacoraSchema,
  cerrarCorteSchema,
  createImpresoraSchema,
  createProductoSchema,
  createTicketSchema,
  createUsuarioSchema,
  createVentaSchema,
  discoverImpresorasRedQuerySchema,
  loginPinSchema,
  opcionesComprobanteSchema,
  opcionesEtiquetaSchema,
  printComprobanteVentaSchema,
  printEtiquetaPersonalizadaSchema,
  printEtiquetaTicketSchema,
  printEtiquetaVariacionSchema,
  registerPagoSchema,
  updateConfiguracionNegocioSchema,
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

  describe("impresion schemas", () => {
    it("accepts valid EPSON TM-T20III and Ribetec RT-420ME printer payloads with defaults", () => {
      const epson = createImpresoraSchema.safeParse({
        nombre: "Caja Principal",
        rol: "COMPROBANTES",
        modeloPerfil: "EPSON_TM_T20III",
        protocolo: "ESC_POS",
        transporte: "WINDOWS_SPOOLER",
        destino: "EPSON TM-T20III Receipt",
      });
      expect(epson.success).toBe(true);
      if (epson.success) {
        expect(epson.data.puertoTcp).toBe(9100);
        expect(epson.data.esPredeterminada).toBe(false);
        expect(epson.data.activa).toBe(true);
      }

      const ribetec = createImpresoraSchema.safeParse({
        nombre: "Etiquetas Taller",
        rol: "ETIQUETAS",
        modeloPerfil: "RIBETEC_RT420ME",
        protocolo: "ZPL",
        transporte: "TCP_RAW",
        destino: "192.168.1.50",
        puertoTcp: 9100,
        esPredeterminada: true,
        opciones: { anchoMm: 50, altoMm: 25 },
      });
      expect(ribetec.success).toBe(true);
    });

    it("rejects mismatched rol/protocolo/perfil, invalid anchoMm, and out-of-range TCP ports", () => {
      const mismatchProtocol = createImpresoraSchema.safeParse({
        nombre: "Inválida",
        rol: "COMPROBANTES",
        modeloPerfil: "EPSON_TM_T20III",
        protocolo: "ZPL",
        transporte: "TCP_RAW",
        destino: "192.168.1.50",
      });
      expect(mismatchProtocol.success).toBe(false);

      const mismatchProfile = createImpresoraSchema.safeParse({
        nombre: "Inválida Perfil",
        rol: "COMPROBANTES",
        modeloPerfil: "RIBETEC_RT420ME",
        protocolo: "ESC_POS",
        transporte: "TCP_RAW",
        destino: "192.168.1.50",
      });
      expect(mismatchProfile.success).toBe(false);

      const anchoExcedido = createImpresoraSchema.safeParse({
        nombre: "Etiquetas",
        rol: "ETIQUETAS",
        modeloPerfil: "RIBETEC_RT420ME",
        protocolo: "ZPL",
        transporte: "TCP_RAW",
        destino: "192.168.1.50",
        opciones: { anchoMm: 120 },
      });
      expect(anchoExcedido.success).toBe(false);

      const puertoInvalido = createImpresoraSchema.safeParse({
        nombre: "Etiquetas",
        rol: "ETIQUETAS",
        modeloPerfil: "RIBETEC_RT420ME",
        protocolo: "ZPL",
        transporte: "TCP_RAW",
        destino: "192.168.1.50",
        puertoTcp: 70000,
      });
      expect(puertoInvalido.success).toBe(false);
    });

    it("applies defaults for opcionesComprobanteSchema and opcionesEtiquetaSchema", () => {
      const comp = opcionesComprobanteSchema.parse({});
      expect(comp.anchoPapelMm).toBe(80);
      expect(comp.corteParcial).toBe(true);
      expect(comp.abrirCajonEfectivo).toBe(false);
      expect(comp.autoImprimirVenta).toBe(false);

      const etiq = opcionesEtiquetaSchema.parse({});
      expect(etiq.anchoMm).toBe(50);
      expect(etiq.altoMm).toBe(25);
      expect(etiq.dpi).toBe(203);
      expect(etiq.autoImprimirTicket).toBe(false);
    });

    it("validates updateConfiguracionNegocioSchema with and without 1-bit raster logo", () => {
      const sinLogo = updateConfiguracionNegocioSchema.safeParse({
        nombreComercial: "Taller Central",
        direccion: "  ",
        urlPortalPublico: "",
      });
      expect(sinLogo.success).toBe(true);
      if (sinLogo.success) {
        expect(sinLogo.data.direccion).toBeNull();
        expect(sinLogo.data.urlPortalPublico).toBeNull();
      }

      // 8x2 dots => (8/8)*2 = 2 bytes => "AP8=" en base64
      const conLogoValido = updateConfiguracionNegocioSchema.safeParse({
        nombreComercial: "Taller Central",
        logoRasterBase64: "AP8=",
        logoAnchoDots: 8,
        logoAltoDots: 2,
      });
      expect(conLogoValido.success).toBe(true);

      const conLogoIncompleto = updateConfiguracionNegocioSchema.safeParse({
        nombreComercial: "Taller Central",
        logoRasterBase64: "AP8=",
      });
      expect(conLogoIncompleto.success).toBe(false);

      const conAnchoNoMultiplo8 = updateConfiguracionNegocioSchema.safeParse({
        nombreComercial: "Taller Central",
        logoRasterBase64: "AP8=",
        logoAnchoDots: 10,
        logoAltoDots: 2,
      });
      expect(conAnchoNoMultiplo8.success).toBe(false);

      const conBytesInconsistentes = updateConfiguracionNegocioSchema.safeParse({
        nombreComercial: "Taller Central",
        logoRasterBase64: "AP8=",
        logoAnchoDots: 16,
        logoAltoDots: 2,
      });
      expect(conBytesInconsistentes.success).toBe(false);
    });

    it("validates print job schemas and enforces copy and line limits", () => {
      expect(printComprobanteVentaSchema.parse({}).copias).toBe(1);
      expect(printComprobanteVentaSchema.safeParse({ copias: 0 }).success).toBe(false);
      expect(printEtiquetaTicketSchema.parse({}).copias).toBe(1);
      expect(printEtiquetaVariacionSchema.parse({}).incluirPrecio).toBe(true);

      expect(
        printEtiquetaPersonalizadaSchema.safeParse({ qrContenido: "   " }).success
      ).toBe(false);
      expect(
        printEtiquetaPersonalizadaSchema.safeParse({
          qrContenido: "https://ticketflow.local",
          lineas: ["1", "2", "3", "4", "5", "6"],
        }).success
      ).toBe(false);
      expect(
        printEtiquetaPersonalizadaSchema.safeParse({
          qrContenido: "WIFI:S:Taller;T:WPA;P:1234;;",
          titulo: "Wi-Fi Clientes",
          lineas: ["Red: Taller"],
          copias: 2,
        }).success
      ).toBe(true);
    });

    it("validates discoverImpresorasRedQuerySchema with RFC1918 CIDRs and port bounds", () => {
      expect(discoverImpresorasRedQuerySchema.parse({})).toEqual({
        puerto: 9100,
        subred: undefined,
      });

      expect(
        discoverImpresorasRedQuerySchema.parse({ subred: "   ", puerto: "9101" })
      ).toEqual({
        puerto: 9101,
        subred: undefined,
      });

      for (const validCidr of [
        "192.168.1.0/24",
        "10.0.5.0/28",
        "172.16.10.0/24",
        "172.31.255.0/30",
      ]) {
        const res = discoverImpresorasRedQuerySchema.safeParse({ subred: validCidr });
        expect(res.success).toBe(true);
      }

      for (const invalidCidr of [
        "8.8.8.0/24",
        "172.32.0.0/24",
        "172.15.0.0/24",
        "127.0.0.0/24",
        "169.254.1.0/24",
        "192.168.0.0/16",
        "192.168.1.0/31",
        "192.168.1.1/32",
        "192.168.1.0",
        "abc/24",
      ]) {
        const res = discoverImpresorasRedQuerySchema.safeParse({ subred: invalidCidr });
        expect(res.success).toBe(false);
      }

      expect(discoverImpresorasRedQuerySchema.safeParse({ puerto: 0 }).success).toBe(false);
      expect(discoverImpresorasRedQuerySchema.safeParse({ puerto: 65536 }).success).toBe(false);
    });
  });
});
