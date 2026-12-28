import { z } from "zod";
import { numericIdParamSchema } from "./common.ts";

export const ROLES_IMPRESORA = ["COMPROBANTES", "ETIQUETAS"] as const;
export const rolImpresoraEnum = z.enum(ROLES_IMPRESORA);
export type RolImpresora = z.infer<typeof rolImpresoraEnum>;

export const PROTOCOLOS_IMPRESORA = ["ESC_POS", "ZPL"] as const;
export const protocoloImpresoraEnum = z.enum(PROTOCOLOS_IMPRESORA);
export type ProtocoloImpresora = z.infer<typeof protocoloImpresoraEnum>;

export const TRANSPORTES_IMPRESORA = ["WINDOWS_SPOOLER", "TCP_RAW"] as const;
export const transporteImpresoraEnum = z.enum(TRANSPORTES_IMPRESORA);
export type TransporteImpresora = z.infer<typeof transporteImpresoraEnum>;

export const ORIGENES_DESCUBRIMIENTO_RED = ["TCP_RAW", "MDNS", "TCP_Y_MDNS"] as const;
export const origenDescubrimientoRedEnum = z.enum(ORIGENES_DESCUBRIMIENTO_RED);
export type OrigenDescubrimientoRed = z.infer<typeof origenDescubrimientoRedEnum>;

export const PERFILES_IMPRESORA = ["EPSON_TM_T20III", "RIBETEC_RT420ME"] as const;
export const perfilImpresoraEnum = z.enum(PERFILES_IMPRESORA);
export type PerfilImpresora = z.infer<typeof perfilImpresoraEnum>;

export const ETIQUETA_PRESET_DEFAULT = {
  anchoMm: 50,
  altoMm: 25,
  dpi: 203,
} as const;

export const IMPRESORA_LIMITS = {
  TCP_PORT_DEFAULT: 9100,
  TCP_PORT_MIN: 1,
  TCP_PORT_MAX: 65535,
  ETIQUETA_ANCHO_MIN_MM: 20,
  ETIQUETA_ANCHO_MAX_MM: 104,
  ETIQUETA_ALTO_MIN_MM: 15,
  ETIQUETA_ALTO_MAX_MM: 300,
  MAX_COPIAS_COMPROBANTE: 3,
  MAX_COPIAS_ETIQUETA_TICKET: 20,
  MAX_COPIAS_ETIQUETA_VARIACION: 50,
  MAX_COPIAS_ETIQUETA_PERSONALIZADA: 50,
  MAX_LINEAS_PERSONALIZADA: 5,
  MAX_LOGO_ANCHO_DOTS: 576,
  MAX_LOGO_ALTO_DOTS: 576,
} as const;

export const PERFIL_CAPACIDADES = {
  EPSON_TM_T20III: {
    nombreComercial: "EPSON TM-T20III Receipt",
    rol: "COMPROBANTES" as const,
    protocolo: "ESC_POS" as const,
    dpi: 203 as const,
    anchosPapelMm: [80, 58] as const,
    columnasPorAncho: {
      80: 48,
      58: 35,
    } as const,
    soportaCajon: true,
    soportaCorteParcial: true,
  },
  RIBETEC_RT420ME: {
    nombreComercial: "Ribetec RT-420ME",
    rol: "ETIQUETAS" as const,
    protocolo: "ZPL" as const,
    dpi: 203 as const,
    anchoMinMm: IMPRESORA_LIMITS.ETIQUETA_ANCHO_MIN_MM,
    anchoMaxMm: IMPRESORA_LIMITS.ETIQUETA_ANCHO_MAX_MM,
    altoMinMm: IMPRESORA_LIMITS.ETIQUETA_ALTO_MIN_MM,
    altoMaxMm: IMPRESORA_LIMITS.ETIQUETA_ALTO_MAX_MM,
    presetDefault: ETIQUETA_PRESET_DEFAULT,
  },
} as const;

export const anchoPapelComprobanteSchema = z.union([z.literal(80), z.literal(58)]);
export type AnchoPapelComprobante = z.infer<typeof anchoPapelComprobanteSchema>;

export const dpiEtiquetaSchema = z.union([z.literal(203), z.literal(300)]);
export type DpiEtiqueta = z.infer<typeof dpiEtiquetaSchema>;

export const opcionesComprobanteSchema = z.object({
  anchoPapelMm: anchoPapelComprobanteSchema.default(80),
  corteParcial: z.boolean().default(true),
  abrirCajonEfectivo: z.boolean().default(false),
  autoImprimirVenta: z.boolean().default(false),
});

export type OpcionesComprobante = z.infer<typeof opcionesComprobanteSchema>;

const optionalUrlSchema = z.preprocess(
  (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
  z.string().trim().url("URL de portal inválida").optional()
);

export const opcionesEtiquetaSchema = z.object({
  anchoMm: z.coerce
    .number()
    .int("El ancho de etiqueta debe ser entero en mm")
    .min(
      IMPRESORA_LIMITS.ETIQUETA_ANCHO_MIN_MM,
      `El ancho mínimo es ${IMPRESORA_LIMITS.ETIQUETA_ANCHO_MIN_MM} mm`
    )
    .max(
      IMPRESORA_LIMITS.ETIQUETA_ANCHO_MAX_MM,
      `El ancho máximo es ${IMPRESORA_LIMITS.ETIQUETA_ANCHO_MAX_MM} mm`
    )
    .default(ETIQUETA_PRESET_DEFAULT.anchoMm),
  altoMm: z.coerce
    .number()
    .int("El alto de etiqueta debe ser entero en mm")
    .min(
      IMPRESORA_LIMITS.ETIQUETA_ALTO_MIN_MM,
      `El alto mínimo es ${IMPRESORA_LIMITS.ETIQUETA_ALTO_MIN_MM} mm`
    )
    .max(
      IMPRESORA_LIMITS.ETIQUETA_ALTO_MAX_MM,
      `El alto máximo es ${IMPRESORA_LIMITS.ETIQUETA_ALTO_MAX_MM} mm`
    )
    .default(ETIQUETA_PRESET_DEFAULT.altoMm),
  dpi: dpiEtiquetaSchema.default(ETIQUETA_PRESET_DEFAULT.dpi),
  autoImprimirTicket: z.boolean().default(false),
  urlPortalBase: optionalUrlSchema,
});

export type OpcionesEtiqueta = z.infer<typeof opcionesEtiquetaSchema>;
export type OpcionesImpresora = OpcionesComprobante | OpcionesEtiqueta;

export function parseOpcionesImpresora(
  protocolo: ProtocoloImpresora,
  raw: unknown
): OpcionesImpresora {
  const obj = raw && typeof raw === "object" ? raw : {};
  if (protocolo === "ESC_POS") {
    return opcionesComprobanteSchema.parse(obj);
  }
  return opcionesEtiquetaSchema.parse(obj);
}

const positiveNumericParam = (fieldLabel: string) =>
  z.string().regex(/^\d+$/, `El ${fieldLabel} debe ser numérico`).transform(Number);

export const impresoraIdParamSchema = numericIdParamSchema("ID de impresora");

export const ventaIdPrintParamSchema = z.object({
  ventaId: positiveNumericParam("ID de venta"),
});

export const ticketIdPrintParamSchema = z.object({
  ticketId: positiveNumericParam("ID de ticket"),
});

export const variacionIdPrintParamSchema = z.object({
  variacionId: positiveNumericParam("ID de variación"),
});

export const createImpresoraSchema = z
  .object({
    nombre: z
      .string({ error: "El nombre de la impresora es obligatorio" })
      .trim()
      .min(1, "El nombre de la impresora es obligatorio")
      .max(80, "El nombre no puede exceder 80 caracteres"),
    rol: rolImpresoraEnum,
    modeloPerfil: perfilImpresoraEnum,
    protocolo: protocoloImpresoraEnum,
    transporte: transporteImpresoraEnum,
    destino: z
      .string({ error: "El destino (cola Windows o IP) es obligatorio" })
      .trim()
      .min(1, "El destino (cola Windows o IP) es obligatorio")
      .max(200, "El destino no puede exceder 200 caracteres"),
    puertoTcp: z.coerce
      .number()
      .int("El puerto TCP debe ser entero")
      .min(IMPRESORA_LIMITS.TCP_PORT_MIN, "Puerto TCP inválido")
      .max(IMPRESORA_LIMITS.TCP_PORT_MAX, "Puerto TCP inválido")
      .default(IMPRESORA_LIMITS.TCP_PORT_DEFAULT),
    esPredeterminada: z.boolean().default(false),
    activa: z.boolean().default(true),
    opciones: z.record(z.string(), z.unknown()).optional(),
  })
  .superRefine((data, ctx) => {
    const expectedProtocolo: ProtocoloImpresora =
      data.rol === "COMPROBANTES" ? "ESC_POS" : "ZPL";
    if (data.protocolo !== expectedProtocolo) {
      ctx.addIssue({
        code: "custom",
        path: ["protocolo"],
        message: `El rol ${data.rol} requiere protocolo ${expectedProtocolo}`,
      });
    }

    const perfilMeta = PERFIL_CAPACIDADES[data.modeloPerfil];
    if (perfilMeta.rol !== data.rol) {
      ctx.addIssue({
        code: "custom",
        path: ["modeloPerfil"],
        message: `El perfil ${data.modeloPerfil} corresponde al rol ${perfilMeta.rol}`,
      });
    }
    if (perfilMeta.protocolo !== data.protocolo) {
      ctx.addIssue({
        code: "custom",
        path: ["modeloPerfil"],
        message: `El perfil ${data.modeloPerfil} requiere protocolo ${perfilMeta.protocolo}`,
      });
    }

    const optsResult =
      data.protocolo === "ESC_POS"
        ? opcionesComprobanteSchema.safeParse(data.opciones ?? {})
        : opcionesEtiquetaSchema.safeParse(data.opciones ?? {});

    if (!optsResult.success) {
      for (const issue of optsResult.error.issues) {
        ctx.addIssue({
          code: "custom",
          path: ["opciones", ...issue.path],
          message: issue.message,
        });
      }
    }
  });

export const updateImpresoraSchema = z.object({
  nombre: z
    .string()
    .trim()
    .min(1, "El nombre no puede estar vacío")
    .max(80, "El nombre no puede exceder 80 caracteres")
    .optional(),
  transporte: transporteImpresoraEnum.optional(),
  destino: z
    .string()
    .trim()
    .min(1, "El destino no puede estar vacío")
    .max(200, "El destino no puede exceder 200 caracteres")
    .optional(),
  puertoTcp: z.coerce
    .number()
    .int("El puerto TCP debe ser entero")
    .min(IMPRESORA_LIMITS.TCP_PORT_MIN, "Puerto TCP inválido")
    .max(IMPRESORA_LIMITS.TCP_PORT_MAX, "Puerto TCP inválido")
    .optional(),
  esPredeterminada: z.boolean().optional(),
  activa: z.boolean().optional(),
  opciones: z.record(z.string(), z.unknown()).optional(),
});

function nullableTrimmedText(maxLen: number, fieldLabel: string) {
  return z
    .preprocess(
      (val) => {
        if (val === undefined) return undefined;
        if (val === null) return null;
        if (typeof val === "string") {
          const trimmed = val.trim();
          return trimmed === "" ? null : trimmed;
        }
        return val;
      },
      z
        .string()
        .max(maxLen, `${fieldLabel} no puede exceder ${maxLen} caracteres`)
        .nullable()
        .optional()
    );
}

const nullableUrlSchema = z.preprocess(
  (val) => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    if (typeof val === "string") {
      const trimmed = val.trim();
      return trimmed === "" ? null : trimmed;
    }
    return val;
  },
  z.string().url("URL de portal inválida").nullable().optional()
);

function getBase64ByteLength(base64: string): number | null {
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

export const updateConfiguracionNegocioSchema = z
  .object({
    nombreComercial: z
      .string({ error: "El nombre comercial es obligatorio" })
      .trim()
      .min(1, "El nombre comercial es obligatorio")
      .max(120, "El nombre comercial no puede exceder 120 caracteres"),
    direccion: nullableTrimmedText(250, "La dirección"),
    telefono: nullableTrimmedText(40, "El teléfono"),
    pieComprobante: nullableTrimmedText(300, "El pie de comprobante"),
    urlPortalPublico: nullableUrlSchema,
    logoRasterBase64: z.string().nullable().optional(),
    logoAnchoDots: z
      .number()
      .int()
      .min(8, "El ancho mínimo del logo es 8 dots")
      .max(
        IMPRESORA_LIMITS.MAX_LOGO_ANCHO_DOTS,
        `El ancho máximo del logo es ${IMPRESORA_LIMITS.MAX_LOGO_ANCHO_DOTS} dots`
      )
      .refine((v) => v % 8 === 0, "El ancho del logo en dots debe ser múltiplo de 8")
      .nullable()
      .optional(),
    logoAltoDots: z
      .number()
      .int()
      .min(1, "El alto mínimo del logo es 1 dot")
      .max(
        IMPRESORA_LIMITS.MAX_LOGO_ALTO_DOTS,
        `El alto máximo del logo es ${IMPRESORA_LIMITS.MAX_LOGO_ALTO_DOTS} dots`
      )
      .nullable()
      .optional(),
  })
  .superRefine((data, ctx) => {
    const hasBase64 = data.logoRasterBase64 !== undefined && data.logoRasterBase64 !== null;
    const hasAncho = data.logoAnchoDots !== undefined && data.logoAnchoDots !== null;
    const hasAlto = data.logoAltoDots !== undefined && data.logoAltoDots !== null;

    if (!hasBase64 && !hasAncho && !hasAlto) {
      return;
    }

    if (!hasBase64 || !hasAncho || !hasAlto) {
      ctx.addIssue({
        code: "custom",
        path: ["logoRasterBase64"],
        message: "El logo requiere raster base64, ancho en dots y alto en dots completos",
      });
      return;
    }

    const byteLength = getBase64ByteLength(data.logoRasterBase64!);
    const expectedBytes = (data.logoAnchoDots! / 8) * data.logoAltoDots!;
    if (byteLength === null || byteLength !== expectedBytes) {
      ctx.addIssue({
        code: "custom",
        path: ["logoRasterBase64"],
        message: "El tamaño del bitmap raster no coincide con las dimensiones del logo",
      });
    }
  });

export const printComprobanteVentaSchema = z.object({
  impresoraId: z.coerce.number().int().positive().optional(),
  copias: z.coerce
    .number()
    .int("Las copias deben ser un entero")
    .min(1, "Debe imprimir al menos 1 copia")
    .max(
      IMPRESORA_LIMITS.MAX_COPIAS_COMPROBANTE,
      `Máximo ${IMPRESORA_LIMITS.MAX_COPIAS_COMPROBANTE} copias por comprobante`
    )
    .default(1),
  abrirCajon: z.boolean().optional(),
  montoRecibido: z.coerce.number().min(0, "El monto recibido no puede ser negativo").optional(),
  cambio: z.coerce.number().min(0, "El cambio no puede ser negativo").optional(),
});

export const abrirCajonSchema = z.object({
  impresoraId: z.coerce.number().int().positive().optional(),
});

const etiquetaDimensionesOpcionales = {
  impresoraId: z.coerce.number().int().positive().optional(),
  anchoMm: z.coerce
    .number()
    .int()
    .min(IMPRESORA_LIMITS.ETIQUETA_ANCHO_MIN_MM)
    .max(IMPRESORA_LIMITS.ETIQUETA_ANCHO_MAX_MM)
    .optional(),
  altoMm: z.coerce
    .number()
    .int()
    .min(IMPRESORA_LIMITS.ETIQUETA_ALTO_MIN_MM)
    .max(IMPRESORA_LIMITS.ETIQUETA_ALTO_MAX_MM)
    .optional(),
};

export const printEtiquetaTicketSchema = z.object({
  ...etiquetaDimensionesOpcionales,
  copias: z.coerce
    .number()
    .int("Las copias deben ser un entero")
    .min(1, "Debe imprimir al menos 1 copia")
    .max(
      IMPRESORA_LIMITS.MAX_COPIAS_ETIQUETA_TICKET,
      `Máximo ${IMPRESORA_LIMITS.MAX_COPIAS_ETIQUETA_TICKET} copias`
    )
    .default(1),
});

export const printEtiquetaVariacionSchema = z.object({
  ...etiquetaDimensionesOpcionales,
  copias: z.coerce
    .number()
    .int("Las copias deben ser un entero")
    .min(1, "Debe imprimir al menos 1 copia")
    .max(
      IMPRESORA_LIMITS.MAX_COPIAS_ETIQUETA_VARIACION,
      `Máximo ${IMPRESORA_LIMITS.MAX_COPIAS_ETIQUETA_VARIACION} copias`
    )
    .default(1),
  incluirPrecio: z.boolean().default(true),
});

export const printEtiquetaPersonalizadaSchema = z.object({
  ...etiquetaDimensionesOpcionales,
  qrContenido: z
    .string({ error: "El contenido del QR es obligatorio" })
    .trim()
    .min(1, "El contenido del QR es obligatorio")
    .max(500, "El contenido del QR no puede exceder 500 caracteres"),
  titulo: z
    .string()
    .trim()
    .max(60, "El título no puede exceder 60 caracteres")
    .optional(),
  lineas: z
    .array(z.string().trim().max(80, "Cada línea no puede exceder 80 caracteres"))
    .max(
      IMPRESORA_LIMITS.MAX_LINEAS_PERSONALIZADA,
      `Máximo ${IMPRESORA_LIMITS.MAX_LINEAS_PERSONALIZADA} líneas`
    )
    .default([]),
  copias: z.coerce
    .number()
    .int("Las copias deben ser un entero")
    .min(1, "Debe imprimir al menos 1 copia")
    .max(
      IMPRESORA_LIMITS.MAX_COPIAS_ETIQUETA_PERSONALIZADA,
      `Máximo ${IMPRESORA_LIMITS.MAX_COPIAS_ETIQUETA_PERSONALIZADA} copias`
    )
    .default(1),
});

export type CreateImpresoraInput = z.input<typeof createImpresoraSchema>;
export type CreateImpresoraParsed = z.infer<typeof createImpresoraSchema>;
export type UpdateImpresoraInput = z.input<typeof updateImpresoraSchema>;
export type UpdateImpresoraParsed = z.infer<typeof updateImpresoraSchema>;
export type UpdateConfiguracionNegocioInput = z.input<typeof updateConfiguracionNegocioSchema>;
export type UpdateConfiguracionNegocioParsed = z.infer<typeof updateConfiguracionNegocioSchema>;
export type PrintComprobanteVentaInput = z.input<typeof printComprobanteVentaSchema>;
export type PrintComprobanteVentaParsed = z.infer<typeof printComprobanteVentaSchema>;
export type AbrirCajonInput = z.input<typeof abrirCajonSchema>;
export type PrintEtiquetaTicketInput = z.input<typeof printEtiquetaTicketSchema>;
export type PrintEtiquetaTicketParsed = z.infer<typeof printEtiquetaTicketSchema>;
export type PrintEtiquetaVariacionInput = z.input<typeof printEtiquetaVariacionSchema>;
export type PrintEtiquetaVariacionParsed = z.infer<typeof printEtiquetaVariacionSchema>;
export type PrintEtiquetaPersonalizadaInput = z.input<typeof printEtiquetaPersonalizadaSchema>;
export type PrintEtiquetaPersonalizadaParsed = z.infer<typeof printEtiquetaPersonalizadaSchema>;

export interface Impresora {
  id: number;
  nombre: string;
  rol: RolImpresora;
  modeloPerfil: PerfilImpresora;
  protocolo: ProtocoloImpresora;
  transporte: TransporteImpresora;
  destino: string;
  puertoTcp: number;
  esPredeterminada: boolean;
  activa: boolean;
  opciones: OpcionesImpresora;
  createdAt: string;
  updatedAt: string;
}

export interface ConfiguracionNegocio {
  id: number;
  nombreComercial: string;
  direccion: string | null;
  telefono: string | null;
  pieComprobante: string | null;
  urlPortalPublico: string | null;
  logoRasterBase64: string | null;
  logoAnchoDots: number | null;
  logoAltoDots: number | null;
  updatedAt: string;
}

export interface ColaImpresionLocal {
  nombre: string;
  puerto: string | null;
  driver: string | null;
  estado: string | null;
}

export interface PrintJobResult {
  ok: true;
  mensaje: string;
  impresoraId: number;
  impresoraNombre: string;
  bytesEnviados: number;
}

export function isValidPrivateIpv4Cidr(value: string): boolean {
  const slashIndex = value.indexOf("/");
  if (slashIndex <= 0 || slashIndex === value.length - 1) {
    return false;
  }

  const ipPart = value.slice(0, slashIndex);
  const prefixPart = value.slice(slashIndex + 1);
  if (!/^\d{1,2}$/.test(prefixPart)) {
    return false;
  }

  const prefix = Number.parseInt(prefixPart, 10);
  if (!Number.isInteger(prefix) || prefix < 24 || prefix > 30) {
    return false;
  }

  const octetsStr = ipPart.split(".");
  if (octetsStr.length !== 4) {
    return false;
  }

  const octets: number[] = [];
  for (const part of octetsStr) {
    if (!/^\d{1,3}$/.test(part)) {
      return false;
    }
    const num = Number.parseInt(part, 10);
    if (num < 0 || num > 255) {
      return false;
    }
    octets.push(num);
  }

  const [o1, o2] = octets;
  if (o1 === 10) return true;
  if (o1 === 172 && o2! >= 16 && o2! <= 31) return true;
  if (o1 === 192 && o2 === 168) return true;
  return false;
}

const optionalPrivateCidrSchema = z.preprocess(
  (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
  z
    .string()
    .trim()
    .refine(
      isValidPrivateIpv4Cidr,
      "Subred inválida. Usa un rango privado IPv4 entre /24 y /30 (ej. 192.168.1.0/24)"
    )
    .optional()
);

export const discoverImpresorasRedQuerySchema = z.object({
  puerto: z.coerce
    .number()
    .int("El puerto TCP debe ser entero")
    .min(IMPRESORA_LIMITS.TCP_PORT_MIN, "Puerto TCP inválido")
    .max(IMPRESORA_LIMITS.TCP_PORT_MAX, "Puerto TCP inválido")
    .default(IMPRESORA_LIMITS.TCP_PORT_DEFAULT),
  subred: optionalPrivateCidrSchema,
});

export type DiscoverImpresorasRedQueryInput = {
  puerto?: number;
  subred?: string;
};
export type DiscoverImpresorasRedQueryParsed = z.infer<typeof discoverImpresorasRedQuerySchema>;

export interface ImpresoraRedDetectada {
  ip: string;
  puerto: number;
  nombreDetectado: string | null;
  hostname: string | null;
  fabricante: string | null;
  mac: string | null;
  modeloSugerido: PerfilImpresora | null;
  latenciaMs: number | null;
  origen: OrigenDescubrimientoRed;
  impresoraRegistradaId: number | null;
  impresoraRegistradaNombre: string | null;
}

export interface ResultadoDescubrimientoRed {
  dispositivos: ImpresoraRedDetectada[];
  subredesEscaneadas: string[];
  puerto: number;
  duracionMs: number;
}
