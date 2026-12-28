import {
  PERFIL_CAPACIDADES,
  type AnchoPapelComprobante,
  type MetodoPagoVenta,
} from "@ticketflow/shared";

export const ESC_POS_COMMANDS = {
  INIT: [0x1b, 0x40] as const,
  CODEPAGE_CP858: [0x1b, 0x74, 0x13] as const,
  ALIGN_LEFT: [0x1b, 0x61, 0x00] as const,
  ALIGN_CENTER: [0x1b, 0x61, 0x01] as const,
  ALIGN_RIGHT: [0x1b, 0x61, 0x02] as const,
  BOLD_ON: [0x1b, 0x45, 0x01] as const,
  BOLD_OFF: [0x1b, 0x45, 0x00] as const,
  TEXT_NORMAL: [0x1d, 0x21, 0x00] as const,
  TEXT_DOUBLE_HEIGHT: [0x1d, 0x21, 0x01] as const,
  PARTIAL_CUT: [0x1d, 0x56, 0x42, 0x03] as const,
  CASH_DRAWER_PULSE: [0x1b, 0x70, 0x00, 0x19, 0xfa] as const,
} as const;

const CP858_MAP: Record<string, number> = {
  á: 0xa0,
  é: 0x82,
  í: 0xa1,
  ó: 0xa2,
  ú: 0xa3,
  Á: 0xb5,
  É: 0x90,
  Í: 0xd6,
  Ó: 0xe0,
  Ú: 0xe9,
  ü: 0x81,
  Ü: 0x9a,
  ñ: 0xa4,
  Ñ: 0xa5,
  "¿": 0xa8,
  "¡": 0xad,
  "°": 0xf8,
  "€": 0xd5,
  "¢": 0xbd,
  "£": 0x9c,
  "×": 0x9e,
  ç: 0x87,
  Ç: 0x80,
};

const TYPOGRAPHIC_REPLACEMENTS: Record<string, string> = {
  "\u201c": '"',
  "\u201d": '"',
  "\u2018": "'",
  "\u2019": "'",
  "\u2013": "-",
  "\u2014": "-",
  "\u00a0": " ",
};

export interface ReceiptNegocioData {
  nombreComercial: string;
  direccion?: string | null;
  telefono?: string | null;
  pieComprobante?: string | null;
  logoRasterBase64?: string | null;
  logoAnchoDots?: number | null;
  logoAltoDots?: number | null;
}

export interface ReceiptVentaDetalleData {
  productoNombre: string;
  variacionNombre?: string | null;
  cantidad: number;
  precioUnit: number;
  subtotal: number;
}

export interface ReceiptVentaData {
  id: number;
  fecha: Date | string;
  total: number;
  metodoPago: MetodoPagoVenta;
  cajeroNombre?: string | null;
  clienteNombre?: string | null;
  montoEfectivo?: number | null;
  montoTarjeta?: number | null;
  notas?: string | null;
  detalles: ReceiptVentaDetalleData[];
}

export interface VentaReceiptEscPosInput {
  venta: ReceiptVentaData;
  negocio: ReceiptNegocioData;
  anchoPapelMm?: AnchoPapelComprobante;
  corteParcial?: boolean;
  abrirCajon?: boolean;
  copias?: number;
  montoRecibido?: number;
  cambio?: number;
}

export interface TestReceiptEscPosInput {
  impresoraNombre: string;
  negocio?: ReceiptNegocioData | null;
  anchoPapelMm?: AnchoPapelComprobante;
  corteParcial?: boolean;
  abrirCajon?: boolean;
}

export function getColumnsForPaperWidth(anchoPapelMm: AnchoPapelComprobante): number {
  return PERFIL_CAPACIDADES.EPSON_TM_T20III.columnasPorAncho[anchoPapelMm];
}

export function encodeCp858(text: string): Uint8Array {
  const bytes: number[] = [];

  for (const rawChar of text) {
    const ch = TYPOGRAPHIC_REPLACEMENTS[rawChar] ?? rawChar;
    const code = ch.codePointAt(0);
    if (code === undefined) continue;

    if (code === 0x0a) {
      bytes.push(0x0a);
      continue;
    }

    // Omitir caracteres de control peligrosos para impedir inyección ESC/GS
    if (code < 0x20 || code === 0x7f) {
      continue;
    }

    if (code <= 0x7e) {
      bytes.push(code);
      continue;
    }

    const mapped = CP858_MAP[ch];
    if (mapped !== undefined) {
      bytes.push(mapped);
      continue;
    }

    const asciiFallback = ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (asciiFallback.length > 0) {
      let emitted = false;
      for (const fallbackChar of asciiFallback) {
        const fallbackCode = fallbackChar.codePointAt(0);
        if (fallbackCode !== undefined && fallbackCode >= 0x20 && fallbackCode <= 0x7e) {
          bytes.push(fallbackCode);
          emitted = true;
        }
      }
      if (emitted) continue;
    }

    bytes.push(0x3f); // '?'
  }

  return Uint8Array.from(bytes);
}

function sanitizeLineText(text: string): string {
  return text
    .replace(/[\r\n\t]+/g, " ")
    // biome-ignore lint/suspicious/noControlCharactersInRegex: strip ESC/GS control sequences from user text
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function wrapReceiptText(text: string, width: number): string[] {
  const safeWidth = Math.max(1, Math.floor(width));
  const cleaned = sanitizeLineText(text);
  if (!cleaned) return [];

  const words = cleaned.split(" ");
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if (word.length > safeWidth) {
      if (current) {
        lines.push(current);
        current = "";
      }
      for (let i = 0; i < word.length; i += safeWidth) {
        lines.push(word.slice(i, i + safeWidth));
      }
      continue;
    }

    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= safeWidth) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }

  if (current) {
    lines.push(current);
  }

  return lines;
}

export function formatKeyValueLine(left: string, right: string, width: number): string {
  const safeWidth = Math.max(2, Math.floor(width));
  const safeRight = sanitizeLineText(right);
  const safeLeft = sanitizeLineText(left);

  if (safeRight.length >= safeWidth) {
    return safeRight.slice(0, safeWidth);
  }

  const maxLeftLen = safeWidth - safeRight.length - 1;
  const truncatedLeft =
    safeLeft.length > maxLeftLen ? safeLeft.slice(0, Math.max(0, maxLeftLen)) : safeLeft;

  const spaces = safeWidth - truncatedLeft.length - safeRight.length;
  return `${truncatedLeft}${" ".repeat(Math.max(1, spaces))}${safeRight}`;
}

function getStrictBase64ByteLength(base64: string): number | null {
  const clean = base64.replace(/\s+/g, "");
  if (clean.length === 0 || clean.length % 4 !== 0) {
    return null;
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(clean)) {
    return null;
  }
  const padding = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  return (clean.length / 4) * 3 - padding;
}

export function encodeRasterLogoEscPos(
  logoRasterBase64: string,
  anchoDots: number,
  altoDots: number
): Uint8Array | null {
  if (
    !Number.isInteger(anchoDots) ||
    !Number.isInteger(altoDots) ||
    anchoDots < 8 ||
    anchoDots % 8 !== 0 ||
    altoDots < 1
  ) {
    return null;
  }

  const widthBytes = anchoDots / 8;
  const expectedLength = widthBytes * altoDots;
  const declaredByteLength = getStrictBase64ByteLength(logoRasterBase64);
  if (declaredByteLength === null || declaredByteLength !== expectedLength) {
    return null;
  }

  const clean = logoRasterBase64.replace(/\s+/g, "");
  const bitmap = Buffer.from(clean, "base64");
  if (bitmap.byteLength !== expectedLength) {
    return null;
  }

  const header = Uint8Array.from([
    0x1d,
    0x76,
    0x30,
    0x00,
    widthBytes & 0xff,
    (widthBytes >> 8) & 0xff,
    altoDots & 0xff,
    (altoDots >> 8) & 0xff,
  ]);

  const result = new Uint8Array(header.byteLength + bitmap.byteLength);
  result.set(header, 0);
  result.set(bitmap, header.byteLength);
  return result;
}

function formatMoney(amount: number): string {
  return `$${amount.toFixed(2)}`;
}

function formatDateTime(fecha: Date | string): string {
  const date = fecha instanceof Date ? fecha : new Date(fecha);
  if (Number.isNaN(date.getTime())) {
    return sanitizeLineText(String(fecha));
  }
  const dd = String(date.getDate()).padStart(2, "0");
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const yyyy = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, "0");
  const min = String(date.getMinutes()).padStart(2, "0");
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

class BinaryBuilder {
  private readonly chunks: Uint8Array[] = [];

  public raw(bytes: readonly number[] | Uint8Array): this {
    this.chunks.push(bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes));
    return this;
  }

  public line(text = ""): this {
    if (text.length > 0) {
      this.chunks.push(encodeCp858(text));
    }
    this.chunks.push(Uint8Array.from([0x0a]));
    return this;
  }

  public wrappedLines(text: string, width: number): this {
    for (const line of wrapReceiptText(text, width)) {
      this.line(line);
    }
    return this;
  }

  public feed(lines = 1): this {
    this.chunks.push(Uint8Array.from(Array<number>(lines).fill(0x0a)));
    return this;
  }

  public build(): Uint8Array {
    let totalLength = 0;
    for (const chunk of this.chunks) {
      totalLength += chunk.byteLength;
    }

    const out = new Uint8Array(totalLength);
    let offset = 0;
    for (const chunk of this.chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  }
}

function appendLogoAndHeader(
  builder: BinaryBuilder,
  negocio: ReceiptNegocioData | null | undefined,
  cols: number
): void {
  if (!negocio) return;

  if (
    negocio.logoRasterBase64 &&
    typeof negocio.logoAnchoDots === "number" &&
    typeof negocio.logoAltoDots === "number"
  ) {
    const logoBytes = encodeRasterLogoEscPos(
      negocio.logoRasterBase64,
      negocio.logoAnchoDots,
      negocio.logoAltoDots
    );
    if (logoBytes) {
      builder.raw(ESC_POS_COMMANDS.ALIGN_CENTER).raw(logoBytes).feed(1);
    }
  }

  builder
    .raw(ESC_POS_COMMANDS.ALIGN_CENTER)
    .raw(ESC_POS_COMMANDS.BOLD_ON)
    .raw(ESC_POS_COMMANDS.TEXT_DOUBLE_HEIGHT)
    .wrappedLines(negocio.nombreComercial, cols)
    .raw(ESC_POS_COMMANDS.TEXT_NORMAL)
    .raw(ESC_POS_COMMANDS.BOLD_OFF);

  if (negocio.direccion) {
    builder.wrappedLines(negocio.direccion, cols);
  }
  if (negocio.telefono) {
    builder.wrappedLines(`Tel: ${negocio.telefono}`, cols);
  }
}

export function buildVentaReceiptEscPos(input: VentaReceiptEscPosInput): Uint8Array {
  const anchoPapelMm: AnchoPapelComprobante = input.anchoPapelMm ?? 80;
  const cols = getColumnsForPaperWidth(anchoPapelMm);
  const corteParcial = input.corteParcial !== false;
  const abrirCajon = input.abrirCajon === true;
  const copias = Math.max(1, Math.trunc(input.copias ?? 1));
  const sepDouble = "=".repeat(cols);
  const sepSingle = "-".repeat(cols);
  const { venta, negocio } = input;

  const builder = new BinaryBuilder();

  for (let copia = 0; copia < copias; copia += 1) {
    builder.raw(ESC_POS_COMMANDS.INIT).raw(ESC_POS_COMMANDS.CODEPAGE_CP858);

    appendLogoAndHeader(builder, negocio, cols);

    builder
      .raw(ESC_POS_COMMANDS.ALIGN_LEFT)
      .line(sepDouble)
      .raw(ESC_POS_COMMANDS.ALIGN_CENTER)
      .raw(ESC_POS_COMMANDS.BOLD_ON)
      .line(`COMPROBANTE DE VENTA #${venta.id}`)
      .raw(ESC_POS_COMMANDS.BOLD_OFF)
      .raw(ESC_POS_COMMANDS.ALIGN_LEFT)
      .line(formatKeyValueLine("Fecha:", formatDateTime(venta.fecha), cols));

    if (venta.cajeroNombre) {
      builder.wrappedLines(`Atendió: ${venta.cajeroNombre}`, cols);
    }

    const clienteLabel = venta.clienteNombre?.trim() || "Público en General";
    builder
      .wrappedLines(`Cliente: ${clienteLabel}`, cols)
      .line(sepSingle)
      .raw(ESC_POS_COMMANDS.BOLD_ON)
      .line(formatKeyValueLine("ARTÍCULO / CANT x P.U.", "IMPORTE", cols))
      .raw(ESC_POS_COMMANDS.BOLD_OFF)
      .line(sepSingle);

    for (const item of venta.detalles) {
      const descripcion = item.variacionNombre?.trim()
        ? `${item.productoNombre} (${item.variacionNombre.trim()})`
        : item.productoNombre;
      builder.wrappedLines(descripcion, cols);
      builder.line(
        formatKeyValueLine(
          `  ${item.cantidad} x ${formatMoney(item.precioUnit)}`,
          formatMoney(item.subtotal),
          cols
        )
      );
    }

    builder
      .line(sepSingle)
      .raw(ESC_POS_COMMANDS.BOLD_ON)
      .raw(ESC_POS_COMMANDS.TEXT_DOUBLE_HEIGHT)
      .line(formatKeyValueLine("TOTAL", formatMoney(venta.total), cols))
      .raw(ESC_POS_COMMANDS.TEXT_NORMAL)
      .raw(ESC_POS_COMMANDS.BOLD_OFF)
      .line(sepSingle)
      .line(formatKeyValueLine("Método de pago:", venta.metodoPago, cols));

    if (venta.metodoPago === "MIXTO") {
      if (typeof venta.montoEfectivo === "number") {
        builder.line(formatKeyValueLine("  Efectivo:", formatMoney(venta.montoEfectivo), cols));
      }
      if (typeof venta.montoTarjeta === "number") {
        builder.line(formatKeyValueLine("  Tarjeta:", formatMoney(venta.montoTarjeta), cols));
      }
    }

    if (typeof input.montoRecibido === "number") {
      builder.line(formatKeyValueLine("Recibido:", formatMoney(input.montoRecibido), cols));
      const cambioValue =
        typeof input.cambio === "number"
          ? input.cambio
          : Math.max(0, input.montoRecibido - venta.total);
      builder
        .raw(ESC_POS_COMMANDS.BOLD_ON)
        .line(formatKeyValueLine("Cambio:", formatMoney(cambioValue), cols))
        .raw(ESC_POS_COMMANDS.BOLD_OFF);
    }

    if (venta.notas?.trim()) {
      builder.line(sepSingle).wrappedLines(`Notas: ${venta.notas}`, cols);
    }

    if (negocio.pieComprobante?.trim()) {
      builder
        .line(sepDouble)
        .raw(ESC_POS_COMMANDS.ALIGN_CENTER)
        .wrappedLines(negocio.pieComprobante, cols)
        .raw(ESC_POS_COMMANDS.ALIGN_LEFT);
    }

    builder.feed(3);

    if (corteParcial) {
      builder.raw(ESC_POS_COMMANDS.PARTIAL_CUT);
    }
  }

  // Emitir pulso de cajón una sola vez aunque se soliciten múltiples copias
  if (abrirCajon) {
    builder.raw(ESC_POS_COMMANDS.CASH_DRAWER_PULSE);
  }

  return builder.build();
}

export function buildCashDrawerPulseEscPos(): Uint8Array {
  return Uint8Array.from([
    ...ESC_POS_COMMANDS.INIT,
    ...ESC_POS_COMMANDS.CASH_DRAWER_PULSE,
  ]);
}

export function buildTestReceiptEscPos(input: TestReceiptEscPosInput): Uint8Array {
  const anchoPapelMm: AnchoPapelComprobante = input.anchoPapelMm ?? 80;
  const cols = getColumnsForPaperWidth(anchoPapelMm);
  const corteParcial = input.corteParcial !== false;
  const abrirCajon = input.abrirCajon === true;
  const sepDouble = "=".repeat(cols);
  const ruler = "1234567890".repeat(Math.ceil(cols / 10)).slice(0, cols);

  const builder = new BinaryBuilder()
    .raw(ESC_POS_COMMANDS.INIT)
    .raw(ESC_POS_COMMANDS.CODEPAGE_CP858);

  appendLogoAndHeader(builder, input.negocio, cols);

  builder
    .raw(ESC_POS_COMMANDS.ALIGN_LEFT)
    .line(sepDouble)
    .raw(ESC_POS_COMMANDS.ALIGN_CENTER)
    .raw(ESC_POS_COMMANDS.BOLD_ON)
    .line("PRUEBA DE IMPRESION")
    .raw(ESC_POS_COMMANDS.BOLD_OFF)
    .raw(ESC_POS_COMMANDS.ALIGN_LEFT)
    .wrappedLines(`Impresora: ${input.impresoraNombre}`, cols)
    .line(`Papel: ${anchoPapelMm} mm (${cols} cols)`)
    .line(ruler)
    .wrappedLines("áéíóú ñ Ñ ÁÉÍÓÚ ¿¡ $1,234.56", cols)
    .line(sepDouble)
    .feed(3);

  if (corteParcial) {
    builder.raw(ESC_POS_COMMANDS.PARTIAL_CUT);
  }

  if (abrirCajon) {
    builder.raw(ESC_POS_COMMANDS.CASH_DRAWER_PULSE);
  }

  return builder.build();
}
