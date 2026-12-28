import { describe, expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import { createServer, type AddressInfo, type Socket } from "node:net";
import { PrinterError } from "../../../lib/errors.ts";
import {
  TcpRawTransport,
  WindowsSpoolerTransport,
  createTransport,
  parseWindowsPrintersJson,
  toUtf16LeNullTerminated,
} from "./raw-transport.ts";

class FakeTimeoutSocket extends EventEmitter {
  public destroyed = false;
  public timeoutValue = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  public setTimeout(ms: number): this {
    this.timeoutValue = ms;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (ms > 0) {
      this.timer = setTimeout(() => {
        this.emit("timeout");
      }, ms);
    }
    return this;
  }

  public connect(_opts: { host: string; port: number }): this {
    // Intencionalmente nunca emite "connect" para disparar el timeout de forma determinista
    return this;
  }

  public destroy(): this {
    this.destroyed = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    return this;
  }

  public unref(): this {
    return this;
  }

  public end(): this {
    return this;
  }
}

async function getUnusedPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address() as AddressInfo;
      server.close((closeErr) => {
        if (closeErr) reject(closeErr);
        else resolve(addr.port);
      });
    });
  });
}

describe("Transportes RAW", () => {
  test("TcpRawTransport envía exactamente los bytes binarios al servidor TCP", async () => {
    const receivedChunks: Uint8Array[] = [];
    const server = createServer((socket) => {
      socket.on("data", (chunk: Buffer) => {
        receivedChunks.push(Uint8Array.from(chunk));
      });
    });

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });

    const address = server.address() as AddressInfo;
    const payload = Uint8Array.from([
      0x1b, 0x40, 0x1b, 0x74, 0x13, 0x00, 0x1d, 0x56, 0x42, 0x03,
      ...new TextEncoder().encode("TicketFlow áéíóú ñ\n"),
    ]);

    try {
      const transport = new TcpRawTransport({
        host: "127.0.0.1",
        port: address.port,
        timeoutMs: 2000,
      });

      const serverDone = new Promise<void>((resolve) => {
        server.once("connection", (socket) => {
          socket.once("end", () => resolve());
        });
      });

      await transport.send(payload);
      await serverDone;

      const totalLength = receivedChunks.reduce((acc, c) => acc + c.byteLength, 0);
      const merged = new Uint8Array(totalLength);
      let offset = 0;
      for (const chunk of receivedChunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
      }

      expect(merged).toEqual(payload);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  test("TcpRawTransport rechaza con PrinterError 503 en ECONNREFUSED", async () => {
    const unusedPort = await getUnusedPort();
    const transport = new TcpRawTransport({
      host: "127.0.0.1",
      port: unusedPort,
      timeoutMs: 2000,
    });

    let caught: unknown;
    try {
      await transport.send(Uint8Array.from([0x1b, 0x40]));
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(PrinterError);
    const printerErr = caught as PrinterError;
    expect(printerErr.statusCode).toBe(503);
    expect(printerErr.message).toContain(`127.0.0.1:${unusedPort}`);
  });

  test("TcpRawTransport rechaza con PrinterError 503 al agotar timeout", async () => {
    const fakeSocket = new FakeTimeoutSocket();
    const transport = new TcpRawTransport({
      host: "192.168.1.50",
      port: 9100,
      timeoutMs: 25,
      createSocket: () => fakeSocket as unknown as Socket,
    });

    let caught: unknown;
    try {
      await transport.send(Uint8Array.from([0x1b, 0x40]));
    } catch (err) {
      caught = err;
    }

    expect(fakeSocket.destroyed).toBe(true);
    expect(caught).toBeInstanceOf(PrinterError);
    const printerErr = caught as PrinterError;
    expect(printerErr.statusCode).toBe(503);
    expect((printerErr.details as { code?: string })?.code).toBe("ETIMEDOUT");
  });

  test("createTransport instancia TcpRawTransport con puerto default 9100 y WindowsSpoolerTransport", () => {
    const tcp = createTransport({
      transporte: "TCP_RAW",
      destino: "192.168.0.200",
    });
    expect(tcp).toBeInstanceOf(TcpRawTransport);
    expect((tcp as TcpRawTransport).port).toBe(9100);

    const spooler = createTransport({
      transporte: "WINDOWS_SPOOLER",
      destino: "EPSON TM-T20III Receipt",
    });
    expect(spooler).toBeInstanceOf(WindowsSpoolerTransport);
    expect((spooler as WindowsSpoolerTransport).printerName).toBe("EPSON TM-T20III Receipt");
  });

  test("toUtf16LeNullTerminated codifica acentos y termina en doble byte nulo", () => {
    const encoded = toUtf16LeNullTerminated("Impresora Térmica");
    expect(encoded.byteLength).toBe(("Impresora Térmica".length + 1) * 2);
    expect(encoded[encoded.byteLength - 2]).toBe(0);
    expect(encoded[encoded.byteLength - 1]).toBe(0);

    const decoded = Buffer.from(encoded.subarray(0, encoded.byteLength - 2)).toString("utf16le");
    expect(decoded).toBe("Impresora Térmica");
  });

  test("parseWindowsPrintersJson maneja cadena vacía, objeto único y arreglo con estados numéricos", () => {
    expect(parseWindowsPrintersJson("")).toEqual([]);
    expect(parseWindowsPrintersJson("   \n  ")).toEqual([]);

    const single = parseWindowsPrintersJson(
      JSON.stringify({
        Name: "EPSON TM-T20III Receipt",
        PortName: "USB001",
        DriverName: "EPSON TM-T20III Receipt",
        PrinterStatus: 0,
      })
    );
    expect(single).toEqual([
      {
        nombre: "EPSON TM-T20III Receipt",
        puerto: "USB001",
        driver: "EPSON TM-T20III Receipt",
        estado: "Normal",
      },
    ]);

    const multiple = parseWindowsPrintersJson(
      JSON.stringify([
        {
          Name: "Ribetec RT-420ME",
          PortName: "USB002",
          DriverName: "Generic / Text Only",
          PrinterStatus: 5,
        },
        {
          Name: "  ",
          PortName: "NUL:",
        },
        {
          Name: "Oficina LAN",
          PortName: "192.168.1.99",
          DriverName: "PCL",
          PrinterStatus: "Ready",
        },
      ])
    );

    expect(multiple).toEqual([
      {
        nombre: "Ribetec RT-420ME",
        puerto: "USB002",
        driver: "Generic / Text Only",
        estado: "Sin papel",
      },
      {
        nombre: "Oficina LAN",
        puerto: "192.168.1.99",
        driver: "PCL",
        estado: "Ready",
      },
    ]);
  });
});
