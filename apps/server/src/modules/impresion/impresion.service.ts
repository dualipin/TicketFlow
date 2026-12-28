import { and, asc, desc, eq } from "drizzle-orm";
import {
  ConfiguracionNegocio,
  Impresora,
  db,
} from "@ticketflow/db";
import {
  opcionesComprobanteSchema,
  opcionesEtiquetaSchema,
  parseOpcionesImpresora,
  type ColaImpresionLocal,
  type ConfiguracionNegocio as ConfiguracionNegocioDTO,
  type CreateImpresoraParsed,
  type DiscoverImpresorasRedQueryParsed,
  type Impresora as ImpresoraDTO,
  type MetodoPagoVenta,
  type OpcionesComprobante,
  type OpcionesEtiqueta,
  type PerfilImpresora,
  type PrintComprobanteVentaParsed,
  type PrintEtiquetaPersonalizadaParsed,
  type PrintEtiquetaTicketParsed,
  type PrintEtiquetaVariacionParsed,
  type PrintJobResult,
  type ProtocoloImpresora,
  type ResultadoDescubrimientoRed,
  type RolImpresora,
  type TransporteImpresora,
  type UpdateConfiguracionNegocioParsed,
  type UpdateImpresoraParsed,
} from "@ticketflow/shared";
import { BadRequestError, NotFoundError } from "../../lib/errors.ts";
import {
  discoverLanPrinters,
  ipv4ToInt,
  type DiscoverLanPrintersOptions,
} from "./discovery/lan-printer-discovery.ts";
import {
  buildCashDrawerPulseEscPos,
  buildTestReceiptEscPos,
  buildVentaReceiptEscPos,
} from "./protocols/escpos.builder.ts";
import {
  buildCustomLabelZpl,
  buildTestLabelZpl,
  buildTicketLabelZpl,
  buildVariacionLabelZpl,
  encodeZpl,
} from "./protocols/zpl.builder.ts";
import {
  createTransport,
  listWindowsPrinters,
  type TransportFactory,
} from "./transports/raw-transport.ts";

export interface ImpresionServiceOptions {
  transportFactory?: TransportFactory;
  listLocalPrinters?: () => Promise<ColaImpresionLocal[]>;
  discoverNetworkPrinters?: (
    options: DiscoverLanPrintersOptions
  ) => Promise<ResultadoDescubrimientoRed>;
}

type ImpresoraRow = typeof Impresora.$inferSelect;
type ConfiguracionNegocioRow = typeof ConfiguracionNegocio.$inferSelect;

const PAGO_MIXTO_REGEX =
  /\[Pago Mixto:\s*efectivo=\$([0-9]+(?:\.[0-9]+)?),\s*tarjeta=\$([0-9]+(?:\.[0-9]+)?)\]\s*/i;

function safeParseJsonObject(raw: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return {};
  } catch {
    return {};
  }
}

function toImpresoraDTO(row: ImpresoraRow): ImpresoraDTO {
  const protocolo = row.protocolo as ProtocoloImpresora;
  const rawOpciones = safeParseJsonObject(row.opcionesJson);
  const opciones = parseOpcionesImpresora(protocolo, rawOpciones);

  return {
    id: row.id,
    nombre: row.nombre,
    rol: row.rol as RolImpresora,
    modeloPerfil: row.modeloPerfil as PerfilImpresora,
    protocolo,
    transporte: row.transporte as TransporteImpresora,
    destino: row.destino,
    puertoTcp: row.puertoTcp,
    esPredeterminada: Boolean(row.esPredeterminada),
    activa: Boolean(row.activa),
    opciones,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toNegocioDTO(row: ConfiguracionNegocioRow): ConfiguracionNegocioDTO {
  return {
    id: row.id,
    nombreComercial: row.nombreComercial,
    direccion: row.direccion,
    telefono: row.telefono,
    pieComprobante: row.pieComprobante,
    urlPortalPublico: row.urlPortalPublico,
    logoRasterBase64: row.logoRasterBase64,
    logoAnchoDots: row.logoAnchoDots,
    logoAltoDots: row.logoAltoDots,
    updatedAt: row.updatedAt,
  };
}

function defaultNegocioDTO(): ConfiguracionNegocioDTO {
  return {
    id: 1,
    nombreComercial: "TicketFlow",
    direccion: null,
    telefono: null,
    pieComprobante: "¡Gracias por su preferencia!",
    urlPortalPublico: null,
    logoRasterBase64: null,
    logoAnchoDots: null,
    logoAltoDots: null,
    updatedAt: new Date().toISOString(),
  };
}

function parsePagoMixtoNotas(notas: string | null): {
  montoEfectivo: number | null;
  montoTarjeta: number | null;
  notasLimpias: string | null;
} {
  if (!notas) {
    return { montoEfectivo: null, montoTarjeta: null, notasLimpias: null };
  }

  const match = notas.match(PAGO_MIXTO_REGEX);
  if (!match) {
    const trimmed = notas.trim();
    return {
      montoEfectivo: null,
      montoTarjeta: null,
      notasLimpias: trimmed.length > 0 ? trimmed : null,
    };
  }

  const montoEfectivo = Number.parseFloat(match[1]!);
  const montoTarjeta = Number.parseFloat(match[2]!);
  const cleaned = notas.replace(PAGO_MIXTO_REGEX, "").trim();

  return {
    montoEfectivo: Number.isFinite(montoEfectivo) ? montoEfectivo : null,
    montoTarjeta: Number.isFinite(montoTarjeta) ? montoTarjeta : null,
    notasLimpias: cleaned.length > 0 ? cleaned : null,
  };
}

export function createImpresionService(options: ImpresionServiceOptions = {}) {
  const transportFactory: TransportFactory = options.transportFactory ?? createTransport;
  const listLocalPrinters = options.listLocalPrinters ?? listWindowsPrinters;
  const discoverNetworkPrinters = options.discoverNetworkPrinters ?? discoverLanPrinters;

  async function getConfiguracionNegocio(): Promise<ConfiguracionNegocioDTO> {
    const [row] = await db
      .select()
      .from(ConfiguracionNegocio)
      .where(eq(ConfiguracionNegocio.id, 1))
      .limit(1);

    return row ? toNegocioDTO(row) : defaultNegocioDTO();
  }

  async function getImpresoraById(id: number): Promise<ImpresoraDTO> {
    const [row] = await db
      .select()
      .from(Impresora)
      .where(eq(Impresora.id, id))
      .limit(1);

    if (!row) {
      throw new NotFoundError("Impresora no encontrada");
    }

    return toImpresoraDTO(row);
  }

  async function resolveImpresoraForRol(
    rol: RolImpresora,
    impresoraId?: number
  ): Promise<ImpresoraDTO> {
    if (impresoraId !== undefined) {
      const impresora = await getImpresoraById(impresoraId);
      if (impresora.rol !== rol) {
        throw new BadRequestError(
          `La impresora "${impresora.nombre}" no corresponde al rol ${rol}`
        );
      }
      if (!impresora.activa) {
        throw new BadRequestError(
          `La impresora "${impresora.nombre}" está desactivada`
        );
      }
      return impresora;
    }

    const [row] = await db
      .select()
      .from(Impresora)
      .where(and(eq(Impresora.rol, rol), eq(Impresora.activa, 1)))
      .orderBy(desc(Impresora.esPredeterminada), asc(Impresora.id))
      .limit(1);

    if (!row) {
      throw new NotFoundError(`No hay ninguna impresora activa configurada para ${rol}`);
    }

    return toImpresoraDTO(row);
  }

  async function dispatchPayload(
    impresora: ImpresoraDTO,
    payload: Uint8Array,
    docName: string,
    mensaje: string
  ): Promise<PrintJobResult> {
    const transport = transportFactory({
      transporte: impresora.transporte,
      destino: impresora.destino,
      puertoTcp: impresora.puertoTcp,
    });

    await transport.send(payload, { docName });

    return {
      ok: true,
      mensaje,
      impresoraId: impresora.id,
      impresoraNombre: impresora.nombre,
      bytesEnviados: payload.byteLength,
    };
  }

  return {
    async listImpresoras(): Promise<ImpresoraDTO[]> {
      const rows = await db
        .select()
        .from(Impresora)
        .orderBy(asc(Impresora.rol), desc(Impresora.esPredeterminada), asc(Impresora.id));

      return rows.map(toImpresoraDTO);
    },

    getImpresoraById,

    async createImpresora(input: CreateImpresoraParsed): Promise<ImpresoraDTO> {
      const opciones = parseOpcionesImpresora(input.protocolo, input.opciones ?? {});

      const created = db.transaction((tx) => {
        if (input.esPredeterminada) {
          tx.update(Impresora)
            .set({ esPredeterminada: 0 })
            .where(eq(Impresora.rol, input.rol))
            .run();
        }

        return tx
          .insert(Impresora)
          .values({
            nombre: input.nombre,
            rol: input.rol,
            modeloPerfil: input.modeloPerfil,
            protocolo: input.protocolo,
            transporte: input.transporte,
            destino: input.destino,
            puertoTcp: input.puertoTcp,
            esPredeterminada: input.esPredeterminada ? 1 : 0,
            activa: input.activa ? 1 : 0,
            opcionesJson: JSON.stringify(opciones),
          })
          .returning()
          .get();
      });

      return toImpresoraDTO(created);
    },

    async updateImpresora(id: number, input: UpdateImpresoraParsed): Promise<ImpresoraDTO> {
      const [existing] = await db
        .select()
        .from(Impresora)
        .where(eq(Impresora.id, id))
        .limit(1);

      if (!existing) {
        throw new NotFoundError("Impresora no encontrada");
      }

      const protocolo = existing.protocolo as ProtocoloImpresora;
      let nextOpcionesJson: string | undefined;

      if (input.opciones !== undefined) {
        const currentOpciones = parseOpcionesImpresora(
          protocolo,
          safeParseJsonObject(existing.opcionesJson)
        );
        const merged = { ...currentOpciones, ...input.opciones };
        const parsed =
          protocolo === "ESC_POS"
            ? opcionesComprobanteSchema.safeParse(merged)
            : opcionesEtiquetaSchema.safeParse(merged);

        if (!parsed.success) {
          throw new BadRequestError("Opciones de impresora inválidas", parsed.error.issues);
        }
        nextOpcionesJson = JSON.stringify(parsed.data);
      }

      const updateValues: Partial<typeof Impresora.$inferInsert> = {};
      if (input.nombre !== undefined) updateValues.nombre = input.nombre;
      if (input.transporte !== undefined) updateValues.transporte = input.transporte;
      if (input.destino !== undefined) updateValues.destino = input.destino;
      if (input.puertoTcp !== undefined) updateValues.puertoTcp = input.puertoTcp;
      if (input.esPredeterminada !== undefined) {
        updateValues.esPredeterminada = input.esPredeterminada ? 1 : 0;
      }
      if (input.activa !== undefined) updateValues.activa = input.activa ? 1 : 0;
      if (nextOpcionesJson !== undefined) updateValues.opcionesJson = nextOpcionesJson;

      const updated = db.transaction((tx) => {
        if (input.esPredeterminada === true) {
          tx.update(Impresora)
            .set({ esPredeterminada: 0 })
            .where(eq(Impresora.rol, existing.rol))
            .run();
        }

        if (Object.keys(updateValues).length === 0) {
          return existing;
        }

        return tx
          .update(Impresora)
          .set(updateValues)
          .where(eq(Impresora.id, id))
          .returning()
          .get();
      });

      if (!updated) {
        throw new NotFoundError("Impresora no encontrada");
      }

      return toImpresoraDTO(updated);
    },

    async deleteImpresora(id: number): Promise<{ ok: true; id: number }> {
      const [existing] = await db
        .select({ id: Impresora.id })
        .from(Impresora)
        .where(eq(Impresora.id, id))
        .limit(1);

      if (!existing) {
        throw new NotFoundError("Impresora no encontrada");
      }

      await db.delete(Impresora).where(eq(Impresora.id, id));
      return { ok: true, id };
    },

    async listColasLocales(): Promise<ColaImpresionLocal[]> {
      return listLocalPrinters();
    },

    async discoverImpresorasRed(
      query: DiscoverImpresorasRedQueryParsed,
      signal?: AbortSignal
    ): Promise<ResultadoDescubrimientoRed> {
      const scanResult = await discoverNetworkPrinters({
        puerto: query.puerto,
        subred: query.subred,
        signal,
      });

      const registeredTcp = await db
        .select({
          id: Impresora.id,
          nombre: Impresora.nombre,
          destino: Impresora.destino,
          puertoTcp: Impresora.puertoTcp,
        })
        .from(Impresora)
        .where(eq(Impresora.transporte, "TCP_RAW"));

      const registeredByTarget = new Map<string, { id: number; nombre: string }>();
      for (const row of registeredTcp) {
        const key = `${row.destino.trim().toLowerCase()}:${row.puertoTcp}`;
        if (!registeredByTarget.has(key)) {
          registeredByTarget.set(key, { id: row.id, nombre: row.nombre });
        }
      }

      const enriched = scanResult.dispositivos.map((item) => {
        const match = registeredByTarget.get(`${item.ip.toLowerCase()}:${item.puerto}`);
        return {
          ...item,
          impresoraRegistradaId: match?.id ?? null,
          impresoraRegistradaNombre: match?.nombre ?? null,
        };
      });

      enriched.sort((a, b) => {
        const aSuggested = a.modeloSugerido !== null ? 0 : 1;
        const bSuggested = b.modeloSugerido !== null ? 0 : 1;
        if (aSuggested !== bSuggested) return aSuggested - bSuggested;

        const aIdentified = a.nombreDetectado !== null || a.fabricante !== null ? 0 : 1;
        const bIdentified = b.nombreDetectado !== null || b.fabricante !== null ? 0 : 1;
        if (aIdentified !== bIdentified) return aIdentified - bIdentified;

        const aLat = a.latenciaMs ?? Number.POSITIVE_INFINITY;
        const bLat = b.latenciaMs ?? Number.POSITIVE_INFINITY;
        if (aLat !== bLat) return aLat - bLat;

        return (ipv4ToInt(a.ip) ?? 0) - (ipv4ToInt(b.ip) ?? 0);
      });

      return {
        ...scanResult,
        dispositivos: enriched,
      };
    },

    getConfiguracionNegocio,

    async updateConfiguracionNegocio(
      input: UpdateConfiguracionNegocioParsed
    ): Promise<ConfiguracionNegocioDTO> {
      const [existing] = await db
        .select()
        .from(ConfiguracionNegocio)
        .where(eq(ConfiguracionNegocio.id, 1))
        .limit(1);

      const values = {
        id: 1,
        nombreComercial: input.nombreComercial,
        direccion: input.direccion !== undefined ? input.direccion : (existing?.direccion ?? null),
        telefono: input.telefono !== undefined ? input.telefono : (existing?.telefono ?? null),
        pieComprobante:
          input.pieComprobante !== undefined
            ? input.pieComprobante
            : (existing?.pieComprobante ?? "¡Gracias por su preferencia!"),
        urlPortalPublico:
          input.urlPortalPublico !== undefined
            ? input.urlPortalPublico
            : (existing?.urlPortalPublico ?? null),
        logoRasterBase64:
          input.logoRasterBase64 !== undefined
            ? input.logoRasterBase64
            : (existing?.logoRasterBase64 ?? null),
        logoAnchoDots:
          input.logoAnchoDots !== undefined
            ? input.logoAnchoDots
            : (existing?.logoAnchoDots ?? null),
        logoAltoDots:
          input.logoAltoDots !== undefined
            ? input.logoAltoDots
            : (existing?.logoAltoDots ?? null),
      };

      const saved = await db
        .insert(ConfiguracionNegocio)
        .values(values)
        .onConflictDoUpdate({
          target: ConfiguracionNegocio.id,
          set: {
            nombreComercial: values.nombreComercial,
            direccion: values.direccion,
            telefono: values.telefono,
            pieComprobante: values.pieComprobante,
            urlPortalPublico: values.urlPortalPublico,
            logoRasterBase64: values.logoRasterBase64,
            logoAnchoDots: values.logoAnchoDots,
            logoAltoDots: values.logoAltoDots,
            updatedAt: new Date().toISOString(),
          },
        })
        .returning()
        .get();

      return toNegocioDTO(saved);
    },

    async testImpresora(id: number): Promise<PrintJobResult> {
      const impresora = await getImpresoraById(id);

      if (impresora.protocolo === "ESC_POS") {
        const negocio = await getConfiguracionNegocio();
        const opts = impresora.opciones as OpcionesComprobante;
        const payload = buildTestReceiptEscPos({
          impresoraNombre: impresora.nombre,
          negocio,
          anchoPapelMm: opts.anchoPapelMm,
          corteParcial: opts.corteParcial,
          abrirCajon: false,
        });

        return dispatchPayload(
          impresora,
          payload,
          `TicketFlow Prueba - ${impresora.nombre}`,
          `Comprobante de prueba enviado a "${impresora.nombre}"`
        );
      }

      const opts = impresora.opciones as OpcionesEtiqueta;
      const zpl = buildTestLabelZpl({
        impresoraNombre: impresora.nombre,
        anchoMm: opts.anchoMm,
        altoMm: opts.altoMm,
        dpi: opts.dpi,
      });

      return dispatchPayload(
        impresora,
        encodeZpl(zpl),
        `TicketFlow Prueba ZPL - ${impresora.nombre}`,
        `Etiqueta de prueba enviada a "${impresora.nombre}"`
      );
    },

    async printComprobanteVenta(
      ventaId: number,
      input: PrintComprobanteVentaParsed
    ): Promise<PrintJobResult> {
      const impresora = await resolveImpresoraForRol("COMPROBANTES", input.impresoraId);

      const venta = await db.query.Venta.findFirst({
        where: { id: ventaId },
        with: {
          detalles: {
            with: {
              variacion: {
                with: {
                  producto: true,
                },
              },
            },
          },
          cliente: true,
          usuario: { columns: { pin: false } },
        },
      });

      if (!venta) {
        throw new NotFoundError("Venta no encontrada");
      }

      const negocio = await getConfiguracionNegocio();
      const opts = impresora.opciones as OpcionesComprobante;
      const { montoEfectivo, montoTarjeta, notasLimpias } = parsePagoMixtoNotas(venta.notas);
      const metodoPago = venta.metodoPago as MetodoPagoVenta;

      const abrirCajon =
        input.abrirCajon !== undefined
          ? input.abrirCajon
          : Boolean(
              opts.abrirCajonEfectivo && (metodoPago === "EFECTIVO" || metodoPago === "MIXTO")
            );

      const payload = buildVentaReceiptEscPos({
        venta: {
          id: venta.id,
          fecha: venta.fecha,
          total: venta.total,
          metodoPago,
          cajeroNombre: venta.usuario?.nombre ?? null,
          clienteNombre: venta.cliente?.nombre ?? null,
          montoEfectivo,
          montoTarjeta,
          notas: notasLimpias,
          detalles: venta.detalles.map((d) => ({
            productoNombre: d.variacion?.producto?.nombre ?? `Variación #${d.variacionId}`,
            variacionNombre: d.variacion?.nombre ?? null,
            cantidad: d.cantidad,
            precioUnit: d.precioUnit,
            subtotal: d.subtotal,
          })),
        },
        negocio,
        anchoPapelMm: opts.anchoPapelMm,
        corteParcial: opts.corteParcial,
        abrirCajon,
        copias: input.copias,
        montoRecibido: input.montoRecibido,
        cambio: input.cambio,
      });

      return dispatchPayload(
        impresora,
        payload,
        `TicketFlow Comprobante Venta #${venta.id}`,
        `Comprobante de Venta #${venta.id} enviado a "${impresora.nombre}"`
      );
    },

    async abrirCajon(input: { impresoraId?: number }): Promise<PrintJobResult> {
      const impresora = await resolveImpresoraForRol("COMPROBANTES", input.impresoraId);
      const payload = buildCashDrawerPulseEscPos();

      return dispatchPayload(
        impresora,
        payload,
        "TicketFlow Abrir Cajón",
        `Pulso de apertura de cajón enviado a "${impresora.nombre}"`
      );
    },

    async printEtiquetaTicket(
      ticketId: number,
      input: PrintEtiquetaTicketParsed
    ): Promise<PrintJobResult> {
      const impresora = await resolveImpresoraForRol("ETIQUETAS", input.impresoraId);

      const ticket = await db.query.Ticket.findFirst({
        where: { id: ticketId },
        with: { cliente: true },
      });

      if (!ticket) {
        throw new NotFoundError("Ticket no encontrado");
      }

      const negocio = await getConfiguracionNegocio();
      const opts = impresora.opciones as OpcionesEtiqueta;
      const basePortal = opts.urlPortalBase ?? negocio.urlPortalPublico ?? null;
      const qrPayload = basePortal
        ? `${basePortal.replace(/\/+$/, "")}/${encodeURIComponent(ticket.folio)}`
        : ticket.folio;

      const zpl = buildTicketLabelZpl({
        folio: ticket.folio,
        clienteNombre: ticket.cliente?.nombre ?? "Cliente",
        dispositivo: ticket.dispositivo,
        fecha: ticket.createdAt,
        qrPayload,
        anchoMm: input.anchoMm ?? opts.anchoMm,
        altoMm: input.altoMm ?? opts.altoMm,
        dpi: opts.dpi,
        copias: input.copias,
      });

      return dispatchPayload(
        impresora,
        encodeZpl(zpl),
        `TicketFlow Etiqueta ${ticket.folio}`,
        `Etiqueta del ticket ${ticket.folio} enviada a "${impresora.nombre}"`
      );
    },

    async printEtiquetaVariacion(
      variacionId: number,
      input: PrintEtiquetaVariacionParsed
    ): Promise<PrintJobResult> {
      const impresora = await resolveImpresoraForRol("ETIQUETAS", input.impresoraId);

      const variacion = await db.query.Variacion.findFirst({
        where: { id: variacionId },
        with: { producto: true },
      });

      if (!variacion) {
        throw new NotFoundError("Variación no encontrada");
      }

      const opts = impresora.opciones as OpcionesEtiqueta;
      const zpl = buildVariacionLabelZpl({
        productoNombre: variacion.producto?.nombre ?? "Producto",
        variacionNombre: variacion.nombre,
        sku: variacion.codigo,
        precioBase: variacion.precioBase,
        incluirPrecio: input.incluirPrecio,
        anchoMm: input.anchoMm ?? opts.anchoMm,
        altoMm: input.altoMm ?? opts.altoMm,
        dpi: opts.dpi,
        copias: input.copias,
      });

      return dispatchPayload(
        impresora,
        encodeZpl(zpl),
        `TicketFlow Etiqueta SKU ${variacion.codigo}`,
        `Etiqueta de ${variacion.codigo} enviada a "${impresora.nombre}"`
      );
    },

    async printEtiquetaPersonalizada(
      input: PrintEtiquetaPersonalizadaParsed
    ): Promise<PrintJobResult> {
      const impresora = await resolveImpresoraForRol("ETIQUETAS", input.impresoraId);
      const opts = impresora.opciones as OpcionesEtiqueta;

      const zpl = buildCustomLabelZpl({
        qrContenido: input.qrContenido,
        titulo: input.titulo,
        lineas: input.lineas,
        anchoMm: input.anchoMm ?? opts.anchoMm,
        altoMm: input.altoMm ?? opts.altoMm,
        dpi: opts.dpi,
        copias: input.copias,
      });

      return dispatchPayload(
        impresora,
        encodeZpl(zpl),
        "TicketFlow Etiqueta Personalizada",
        `Etiqueta personalizada enviada a "${impresora.nombre}"`
      );
    },
  };
}

export const impresionService = createImpresionService();
