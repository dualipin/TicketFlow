import { Socket } from "node:net";
import { IMPRESORA_LIMITS, type TransporteImpresora } from "@ticketflow/shared";
import { BadRequestError, PrinterError } from "../../../lib/errors.ts";
import type { RawTransport, RawTransportSendOptions } from "./raw-transport.ts";

export const DEFAULT_TCP_TIMEOUT_MS = 5000;

export interface TcpRawTransportOptions {
  host: string;
  port?: number;
  timeoutMs?: number;
  createSocket?: () => Socket;
}

const UNAVAILABLE_CODES = new Set([
  "ECONNREFUSED",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ETIMEDOUT",
  "ENOTFOUND",
]);

export class TcpRawTransport implements RawTransport {
  public readonly kind: TransporteImpresora = "TCP_RAW";
  public readonly host: string;
  public readonly port: number;
  public readonly timeoutMs: number;
  private readonly createSocket: () => Socket;

  constructor(options: TcpRawTransportOptions) {
    const host = options.host.trim();
    if (!host) {
      throw new BadRequestError("El host/IP de la impresora TCP es obligatorio");
    }

    const port = options.port ?? IMPRESORA_LIMITS.TCP_PORT_DEFAULT;
    if (
      !Number.isInteger(port) ||
      port < IMPRESORA_LIMITS.TCP_PORT_MIN ||
      port > IMPRESORA_LIMITS.TCP_PORT_MAX
    ) {
      throw new BadRequestError(
        `Puerto TCP inválido: ${port}. Debe estar entre ${IMPRESORA_LIMITS.TCP_PORT_MIN} y ${IMPRESORA_LIMITS.TCP_PORT_MAX}`
      );
    }

    const timeoutMs = options.timeoutMs ?? DEFAULT_TCP_TIMEOUT_MS;
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
      throw new BadRequestError("El timeout TCP debe ser un número positivo");
    }

    this.host = host;
    this.port = port;
    this.timeoutMs = timeoutMs;
    this.createSocket = options.createSocket ?? (() => new Socket());
  }

  public send(payload: Uint8Array, _options?: RawTransportSendOptions): Promise<void> {
    if (payload.byteLength === 0) {
      return Promise.resolve();
    }

    return new Promise<void>((resolve, reject) => {
      const socket = this.createSocket();
      let settled = false;

      const onTimeout = () => {
        if (settled) return;
        settled = true;
        cleanup();
        socket.destroy();
        reject(
          new PrinterError(
            `Tiempo de espera agotado al conectar con la impresora ${this.host}:${this.port}`,
            503,
            {
              code: "ETIMEDOUT",
              host: this.host,
              port: this.port,
              timeoutMs: this.timeoutMs,
            }
          )
        );
      };

      const onError = (err: NodeJS.ErrnoException) => {
        if (settled) return;
        settled = true;
        cleanup();
        socket.destroy();

        const code = err.code ?? "TCP_ERROR";
        const isUnavailable = UNAVAILABLE_CODES.has(code);
        const statusCode: 502 | 503 = isUnavailable ? 503 : 502;
        const message = isUnavailable
          ? `No se pudo conectar con la impresora en ${this.host}:${this.port} (${code})`
          : `Error al enviar datos a la impresora en ${this.host}:${this.port}: ${err.message}`;

        reject(
          new PrinterError(message, statusCode, {
            code,
            host: this.host,
            port: this.port,
            cause: err.message,
          })
        );
      };

      const onConnect = () => {
        if (settled) return;
        socket.end(payload);
      };

      const onFinish = () => {
        if (settled) return;
        settled = true;
        cleanup();
        socket.unref();
        resolve();
      };

      const cleanup = () => {
        socket.setTimeout(0);
        socket.off("timeout", onTimeout);
        socket.off("error", onError);
        socket.off("connect", onConnect);
        socket.off("finish", onFinish);
      };

      socket.setTimeout(this.timeoutMs);
      socket.on("timeout", onTimeout);
      socket.on("error", onError);
      socket.on("connect", onConnect);
      socket.on("finish", onFinish);
      socket.connect({ host: this.host, port: this.port });
    });
  }
}
