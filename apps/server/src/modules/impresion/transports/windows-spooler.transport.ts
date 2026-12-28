import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { dlopen, FFIType, ptr } from "bun:ffi";
import type { ColaImpresionLocal, TransporteImpresora } from "@ticketflow/shared";
import { BadRequestError, PrinterError } from "../../../lib/errors.ts";
import type { RawTransport, RawTransportSendOptions } from "./raw-transport.ts";

const execFileAsync = promisify(execFile);

export interface WindowsSpoolerTransportOptions {
  printerName: string;
}

const PRINTER_STATUS_LABELS: Record<number, string> = {
  0: "Normal",
  1: "Pausada",
  2: "Error",
  3: "Eliminando",
  4: "Atasco de papel",
  5: "Sin papel",
  6: "Alimentación manual",
  7: "Problema de papel",
  8: "Desconectada",
  9: "E/S activa",
  10: "Ocupada",
  11: "Imprimiendo",
  12: "Bandeja llena",
  13: "No disponible",
  14: "Esperando",
  15: "Procesando",
  16: "Inicializando",
  17: "Calentando",
  18: "Tóner bajo",
  19: "Sin tóner",
  20: "Error de página",
  21: "Intervención requerida",
  22: "Sin memoria",
  23: "Tapa abierta",
};

export function toUtf16LeNullTerminated(value: string): Uint8Array {
  return Uint8Array.from(Buffer.from(`${value}\0`, "utf16le"));
}

function normalizePrinterStatus(status: unknown): string | null {
  if (typeof status === "number" && Number.isFinite(status)) {
    return PRINTER_STATUS_LABELS[status] ?? `Estado ${status}`;
  }
  if (typeof status === "string") {
    const trimmed = status.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  return null;
}

function normalizeOptionalString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function parseWindowsPrintersJson(stdout: string): ColaImpresionLocal[] {
  const trimmed = stdout.trim();
  if (!trimmed) {
    return [];
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new PrinterError(
      "Respuesta inválida al consultar las colas de impresión de Windows",
      503
    );
  }

  const list = Array.isArray(parsed) ? parsed : [parsed];
  const result: ColaImpresionLocal[] = [];

  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const nombre = normalizeOptionalString(record.Name);
    if (!nombre) continue;

    result.push({
      nombre,
      puerto: normalizeOptionalString(record.PortName),
      driver: normalizeOptionalString(record.DriverName),
      estado: normalizePrinterStatus(record.PrinterStatus),
    });
  }

  return result;
}

interface WinSpoolApi {
  OpenPrinterW: (
    pPrinterName: Uint8Array,
    phPrinter: BigUint64Array,
    pDefault: null
  ) => number;
  StartDocPrinterW: (
    hPrinter: bigint,
    level: number,
    pDocInfo: BigUint64Array
  ) => number;
  StartPagePrinter: (hPrinter: bigint) => number;
  WritePrinter: (
    hPrinter: bigint,
    pBuf: Uint8Array,
    cbBuf: number,
    pcWritten: Uint32Array
  ) => number;
  EndPagePrinter: (hPrinter: bigint) => number;
  EndDocPrinter: (hPrinter: bigint) => number;
  ClosePrinter: (hPrinter: bigint) => number;
  GetLastError: () => number;
}

let cachedWinSpoolApi: WinSpoolApi | null = null;

function getWinSpoolApi(): WinSpoolApi {
  if (cachedWinSpoolApi) {
    return cachedWinSpoolApi;
  }

  const winspool = dlopen("winspool.drv", {
    OpenPrinterW: {
      args: [FFIType.ptr, FFIType.ptr, FFIType.ptr],
      returns: FFIType.i32,
    },
    StartDocPrinterW: {
      args: [FFIType.ptr, FFIType.u32, FFIType.ptr],
      returns: FFIType.u32,
    },
    StartPagePrinter: {
      args: [FFIType.ptr],
      returns: FFIType.i32,
    },
    WritePrinter: {
      args: [FFIType.ptr, FFIType.ptr, FFIType.u32, FFIType.ptr],
      returns: FFIType.i32,
    },
    EndPagePrinter: {
      args: [FFIType.ptr],
      returns: FFIType.i32,
    },
    EndDocPrinter: {
      args: [FFIType.ptr],
      returns: FFIType.i32,
    },
    ClosePrinter: {
      args: [FFIType.ptr],
      returns: FFIType.i32,
    },
  });

  const kernel32 = dlopen("kernel32.dll", {
    GetLastError: {
      args: [],
      returns: FFIType.u32,
    },
  });

  cachedWinSpoolApi = {
    OpenPrinterW: winspool.symbols.OpenPrinterW,
    StartDocPrinterW: winspool.symbols.StartDocPrinterW,
    StartPagePrinter: winspool.symbols.StartPagePrinter,
    WritePrinter: winspool.symbols.WritePrinter,
    EndPagePrinter: winspool.symbols.EndPagePrinter,
    EndDocPrinter: winspool.symbols.EndDocPrinter,
    ClosePrinter: winspool.symbols.ClosePrinter,
    GetLastError: kernel32.symbols.GetLastError,
  };

  return cachedWinSpoolApi;
}

export class WindowsSpoolerTransport implements RawTransport {
  public readonly kind: TransporteImpresora = "WINDOWS_SPOOLER";
  public readonly printerName: string;

  constructor(options: WindowsSpoolerTransportOptions) {
    const printerName = options.printerName.trim();
    if (!printerName) {
      throw new BadRequestError("El nombre de la cola de impresión de Windows es obligatorio");
    }
    this.printerName = printerName;
  }

  public async send(payload: Uint8Array, options?: RawTransportSendOptions): Promise<void> {
    if (process.platform !== "win32") {
      throw new PrinterError(
        "El transporte WINDOWS_SPOOLER solo está disponible en Windows",
        503,
        { platform: process.platform }
      );
    }

    if (payload.byteLength === 0) {
      return;
    }

    const api = getWinSpoolApi();
    const printerNameBuf = toUtf16LeNullTerminated(this.printerName);
    const handleBuf = new BigUint64Array(1);

    const opened = api.OpenPrinterW(printerNameBuf, handleBuf, null);
    if (opened === 0 || handleBuf[0] === 0n) {
      const win32Error = api.GetLastError();
      throw new PrinterError(
        `No se pudo abrir la cola de impresión "${this.printerName}". Verifica el nombre exacto en Windows.`,
        503,
        {
          step: "OpenPrinterW",
          printerName: this.printerName,
          win32Error,
        }
      );
    }

    const hPrinter = handleBuf[0]!;
    let docStarted = false;
    let pageStarted = false;

    const docNameBuf = toUtf16LeNullTerminated(options?.docName ?? "TicketFlow RAW");
    const datatypeBuf = toUtf16LeNullTerminated("RAW");
    const docInfo = new BigUint64Array(3);
    docInfo[0] = BigInt(ptr(docNameBuf));
    docInfo[1] = 0n;
    docInfo[2] = BigInt(ptr(datatypeBuf));

    try {
      const jobId = api.StartDocPrinterW(hPrinter, 1, docInfo);
      if (jobId === 0) {
        const win32Error = api.GetLastError();
        throw new PrinterError(
          `No se pudo iniciar el trabajo RAW en la impresora "${this.printerName}"`,
          502,
          {
            step: "StartDocPrinterW",
            printerName: this.printerName,
            win32Error,
          }
        );
      }
      docStarted = true;

      if (api.StartPagePrinter(hPrinter) === 0) {
        const win32Error = api.GetLastError();
        throw new PrinterError(
          `No se pudo iniciar la página RAW en la impresora "${this.printerName}"`,
          502,
          {
            step: "StartPagePrinter",
            printerName: this.printerName,
            win32Error,
          }
        );
      }
      pageStarted = true;

      const writtenBuf = new Uint32Array(1);
      let offset = 0;

      while (offset < payload.byteLength) {
        writtenBuf[0] = 0;
        const chunk = offset === 0 ? payload : payload.subarray(offset);
        const ok = api.WritePrinter(hPrinter, chunk, chunk.byteLength, writtenBuf);
        const bytesWritten = writtenBuf[0]!;

        if (ok === 0 || bytesWritten === 0) {
          const win32Error = api.GetLastError();
          throw new PrinterError(
            `Error al escribir bytes RAW en la impresora "${this.printerName}"`,
            502,
            {
              step: "WritePrinter",
              printerName: this.printerName,
              offset,
              totalBytes: payload.byteLength,
              win32Error,
            }
          );
        }

        offset += bytesWritten;
      }

      if (api.EndPagePrinter(hPrinter) === 0) {
        const win32Error = api.GetLastError();
        pageStarted = false;
        throw new PrinterError(
          `No se pudo finalizar la página RAW en la impresora "${this.printerName}"`,
          502,
          {
            step: "EndPagePrinter",
            printerName: this.printerName,
            win32Error,
          }
        );
      }
      pageStarted = false;

      if (api.EndDocPrinter(hPrinter) === 0) {
        const win32Error = api.GetLastError();
        docStarted = false;
        throw new PrinterError(
          `No se pudo finalizar el documento RAW en la impresora "${this.printerName}"`,
          502,
          {
            step: "EndDocPrinter",
            printerName: this.printerName,
            win32Error,
          }
        );
      }
      docStarted = false;
    } finally {
      // Mantener buffers vivos hasta el cierre de la llamada nativa
      void docNameBuf;
      void datatypeBuf;
      void docInfo;
      if (pageStarted) {
        api.EndPagePrinter(hPrinter);
      }
      if (docStarted) {
        api.EndDocPrinter(hPrinter);
      }
      api.ClosePrinter(hPrinter);
    }
  }
}

export async function listWindowsPrinters(): Promise<ColaImpresionLocal[]> {
  if (process.platform !== "win32") {
    return [];
  }

  try {
    const { stdout } = await execFileAsync(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; Get-Printer | Select-Object Name,PortName,DriverName,PrinterStatus | ConvertTo-Json -Compress",
      ],
      {
        windowsHide: true,
        timeout: 5000,
        maxBuffer: 1024 * 1024,
      }
    );

    return parseWindowsPrintersJson(stdout);
  } catch (err) {
    if (err instanceof PrinterError) {
      throw err;
    }
    const message = err instanceof Error ? err.message : String(err);
    throw new PrinterError(
      "No se pudieron consultar las colas de impresión de Windows",
      503,
      { cause: message }
    );
  }
}
