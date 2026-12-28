import { IMPRESORA_LIMITS, type TransporteImpresora } from "@ticketflow/shared";
import { BadRequestError } from "../../../lib/errors.ts";
import {
  DEFAULT_TCP_TIMEOUT_MS,
  TcpRawTransport,
  type TcpRawTransportOptions,
} from "./tcp-raw.transport.ts";
import {
  WindowsSpoolerTransport,
  listWindowsPrinters,
  parseWindowsPrintersJson,
  toUtf16LeNullTerminated,
  type WindowsSpoolerTransportOptions,
} from "./windows-spooler.transport.ts";

export interface RawTransportSendOptions {
  docName?: string;
}

export interface RawTransport {
  readonly kind: TransporteImpresora;
  send(payload: Uint8Array, options?: RawTransportSendOptions): Promise<void>;
}

export interface TransportTarget {
  transporte: TransporteImpresora;
  destino: string;
  puertoTcp?: number | null;
}

export type TransportFactory = (target: TransportTarget) => RawTransport;

export function createTransport(target: TransportTarget): RawTransport {
  if (target.transporte === "TCP_RAW") {
    return new TcpRawTransport({
      host: target.destino,
      port: target.puertoTcp ?? IMPRESORA_LIMITS.TCP_PORT_DEFAULT,
    });
  }

  if (target.transporte === "WINDOWS_SPOOLER") {
    return new WindowsSpoolerTransport({
      printerName: target.destino,
    });
  }

  throw new BadRequestError(`Transporte de impresora no soportado: ${String(target.transporte)}`);
}

export {
  DEFAULT_TCP_TIMEOUT_MS,
  TcpRawTransport,
  WindowsSpoolerTransport,
  listWindowsPrinters,
  parseWindowsPrintersJson,
  toUtf16LeNullTerminated,
  type TcpRawTransportOptions,
  type WindowsSpoolerTransportOptions,
};
