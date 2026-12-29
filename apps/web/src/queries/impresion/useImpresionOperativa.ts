import { useMemo } from 'react';
import { toast } from 'sonner';
import {
  createPrintDispatcher,
  formatImpresoraResumen,
  selectImpresoraComprobantes,
  selectImpresoraEtiquetas,
  type AbrirCajonOptions,
  type AutoImprimirVentaOptions,
  type ImpresoraComprobantes,
  type ImpresoraEtiquetas,
  type ImprimirEtiquetaPersonalizadaOptions,
  type ImprimirEtiquetaTicketOptions,
  type ImprimirEtiquetaVariacionOptions,
  type ImprimirVentaOptions,
  type PrintNotifier,
  type PrintTransportAdapter,
} from '../../lib/impresion-dispatch.ts';
import type {
  PrintEtiquetaPersonalizadaInput,
  PrintJobResult,
} from '../../api/types.ts';
import {
  useAbrirCajon,
  usePrintComprobanteVenta,
  usePrintEtiquetaPersonalizada,
  usePrintEtiquetaTicket,
  usePrintEtiquetaVariacion,
} from './mutations.ts';
import { useImpresoras } from './queries.ts';

const sonnerNotifier: PrintNotifier = {
  success: (message, description) => {
    toast.success(message, description ? { description } : undefined);
  },
  info: (message, description) => {
    toast.info(message, description ? { description } : undefined);
  },
  error: (message, opts) => {
    toast.error(message, {
      description: opts?.description,
      action: opts?.onRetry
        ? { label: 'Reintentar', onClick: opts.onRetry }
        : undefined,
    });
  },
};

export interface CanalComprobantesOperativo {
  impresora: ImpresoraComprobantes | undefined;
  disponible: boolean;
  autoImprimirVenta: boolean;
  resumenDestino: string | null;
  isPrintingVenta: boolean;
  isOpeningCajon: boolean;
  imprimirVenta: (
    ventaId: number,
    options?: ImprimirVentaOptions
  ) => Promise<PrintJobResult | null>;
  autoImprimirVentaSiAplica: (
    ventaId: number,
    options?: AutoImprimirVentaOptions
  ) => Promise<PrintJobResult | null>;
  abrirCajon: (options?: AbrirCajonOptions) => Promise<PrintJobResult | null>;
}

export interface CanalEtiquetasOperativo {
  impresora: ImpresoraEtiquetas | undefined;
  disponible: boolean;
  autoImprimirTicket: boolean;
  resumenDestino: string | null;
  isPrintingTicket: boolean;
  isPrintingVariacion: boolean;
  isPrintingPersonalizada: boolean;
  imprimirTicket: (
    ticketId: number,
    options?: ImprimirEtiquetaTicketOptions
  ) => Promise<PrintJobResult | null>;
  autoImprimirTicketSiAplica: (
    ticketId: number
  ) => Promise<PrintJobResult | null>;
  imprimirVariacion: (
    variacionId: number,
    options?: ImprimirEtiquetaVariacionOptions
  ) => Promise<PrintJobResult | null>;
  imprimirPersonalizada: (
    payload: Omit<PrintEtiquetaPersonalizadaInput, 'impresoraId'>,
    options?: ImprimirEtiquetaPersonalizadaOptions
  ) => Promise<PrintJobResult | null>;
}

export interface ImpresionOperativaResult {
  isLoadingImpresoras: boolean;
  comprobantes: CanalComprobantesOperativo;
  etiquetas: CanalEtiquetasOperativo;
}

/**
 * Hook único para toda operación de impresión térmica en el frontend.
 * Expone dos canales aislados (`comprobantes` ESC/POS y `etiquetas` ZPL)
 * sin restringir el transporte físico (cable USB o red LAN).
 */
export function useImpresionOperativa(): ImpresionOperativaResult {
  const { data: impresoras, isLoading: isLoadingImpresoras } = useImpresoras();
  const printVentaMutation = usePrintComprobanteVenta();
  const abrirCajonMutation = useAbrirCajon();
  const printTicketMutation = usePrintEtiquetaTicket();
  const printVariacionMutation = usePrintEtiquetaVariacion();
  const printPersonalizadaMutation = usePrintEtiquetaPersonalizada();

  const printVentaMutateAsync = printVentaMutation.mutateAsync;
  const abrirCajonMutateAsync = abrirCajonMutation.mutateAsync;
  const printTicketMutateAsync = printTicketMutation.mutateAsync;
  const printVariacionMutateAsync = printVariacionMutation.mutateAsync;
  const printPersonalizadaMutateAsync = printPersonalizadaMutation.mutateAsync;

  const impresoraComprobantes = useMemo(
    () => selectImpresoraComprobantes(impresoras),
    [impresoras]
  );

  const impresoraEtiquetas = useMemo(
    () => selectImpresoraEtiquetas(impresoras),
    [impresoras]
  );

  const dispatcher = useMemo(() => {
    const transport: PrintTransportAdapter = {
      printComprobanteVenta: (ventaId, payload) =>
        printVentaMutateAsync({ ventaId, payload }),
      abrirCajon: (payload) => abrirCajonMutateAsync(payload),
      printEtiquetaTicket: (ticketId, payload) =>
        printTicketMutateAsync({ ticketId, payload }),
      printEtiquetaVariacion: (variacionId, payload) =>
        printVariacionMutateAsync({ variacionId, payload }),
      printEtiquetaPersonalizada: (payload) =>
        printPersonalizadaMutateAsync(payload),
    };

    return createPrintDispatcher({
      getImpresoras: () => impresoras,
      transport,
      notifier: sonnerNotifier,
      browserPrint: () => {
        window.print();
      },
    });
  }, [
    impresoras,
    printVentaMutateAsync,
    abrirCajonMutateAsync,
    printTicketMutateAsync,
    printVariacionMutateAsync,
    printPersonalizadaMutateAsync,
  ]);

  return {
    isLoadingImpresoras,
    comprobantes: {
      impresora: impresoraComprobantes,
      disponible: Boolean(impresoraComprobantes),
      autoImprimirVenta: Boolean(impresoraComprobantes?.opciones.autoImprimirVenta),
      resumenDestino: impresoraComprobantes
        ? formatImpresoraResumen(impresoraComprobantes)
        : null,
      isPrintingVenta: printVentaMutation.isPending,
      isOpeningCajon: abrirCajonMutation.isPending,
      imprimirVenta: dispatcher.comprobantes.imprimirVenta,
      autoImprimirVentaSiAplica: dispatcher.comprobantes.autoImprimirVentaSiAplica,
      abrirCajon: dispatcher.comprobantes.abrirCajon,
    },
    etiquetas: {
      impresora: impresoraEtiquetas,
      disponible: Boolean(impresoraEtiquetas),
      autoImprimirTicket: Boolean(impresoraEtiquetas?.opciones.autoImprimirTicket),
      resumenDestino: impresoraEtiquetas
        ? formatImpresoraResumen(impresoraEtiquetas)
        : null,
      isPrintingTicket: printTicketMutation.isPending,
      isPrintingVariacion: printVariacionMutation.isPending,
      isPrintingPersonalizada: printPersonalizadaMutation.isPending,
      imprimirTicket: dispatcher.etiquetas.imprimirTicket,
      autoImprimirTicketSiAplica: dispatcher.etiquetas.autoImprimirTicketSiAplica,
      imprimirVariacion: dispatcher.etiquetas.imprimirVariacion,
      imprimirPersonalizada: dispatcher.etiquetas.imprimirPersonalizada,
    },
  };
}
