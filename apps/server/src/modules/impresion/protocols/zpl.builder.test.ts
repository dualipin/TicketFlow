import { describe, expect, test } from "bun:test";
import {
  buildCustomLabelZpl,
  buildTestLabelZpl,
  buildTicketLabelZpl,
  buildVariacionLabelZpl,
  encodeZpl,
  mmToDots,
  sanitizeZplQrPayload,
  sanitizeZplText,
} from "./zpl.builder.ts";

describe("ZplBuilder (Ribetec RT-420ME)", () => {
  test("mmToDots convierte dimensiones con precisión para 203 y 300 DPI", () => {
    expect(mmToDots(50, 203)).toBe(400);
    expect(mmToDots(25, 203)).toBe(200);
    expect(mmToDots(104, 203)).toBe(831);
    expect(mmToDots(50, 300)).toBe(591);
  });

  test("buildTicketLabelZpl usa preset 50x25mm (400x200 dots), ^CI28 y acentos UTF-8", () => {
    const zpl = buildTicketLabelZpl({
      folio: "TK-0042",
      clienteNombre: "Ana Pérez",
      dispositivo: "MacBook Air M1",
      fecha: new Date("2026-12-27T12:00:00Z"),
    });

    expect(zpl.startsWith("^XA\n^CI28\n")).toBe(true);
    expect(zpl).toContain("^PW400");
    expect(zpl).toContain("^LL200");
    expect(zpl).toContain("^LH0,0");
    expect(zpl).toContain("^BQN,2,4^FDQA,TK-0042^FS");
    expect(zpl).toContain("^FDTK-0042^FS");
    expect(zpl).toContain("Cli: Ana Pérez");
    expect(zpl).toContain("MacBook Air M1");
    expect(zpl).toContain("^PQ1");
    expect(zpl.trimEnd().endsWith("^XZ")).toBe(true);

    // URL larga ajusta magnificación del QR para no invadir el texto
    const zplUrl = buildTicketLabelZpl({
      folio: "TK-0042",
      clienteNombre: "Ana Pérez",
      dispositivo: "iPhone 15 Pro",
      fecha: "2026-12-27T12:00:00Z",
      qrPayload: "https://portal.ticketflow.mx/seguimiento/TK-0042-ABCDEF1234567890",
      copias: 2,
    });
    expect(zplUrl).toContain("^BQN,2,3^FDQA,https://portal.ticketflow.mx/seguimiento/TK-0042-ABCDEF1234567890^FS");
    expect(zplUrl).toContain("^PQ2");
  });

  test("buildVariacionLabelZpl incluye SKU exacto en QR, respeta incluirPrecio y copias", () => {
    const withPrice = buildVariacionLabelZpl({
      productoNombre: "Pantalla OLED iPhone 14",
      variacionNombre: "Original Pull",
      sku: "SCR-IP14-ORIG",
      precioBase: 2450.5,
      incluirPrecio: true,
      copias: 5,
    });

    expect(withPrice).toContain("^BQN,2,4^FDQA,SCR-IP14-ORIG^FS");
    expect(withPrice).toContain("SKU: SCR-IP14-ORIG");
    expect(withPrice).toContain("$2450.50");
    expect(withPrice).toContain("^PQ5");

    const withoutPrice = buildVariacionLabelZpl({
      productoNombre: "Batería Samsung S23",
      variacionNombre: "Genérica Alta Capacidad",
      sku: "BAT-S23-ALT",
      precioBase: 690,
      incluirPrecio: false,
      copias: 1,
    });

    expect(withoutPrice).toContain("^BQN,2,4^FDQA,BAT-S23-ALT^FS");
    expect(withoutPrice).not.toContain("$690.00");
  });

  test("buildCustomLabelZpl soporta título, 5 líneas no vacías y dimensiones personalizadas", () => {
    const zpl = buildCustomLabelZpl({
      qrContenido: "WIFI:T:WPA;S:TicketFlow;P:Taller2026;;",
      titulo: "Red Wi-Fi Taller",
      lineas: ["Línea 1", "   ", "Línea 2", "Línea 3", "Línea 4", "Línea 5"],
      anchoMm: 80,
      altoMm: 40,
      dpi: 203,
      copias: 3,
    });

    expect(zpl).toContain("^PW639");
    expect(zpl).toContain("^LL320");
    expect(zpl).toContain("Red Wi-Fi Taller");
    expect(zpl).toContain("Línea 1");
    expect(zpl).toContain("Línea 5");
    expect(zpl).toContain("^PQ3");
    expect(zpl).toContain("^BQN,2,");
  });

  test("sanitización anti-inyección elimina ^, ~ y caracteres de control en texto y QR", () => {
    const malicious = "Hola^XZ^XA~JA\r\nmalicioso\u0007";
    expect(sanitizeZplText(malicious)).toBe("HolaXZXAJA malicioso");
    expect(sanitizeZplQrPayload(malicious)).toBe("HolaXZXAJA\r\nmalicioso".replace(/[\r\n]/g, ""));

    const zpl = buildCustomLabelZpl({
      qrContenido: "QR^XZ^XA~JA",
      titulo: "Titulo^XZ",
      lineas: ["Linea~JA\r\ninject^FS"],
    });

    const xaMatches = zpl.match(/\^XA/g) ?? [];
    const xzMatches = zpl.match(/\^XZ/g) ?? [];
    expect(xaMatches.length).toBe(1);
    expect(xzMatches.length).toBe(1);
    expect(zpl).not.toContain("~JA");
  });

  test("buildTestLabelZpl y encodeZpl producen bytes UTF-8 válidos con acentos", () => {
    const zpl = buildTestLabelZpl({
      impresoraNombre: "Ribetec Mostrador",
      anchoMm: 50,
      altoMm: 25,
      dpi: 203,
    });

    expect(zpl).toContain("TicketFlow ZPL");
    expect(zpl).toContain("Ribetec Mostrador");
    expect(zpl).toContain("50x25mm 203DPI");
    expect(zpl).toContain("UTF-8: áéíóú ñ Ñ $123");

    const bytes = encodeZpl(zpl);
    expect(new TextDecoder("utf-8").decode(bytes)).toBe(zpl);
  });
});
