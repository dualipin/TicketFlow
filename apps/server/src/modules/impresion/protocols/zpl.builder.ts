import { ETIQUETA_PRESET_DEFAULT } from "@ticketflow/shared";

const utf8Encoder = new TextEncoder();

export interface ZplLabelDimensions {
  anchoMm?: number;
  altoMm?: number;
  dpi?: number;
  copias?: number;
}

export interface TicketLabelZplInput extends ZplLabelDimensions {
  folio: string;
  clienteNombre: string;
  dispositivo: string;
  fecha: Date | string;
  qrPayload?: string;
}

export interface VariacionLabelZplInput extends ZplLabelDimensions {
  productoNombre: string;
  variacionNombre: string;
  sku: string;
  precioBase?: number;
  incluirPrecio?: boolean;
}

export interface CustomLabelZplInput extends ZplLabelDimensions {
  qrContenido: string;
  titulo?: string;
  lineas?: string[];
}

export interface TestLabelZplInput extends ZplLabelDimensions {
  impresoraNombre: string;
}

interface LabelLayout {
  widthDots: number;
  heightDots: number;
  margin: number;
  qrX: number;
  qrY: number;
  qrMagnification: number;
  textX: number;
  textWidth: number;
  scale: number;
  copias: number;
}

export function mmToDots(mm: number, dpi: number = ETIQUETA_PRESET_DEFAULT.dpi): number {
  return Math.round((mm * dpi) / 25.4);
}

export function sanitizeZplText(value: string, maxLength?: number): string {
  const cleaned = value
    .replace(/[\r\n\t]+/g, " ")
    // biome-ignore lint/suspicious/noControlCharactersInRegex: necessary to strip ZPL/ASCII control chars
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[\^~]/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  if (maxLength !== undefined && maxLength >= 0 && cleaned.length > maxLength) {
    return cleaned.slice(0, maxLength).trim();
  }

  return cleaned;
}

export function sanitizeZplQrPayload(value: string): string {
  return value
    // biome-ignore lint/suspicious/noControlCharactersInRegex: necessary to strip ZPL/ASCII control chars
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[\^~]/g, "")
    .trim();
}

export function encodeZpl(zpl: string): Uint8Array {
  return utf8Encoder.encode(zpl);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function formatShortDate(fecha: Date | string): string {
  const date = fecha instanceof Date ? fecha : new Date(fecha);
  if (Number.isNaN(date.getTime())) {
    return sanitizeZplText(String(fecha), 20);
  }
  const dd = String(date.getDate()).padStart(2, "0");
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const yyyy = date.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function formatCurrency(value: number): string {
  return `$${value.toFixed(2)}`;
}

function estimateQrModules(payloadLength: number): number {
  if (payloadLength <= 20) return 25;
  if (payloadLength <= 32) return 29;
  if (payloadLength <= 56) return 33;
  if (payloadLength <= 80) return 37;
  if (payloadLength <= 120) return 41;
  return 49;
}

function computeLabelLayout(
  input: ZplLabelDimensions,
  qrPayloadLength: number
): LabelLayout {
  const anchoMm = input.anchoMm ?? ETIQUETA_PRESET_DEFAULT.anchoMm;
  const altoMm = input.altoMm ?? ETIQUETA_PRESET_DEFAULT.altoMm;
  const dpi = input.dpi ?? ETIQUETA_PRESET_DEFAULT.dpi;
  const copias = Math.max(1, Math.trunc(input.copias ?? 1));

  const widthDots = mmToDots(anchoMm, dpi);
  const heightDots = mmToDots(altoMm, dpi);
  const scale = clamp(heightDots / 200, 0.75, 2.5);
  const margin = clamp(Math.round(16 * scale), 10, 36);

  const isDefaultCompact = widthDots === 400 && heightDots === 200;
  let qrMagnification: number;
  if (qrPayloadLength > 80) {
    qrMagnification = 2;
  } else if (qrPayloadLength > 32) {
    qrMagnification = clamp(Math.round(3 * scale), 2, 5);
  } else {
    qrMagnification = clamp(Math.round(4 * scale), 2, 6);
  }

  const maxQrDots = Math.min(heightDots - margin * 2, Math.round(widthDots * 0.42));
  const modules = estimateQrModules(qrPayloadLength);
  while (qrMagnification > 2 && modules * qrMagnification > maxQrDots) {
    qrMagnification -= 1;
  }

  const estimatedQrSize = isDefaultCompact && qrPayloadLength <= 32
    ? 112
    : Math.min(maxQrDots, modules * qrMagnification);
  const qrX = margin;
  const qrY = Math.max(margin, Math.round((heightDots - estimatedQrSize) / 2));
  const textX = isDefaultCompact && qrPayloadLength <= 32
    ? 144
    : qrX + estimatedQrSize + margin;
  const textWidth = Math.max(80, widthDots - textX - margin);

  return {
    widthDots,
    heightDots,
    margin,
    qrX,
    qrY,
    qrMagnification,
    textX,
    textWidth,
    scale,
    copias,
  };
}

function wrapZplDocument(layout: LabelLayout, qrPayload: string, bodyCommands: string[]): string {
  const safeQr = sanitizeZplQrPayload(qrPayload);
  const lines = [
    "^XA",
    "^CI28",
    `^PW${layout.widthDots}`,
    `^LL${layout.heightDots}`,
    "^LH0,0",
    `^FO${layout.qrX},${layout.qrY}^BQN,2,${layout.qrMagnification}^FDQA,${safeQr}^FS`,
    ...bodyCommands,
    `^PQ${layout.copias}`,
    "^XZ",
  ];
  return `${lines.join("\n")}\n`;
}

export function buildTicketLabelZpl(input: TicketLabelZplInput): string {
  const safeFolio = sanitizeZplText(input.folio, 32);
  const safeCliente = sanitizeZplText(input.clienteNombre, 48);
  const safeDispositivo = sanitizeZplText(input.dispositivo, 64);
  const safeFecha = formatShortDate(input.fecha);
  const rawQr = input.qrPayload ?? input.folio;
  const safeQr = sanitizeZplQrPayload(rawQr);

  const layout = computeLabelLayout(input, safeQr.length);
  const s = layout.scale;

  const titleFont = clamp(Math.round(26 * s), 18, 52);
  const bodyFont = clamp(Math.round(20 * s), 14, 40);
  const clientFont = clamp(Math.round(18 * s), 13, 36);
  const dateFont = clamp(Math.round(16 * s), 12, 32);

  const yTitle = layout.margin + Math.round(8 * s);
  const yDevice = yTitle + Math.round(titleFont + 8 * s);
  const yClient = yDevice + Math.round(bodyFont * 2 + 10 * s);
  const yDate = yClient + Math.round(clientFont + 10 * s);

  const commands = [
    `^FO${layout.textX},${yTitle}^A0N,${titleFont},${titleFont}^FD${safeFolio}^FS`,
    `^FO${layout.textX},${yDevice}^A0N,${bodyFont},${bodyFont}^FB${layout.textWidth},2,0,L^FD${safeDispositivo}^FS`,
    `^FO${layout.textX},${yClient}^A0N,${clientFont},${clientFont}^FB${layout.textWidth},1,0,L^FDCli: ${safeCliente}^FS`,
    `^FO${layout.textX},${yDate}^A0N,${dateFont},${dateFont}^FD${safeFecha}^FS`,
  ];

  return wrapZplDocument(layout, safeQr, commands);
}

export function buildVariacionLabelZpl(input: VariacionLabelZplInput): string {
  const safeProducto = sanitizeZplText(input.productoNombre, 64);
  const safeVariacion = sanitizeZplText(input.variacionNombre, 48);
  const safeSkuQr = sanitizeZplQrPayload(input.sku);
  const safeSkuText = sanitizeZplText(input.sku, 40);
  const incluirPrecio = input.incluirPrecio !== false && typeof input.precioBase === "number";

  const layout = computeLabelLayout(input, safeSkuQr.length);
  const s = layout.scale;

  const prodFont = clamp(Math.round(22 * s), 16, 44);
  const varFont = clamp(Math.round(18 * s), 14, 36);
  const skuFont = clamp(Math.round(16 * s), 12, 32);
  const priceFont = clamp(Math.round(26 * s), 18, 52);

  const yProd = layout.margin + Math.round(4 * s);
  const yVar = yProd + Math.round(prodFont * 2 + 6 * s);
  const ySku = yVar + Math.round(varFont + 8 * s);
  const yPrice = ySku + Math.round(skuFont + 10 * s);

  const commands = [
    `^FO${layout.textX},${yProd}^A0N,${prodFont},${prodFont}^FB${layout.textWidth},2,0,L^FD${safeProducto}^FS`,
    `^FO${layout.textX},${yVar}^A0N,${varFont},${varFont}^FB${layout.textWidth},1,0,L^FD${safeVariacion}^FS`,
    `^FO${layout.textX},${ySku}^A0N,${skuFont},${skuFont}^FB${layout.textWidth},1,0,L^FDSKU: ${safeSkuText}^FS`,
  ];

  if (incluirPrecio) {
    commands.push(
      `^FO${layout.textX},${yPrice}^A0N,${priceFont},${priceFont}^FD${formatCurrency(input.precioBase!)}^FS`
    );
  }

  return wrapZplDocument(layout, safeSkuQr, commands);
}

export function buildCustomLabelZpl(input: CustomLabelZplInput): string {
  const safeQr = sanitizeZplQrPayload(input.qrContenido);
  const safeTitulo = input.titulo ? sanitizeZplText(input.titulo, 60) : "";
  const safeLineas = (input.lineas ?? [])
    .map((line) => sanitizeZplText(line, 80))
    .filter((line) => line.length > 0)
    .slice(0, 5);

  const layout = computeLabelLayout(input, safeQr.length);
  const availableHeight = Math.max(40, layout.heightDots - layout.margin * 2);
  const commands: string[] = [];

  const totalBlocks = (safeTitulo ? 1 : 0) + safeLineas.length;
  if (totalBlocks > 0) {
    const step = Math.floor(availableHeight / totalBlocks);
    const maxTitleFont = clamp(Math.round(24 * layout.scale), 16, 48);
    const maxLineFont = clamp(Math.round(18 * layout.scale), 12, 36);
    let currentY = layout.margin;

    if (safeTitulo) {
      const titleFont = clamp(Math.min(maxTitleFont, step - 4), 14, maxTitleFont);
      commands.push(
        `^FO${layout.textX},${currentY}^A0N,${titleFont},${titleFont}^FB${layout.textWidth},1,0,L^FD${safeTitulo}^FS`
      );
      currentY += Math.max(titleFont + 6, step);
    }

    const lineFont = clamp(Math.min(maxLineFont, step - 3), 12, maxLineFont);
    for (const linea of safeLineas) {
      if (currentY + lineFont > layout.heightDots - layout.margin + 4) {
        break;
      }
      commands.push(
        `^FO${layout.textX},${currentY}^A0N,${lineFont},${lineFont}^FB${layout.textWidth},1,0,L^FD${linea}^FS`
      );
      currentY += Math.max(lineFont + 4, step);
    }
  }

  return wrapZplDocument(layout, safeQr, commands);
}

export function buildTestLabelZpl(input: TestLabelZplInput): string {
  const anchoMm = input.anchoMm ?? ETIQUETA_PRESET_DEFAULT.anchoMm;
  const altoMm = input.altoMm ?? ETIQUETA_PRESET_DEFAULT.altoMm;
  const dpi = input.dpi ?? ETIQUETA_PRESET_DEFAULT.dpi;
  const safeName = sanitizeZplText(input.impresoraNombre, 40);

  return buildCustomLabelZpl({
    qrContenido: "TICKETFLOW-TEST",
    titulo: "TicketFlow ZPL",
    lineas: [
      safeName,
      `${anchoMm}x${altoMm}mm ${dpi}DPI`,
      "UTF-8: áéíóú ñ Ñ $123",
    ],
    anchoMm,
    altoMm,
    dpi,
    copias: 1,
  });
}
