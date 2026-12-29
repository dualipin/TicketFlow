import { IMPRESORA_LIMITS } from '@ticketflow/shared';
import type {
  AbrirCajonInput,
  Impresora,
  MetodoPagoVenta,
  OpcionesComprobante,
  OpcionesEtiqueta,
  PrintComprobanteVentaInput,
  PrintEtiquetaPersonalizadaInput,
  PrintEtiquetaTicketInput,
  PrintEtiquetaVariacionInput,
  PrintJobResult,
} from '../api/types.ts';

export type ImpresoraComprobantes = Omit<
  Impresora,
  'rol' | 'protocolo' | 'opciones'
> & {
  rol: 'COMPROBANTES';
  protocolo: 'ESC_POS';
  opciones: OpcionesComprobante;
};

export type ImpresoraEtiquetas = Omit<
  Impresora,
  'rol' | 'protocolo' | 'opciones'
> & {
  rol: 'ETIQUETAS';
  protocolo: 'ZPL';
  opciones: OpcionesEtiqueta;
};

export function isImpresoraComprobantes(
  impresora: Impresora
): impresora is ImpresoraComprobantes {
  return impresora.rol === 'COMPROBANTES' && impresora.protocolo === 'ESC_POS';
}

export function isImpresoraEtiquetas(
  impresora: Impresora
): impresora is ImpresoraEtiquetas {
  return impresora.rol === 'ETIQUETAS' && impresora.protocolo === 'ZPL';
}

function pickActiveDefault<T extends Impresora>(activas: readonly T[]): T | undefined {
  if (activas.length === 0) return undefined;
  return activas.find((p) => p.esPredeterminada) ?? activas[0];
}

/**
 * Selecciona la impresora activa para comprobantes ESC/POS (p. ej. EPSON),
 * sin restringir el transporte físico (cable USB o red LAN).
 */
export function selectImpresoraComprobantes(
  impresoras: readonly Impresora[] | undefined
): ImpresoraComprobantes | undefined {
  if (!impresoras || impresoras.length === 0) return undefined;
  const activas = impresoras.filter(
    (p): p is ImpresoraComprobantes => p.activa && isImpresoraComprobantes(p)
  );
  return pickActiveDefault(activas);
}

/**
 * Selecciona la impresora activa para etiquetas adheribles ZPL (p. ej. Ribetec),
 * sin restringir el transporte físico (red LAN o cable USB).
 */
export function selectImpresoraEtiquetas(
  impresoras: readonly Impresora[] | undefined
): ImpresoraEtiquetas | undefined {
  if (!impresoras || impresoras.length === 0) return undefined;
  const activas = impresoras.filter(
    (p): p is ImpresoraEtiquetas => p.activa && isImpresoraEtiquetas(p)
  );
  return pickActiveDefault(activas);
}

export function formatTransporteLabel(
  impresora: Pick<Impresora, 'transporte' | 'destino' | 'puertoTcp'>
): string {
  if (impresora.transporte === 'WINDOWS_SPOOLER') {
    return 'Cable USB';
  }
  return `Red LAN (${impresora.destino}:${impresora.puertoTcp})`;
}

export function formatImpresoraResumen(
  impresora: Pick<Impresora, 'nombre' | 'transporte' | 'destino' | 'puertoTcp'>
): string {
  return `${impresora.nombre} · ${formatTransporteLabel(impresora)}`;
}

export function buildErrorDescription(
  impresora: Pick<Impresora, 'nombre' | 'transporte' | 'destino' | 'puertoTcp'>,
  err: unknown
): string {
  const rawMessage =
    err instanceof Error && err.message.trim().length > 0
      ? err.message.trim()
      : null;

  const fallbackHint =
    impresora.transporte === 'WINDOWS_SPOOLER'
      ? 'Verifica la conexión por cable USB y la cola de Windows.'
      : 'Verifica la conexión de red LAN de la impresora.';

  return `${formatImpresoraResumen(impresora)} — ${rawMessage ?? fallbackHint}`;
}

function clampCopias(raw: unknown, max: number): number {
  const parsed =
    typeof raw === 'number'
      ? Math.trunc(raw)
      : typeof raw === 'string'
        ? Number.parseInt(raw, 10)
        : 1;

  if (!Number.isFinite(parsed) || Number.isNaN(parsed)) {
    return 1;
  }
  return Math.max(1, Math.min(max, parsed));
}

export function clampCopiasEtiquetaTicket(raw: unknown): number {
  return clampCopias(raw, IMPRESORA_LIMITS.MAX_COPIAS_ETIQUETA_TICKET);
}

export function clampCopiasEtiquetaVariacion(raw: unknown): number {
  return clampCopias(raw, IMPRESORA_LIMITS.MAX_COPIAS_ETIQUETA_VARIACION);
}

export function clampCopiasEtiquetaPersonalizada(raw: unknown): number {
  return clampCopias(raw, IMPRESORA_LIMITS.MAX_COPIAS_ETIQUETA_PERSONALIZADA);
}

export function buildVentaPrintPayload(params: {
  impresoraId: number;
  metodoPago?: MetodoPagoVenta;
  montoRecibido?: number;
  cambio?: number;
  abrirCajon?: boolean;
}): PrintComprobanteVentaInput {
  const payload: PrintComprobanteVentaInput = {
    impresoraId: params.impresoraId,
  };

  if (params.abrirCajon !== undefined) {
    payload.abrirCajon = params.abrirCajon;
  }

  if (params.metodoPago === 'EFECTIVO') {
    if (params.montoRecibido !== undefined) {
      payload.montoRecibido = params.montoRecibido;
    }
    if (params.cambio !== undefined) {
      payload.cambio = params.cambio;
    }
  }

  return payload;
}

export interface PrintNotifier {
  success: (message: string, description?: string) => void;
  info: (message: string, description?: string) => void;
  error: (
    message: string,
    options?: { description?: string; onRetry?: () => void }
  ) => void;
}

export interface PrintTransportAdapter {
  printComprobanteVenta: (
    ventaId: number,
    payload: PrintComprobanteVentaInput
  ) => Promise<PrintJobResult>;
  abrirCajon: (payload: AbrirCajonInput) => Promise<PrintJobResult>;
  printEtiquetaTicket: (
    ticketId: number,
    payload: PrintEtiquetaTicketInput
  ) => Promise<PrintJobResult>;
  printEtiquetaVariacion: (
    variacionId: number,
    payload: PrintEtiquetaVariacionInput
  ) => Promise<PrintJobResult>;
  printEtiquetaPersonalizada: (
    payload: PrintEtiquetaPersonalizadaInput
  ) => Promise<PrintJobResult>;
}

export interface CreatePrintDispatcherOptions {
  getImpresoras: () => readonly Impresora[] | undefined;
  transport: PrintTransportAdapter;
  notifier: PrintNotifier;
  browserPrint?: () => void;
}

export interface ImprimirVentaOptions {
  metodoPago?: MetodoPagoVenta;
  montoRecibido?: number;
  cambio?: number;
  abrirCajon?: boolean;
  fallbackNavegador?: boolean;
  silentSuccess?: boolean;
  onSuccess?: (result: PrintJobResult) => void;
}

export interface AutoImprimirVentaOptions {
  metodoPago?: MetodoPagoVenta;
  montoRecibido?: number;
  cambio?: number;
}

export interface AbrirCajonOptions {
  onSuccess?: (result: PrintJobResult) => void;
}

export interface ImprimirEtiquetaTicketOptions {
  copias?: number | string;
  silentSuccess?: boolean;
  onSuccess?: (result: PrintJobResult) => void;
}

export interface ImprimirEtiquetaVariacionOptions {
  sku?: string;
  copias?: number | string;
  incluirPrecio?: boolean;
  onSuccess?: (result: PrintJobResult) => void;
}

export interface ImprimirEtiquetaPersonalizadaOptions {
  onSuccess?: (result: PrintJobResult) => void;
}

/**
 * Crea el despachador operativo de impresión térmica con dos canales estrictos:
 * - `comprobantes`: exclusivo para rol `COMPROBANTES` (ESC/POS).
 * - `etiquetas`: exclusivo para rol `ETIQUETAS` (ZPL).
 */
export function createPrintDispatcher(options: CreatePrintDispatcherOptions) {
  const { getImpresoras, transport, notifier, browserPrint } = options;

  async function runWithRetry(params: {
    impresora: Impresora;
    execute: () => Promise<PrintJobResult>;
    errorTitle: string;
    silentSuccess?: boolean;
    onSuccess?: (result: PrintJobResult) => void;
  }): Promise<PrintJobResult | null> {
    const attempt = async (): Promise<PrintJobResult | null> => {
      try {
        const result = await params.execute();
        if (!params.silentSuccess) {
          notifier.success(result.mensaje);
        }
        params.onSuccess?.(result);
        return result;
      } catch (err) {
        notifier.error(params.errorTitle, {
          description: buildErrorDescription(params.impresora, err),
          onRetry: () => {
            void attempt();
          },
        });
        return null;
      }
    };

    return attempt();
  }

  const comprobantes = {
    async imprimirVenta(
      ventaId: number,
      opts: ImprimirVentaOptions = {}
    ): Promise<PrintJobResult | null> {
      const impresora = selectImpresoraComprobantes(getImpresoras());
      if (!impresora) {
        if (opts.fallbackNavegador && browserPrint) {
          notifier.info(
            'Sin impresora de comprobantes activa',
            'Usando el diálogo de impresión del navegador.'
          );
          browserPrint();
          return null;
        }
        notifier.error('Sin impresora de comprobantes activa', {
          description: 'Configura una impresora ESC/POS activa en Impresión.',
        });
        return null;
      }

      const payload = buildVentaPrintPayload({
        impresoraId: impresora.id,
        metodoPago: opts.metodoPago,
        montoRecibido: opts.montoRecibido,
        cambio: opts.cambio,
        abrirCajon: opts.abrirCajon,
      });

      return runWithRetry({
        impresora,
        execute: () => transport.printComprobanteVenta(ventaId, payload),
        errorTitle: 'No se pudo imprimir el comprobante',
        silentSuccess: opts.silentSuccess,
        onSuccess: opts.onSuccess,
      });
    },

    async autoImprimirVentaSiAplica(
      ventaId: number,
      opts: AutoImprimirVentaOptions = {}
    ): Promise<PrintJobResult | null> {
      const impresora = selectImpresoraComprobantes(getImpresoras());
      if (!impresora || !impresora.opciones.autoImprimirVenta) {
        return null;
      }
      return comprobantes.imprimirVenta(ventaId, {
        ...opts,
        silentSuccess: true,
      });
    },

    async abrirCajon(opts: AbrirCajonOptions = {}): Promise<PrintJobResult | null> {
      const impresora = selectImpresoraComprobantes(getImpresoras());
      if (!impresora) {
        notifier.error('Sin impresora de comprobantes activa', {
          description:
            'El cajón de dinero requiere una impresora de comprobantes (ESC/POS) activa.',
        });
        return null;
      }

      return runWithRetry({
        impresora,
        execute: () => transport.abrirCajon({ impresoraId: impresora.id }),
        errorTitle: 'No se pudo abrir el cajón',
        onSuccess: opts.onSuccess,
      });
    },
  };

  const etiquetas = {
    async imprimirTicket(
      ticketId: number,
      opts: ImprimirEtiquetaTicketOptions = {}
    ): Promise<PrintJobResult | null> {
      const impresora = selectImpresoraEtiquetas(getImpresoras());
      if (!impresora) {
        notifier.error('Sin impresora de etiquetas activa', {
          description:
            'Configura una impresora de etiquetas adheribles (ZPL) activa en Impresión.',
        });
        return null;
      }

      const payload: PrintEtiquetaTicketInput = {
        impresoraId: impresora.id,
        copias: clampCopiasEtiquetaTicket(opts.copias),
      };

      return runWithRetry({
        impresora,
        execute: () => transport.printEtiquetaTicket(ticketId, payload),
        errorTitle: 'No se pudo imprimir la etiqueta del ticket',
        silentSuccess: opts.silentSuccess,
        onSuccess: opts.onSuccess,
      });
    },

    async autoImprimirTicketSiAplica(
      ticketId: number
    ): Promise<PrintJobResult | null> {
      const impresora = selectImpresoraEtiquetas(getImpresoras());
      if (!impresora || !impresora.opciones.autoImprimirTicket) {
        return null;
      }
      return etiquetas.imprimirTicket(ticketId, {
        copias: 1,
        silentSuccess: true,
      });
    },

    async imprimirVariacion(
      variacionId: number,
      opts: ImprimirEtiquetaVariacionOptions = {}
    ): Promise<PrintJobResult | null> {
      const impresora = selectImpresoraEtiquetas(getImpresoras());
      if (!impresora) {
        notifier.error('Sin impresora de etiquetas activa', {
          description:
            'Configura una impresora de etiquetas adheribles (ZPL) activa en Impresión.',
        });
        return null;
      }

      const payload: PrintEtiquetaVariacionInput = {
        impresoraId: impresora.id,
        copias: clampCopiasEtiquetaVariacion(opts.copias),
        incluirPrecio: opts.incluirPrecio,
      };

      return runWithRetry({
        impresora,
        execute: () => transport.printEtiquetaVariacion(variacionId, payload),
        errorTitle: opts.sku
          ? `No se pudo imprimir etiqueta de ${opts.sku}`
          : 'No se pudo imprimir la etiqueta',
        onSuccess: opts.onSuccess,
      });
    },

    async imprimirPersonalizada(
      payload: Omit<PrintEtiquetaPersonalizadaInput, 'impresoraId'>,
      opts: ImprimirEtiquetaPersonalizadaOptions = {}
    ): Promise<PrintJobResult | null> {
      const impresora = selectImpresoraEtiquetas(getImpresoras());
      if (!impresora) {
        notifier.error('Sin impresora de etiquetas activa', {
          description:
            'Configura una impresora de etiquetas adheribles (ZPL) activa en Impresión.',
        });
        return null;
      }

      const normalizedPayload: PrintEtiquetaPersonalizadaInput = {
        ...payload,
        impresoraId: impresora.id,
        copias: clampCopiasEtiquetaPersonalizada(payload.copias),
      };

      return runWithRetry({
        impresora,
        execute: () => transport.printEtiquetaPersonalizada(normalizedPayload),
        errorTitle: 'No se pudo imprimir la etiqueta',
        onSuccess: opts.onSuccess,
      });
    },
  };

  return { comprobantes, etiquetas };
}
