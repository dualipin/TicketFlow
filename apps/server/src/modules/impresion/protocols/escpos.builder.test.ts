import { describe, expect, test } from "bun:test";
import {
  ESC_POS_COMMANDS,
  buildCashDrawerPulseEscPos,
  buildTestReceiptEscPos,
  buildVentaReceiptEscPos,
  encodeCp858,
  encodeRasterLogoEscPos,
  formatKeyValueLine,
  wrapReceiptText,
} from "./escpos.builder.ts";

function countSubsequence(haystack: Uint8Array, needle: readonly number[] | Uint8Array): number {
  let count = 0;
  for (let i = 0; i <= haystack.length - needle.length; i += 1) {
    let matched = true;
    for (let j = 0; j < needle.length; j += 1) {
      if (haystack[i + j] !== needle[j]) {
        matched = false;
        break;
      }
    }
    if (matched) {
      count += 1;
      i += needle.length - 1;
    }
  }
  return count;
}

function startsWithBytes(haystack: Uint8Array, prefix: readonly number[]): boolean {
  if (haystack.length < prefix.length) return false;
  for (let i = 0; i < prefix.length; i += 1) {
    if (haystack[i] !== prefix[i]) return false;
  }
  return true;
}

function extractTextLines(payload: Uint8Array): string[] {
  const bytes: number[] = [];
  for (let i = 0; i < payload.length; i += 1) {
    const b = payload[i]!;
    if (b === 0x1b) {
      const cmd = payload[i + 1];
      if (cmd === 0x40) {
        i += 1;
        continue;
      }
      if (cmd === 0x74 || cmd === 0x61 || cmd === 0x45) {
        i += 2;
        continue;
      }
      if (cmd === 0x70) {
        i += 4;
        continue;
      }
    }
    if (b === 0x1d) {
      const cmd = payload[i + 1];
      if (cmd === 0x21) {
        i += 2;
        continue;
      }
      if (cmd === 0x56) {
        i += 3;
        continue;
      }
      if (cmd === 0x76) {
        const xL = payload[i + 4] ?? 0;
        const xH = payload[i + 5] ?? 0;
        const yL = payload[i + 6] ?? 0;
        const yH = payload[i + 7] ?? 0;
        const xBytes = xL + (xH << 8);
        const yDots = yL + (yH << 8);
        i += 7 + xBytes * yDots;
        continue;
      }
    }
    bytes.push(b);
  }

  return Buffer.from(bytes)
    .toString("latin1")
    .split("\n")
    .filter((line) => line.length > 0);
}

const baseNegocio = {
  nombreComercial: "TicketFlow Reparaciones",
  direccion: "Av. Reforma 123, Col. Centro, Ciudad de México",
  telefono: "55 1234 5678",
  pieComprobante: "¡Gracias por su preferencia!",
};

const baseVenta = {
  id: 108,
  fecha: new Date("2026-12-27T18:30:00Z"),
  total: 1350.5,
  metodoPago: "EFECTIVO" as const,
  cajeroNombre: "María López",
  clienteNombre: "Carlos Núñez",
  detalles: [
    {
      productoNombre: "Mica de Cristal Templado Premium Ultra Resistente",
      variacionNombre: "iPhone 15 Pro",
      cantidad: 2,
      precioUnit: 175.25,
      subtotal: 350.5,
    },
    {
      productoNombre: "Servicio de Limpieza",
      variacionNombre: "Estándar",
      cantidad: 1,
      precioUnit: 1000,
      subtotal: 1000,
    },
  ],
};

describe("EscPosBuilder (EPSON TM-T20III)", () => {
  test("encodeCp858 mapea exactamente caracteres españoles y filtra secuencias de control", () => {
    expect(encodeCp858("áéíóúñÑ¿¡$")).toEqual(
      Uint8Array.from([0xa0, 0x82, 0xa1, 0xa2, 0xa3, 0xa4, 0xa5, 0xa8, 0xad, 0x24])
    );

    const sanitized = encodeCp858("Hola\x1b@\x1dV\x00Mundo");
    expect(sanitized).toEqual(encodeCp858("Hola@VMundo"));
  });

  test("wrapReceiptText y formatKeyValueLine respetan el ancho exacto de columnas", () => {
    const wrapped = wrapReceiptText("Supercalifragilistico nombre largo", 10);
    expect(wrapped.every((line) => line.length <= 10)).toBe(true);

    const kv = formatKeyValueLine("Producto muy largo de prueba", "$1,250.00", 20);
    expect(kv.length).toBe(20);
    expect(kv.endsWith("$1,250.00")).toBe(true);
  });

  test("buildVentaReceiptEscPos inicia con ESC @ + ESC t 19 y respeta 48 cols (80mm) y 35 cols (58mm)", () => {
    const receipt80 = buildVentaReceiptEscPos({
      venta: baseVenta,
      negocio: baseNegocio,
      anchoPapelMm: 80,
    });
    expect(
      startsWithBytes(receipt80, [
        ...ESC_POS_COMMANDS.INIT,
        ...ESC_POS_COMMANDS.CODEPAGE_CP858,
      ])
    ).toBe(true);
    const lines80 = extractTextLines(receipt80);
    expect(lines80.every((l) => l.length <= 48)).toBe(true);
    expect(lines80.some((l) => l.includes("=".repeat(48)))).toBe(true);

    const receipt58 = buildVentaReceiptEscPos({
      venta: baseVenta,
      negocio: baseNegocio,
      anchoPapelMm: 58,
    });
    const lines58 = extractTextLines(receipt58);
    expect(lines58.every((l) => l.length <= 35)).toBe(true);
    expect(lines58.some((l) => l.includes("=".repeat(35)))).toBe(true);
  });

  test("corteParcial y abrirCajon controlan GS V 66 3 y ESC p 0 25 250 (pulso único con copias > 1)", () => {
    const noCutNoDrawer = buildVentaReceiptEscPos({
      venta: baseVenta,
      negocio: baseNegocio,
      corteParcial: false,
      abrirCajon: false,
    });
    expect(countSubsequence(noCutNoDrawer, ESC_POS_COMMANDS.PARTIAL_CUT)).toBe(0);
    expect(countSubsequence(noCutNoDrawer, ESC_POS_COMMANDS.CASH_DRAWER_PULSE)).toBe(0);

    const twoCopiesWithDrawer = buildVentaReceiptEscPos({
      venta: baseVenta,
      negocio: baseNegocio,
      corteParcial: true,
      abrirCajon: true,
      copias: 2,
    });
    expect(countSubsequence(twoCopiesWithDrawer, ESC_POS_COMMANDS.PARTIAL_CUT)).toBe(2);
    expect(countSubsequence(twoCopiesWithDrawer, ESC_POS_COMMANDS.CASH_DRAWER_PULSE)).toBe(1);
  });

  test("encodeRasterLogoEscPos emite GS v 0 válido y descarta bitmaps con tamaño inconsistente", () => {
    // 16 dots de ancho (2 bytes) x 2 dots de alto = 4 bytes
    const bitmap = Uint8Array.from([0xaa, 0x55, 0xff, 0x00]);
    const validBase64 = Buffer.from(bitmap).toString("base64");

    const logoCmd = encodeRasterLogoEscPos(validBase64, 16, 2);
    expect(logoCmd).toEqual(
      Uint8Array.from([0x1d, 0x76, 0x30, 0x00, 0x02, 0x00, 0x02, 0x00, 0xaa, 0x55, 0xff, 0x00])
    );

    const receiptWithLogo = buildVentaReceiptEscPos({
      venta: baseVenta,
      negocio: {
        ...baseNegocio,
        logoRasterBase64: validBase64,
        logoAnchoDots: 16,
        logoAltoDots: 2,
      },
    });
    expect(countSubsequence(receiptWithLogo, logoCmd!)).toBe(1);

    // Dimensiones incompatibles -> retorna null y comprobante no lanza error
    expect(encodeRasterLogoEscPos(validBase64, 24, 2)).toBeNull();
    const receiptWithBadLogo = buildVentaReceiptEscPos({
      venta: baseVenta,
      negocio: {
        ...baseNegocio,
        logoRasterBase64: validBase64,
        logoAnchoDots: 24,
        logoAltoDots: 2,
      },
    });
    expect(countSubsequence(receiptWithBadLogo, [0x1d, 0x76, 0x30, 0x00])).toBe(0);
  });

  test("incluye desglose de efectivo con cambio y pago MIXTO", () => {
    const efectivoPayload = buildVentaReceiptEscPos({
      venta: baseVenta,
      negocio: baseNegocio,
      montoRecibido: 1500,
      cambio: 149.5,
    });
    const efectivoLines = extractTextLines(efectivoPayload);
    expect(efectivoLines.some((l) => l.includes("Recibido:") && l.includes("$1500.00"))).toBe(true);
    expect(efectivoLines.some((l) => l.includes("Cambio:") && l.includes("$149.50"))).toBe(true);

    const mixtoPayload = buildVentaReceiptEscPos({
      venta: {
        ...baseVenta,
        metodoPago: "MIXTO",
        montoEfectivo: 500,
        montoTarjeta: 850.5,
      },
      negocio: baseNegocio,
    });
    const mixtoLines = extractTextLines(mixtoPayload);
    expect(mixtoLines.some((l) => l.includes("MIXTO"))).toBe(true);
    expect(mixtoLines.some((l) => l.includes("Efectivo:") && l.includes("$500.00"))).toBe(true);
    expect(mixtoLines.some((l) => l.includes("Tarjeta:") && l.includes("$850.50"))).toBe(true);
  });

  test("buildCashDrawerPulseEscPos y buildTestReceiptEscPos generan salidas esperadas", () => {
    expect(buildCashDrawerPulseEscPos()).toEqual(
      Uint8Array.from([...ESC_POS_COMMANDS.INIT, ...ESC_POS_COMMANDS.CASH_DRAWER_PULSE])
    );

    const test80 = buildTestReceiptEscPos({
      impresoraNombre: "EPSON Mostrador",
      negocio: baseNegocio,
      anchoPapelMm: 80,
    });
    const test80Lines = extractTextLines(test80);
    expect(test80Lines.some((l) => l.includes("80 mm (48 cols)"))).toBe(true);
    expect(test80Lines.some((l) => l.length === 48 && l.startsWith("1234567890"))).toBe(true);

    const test58 = buildTestReceiptEscPos({
      impresoraNombre: "EPSON Barra",
      anchoPapelMm: 58,
    });
    const test58Lines = extractTextLines(test58);
    expect(test58Lines.some((l) => l.includes("58 mm (35 cols)"))).toBe(true);
    expect(test58Lines.some((l) => l.length === 35 && l.startsWith("1234567890"))).toBe(true);
  });
});
