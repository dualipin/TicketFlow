import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { eq, inArray } from "drizzle-orm";
import {
  ConfiguracionNegocio,
  Impresora,
  Ticket,
  Variacion,
  Venta,
  VentaDetalle,
  db,
} from "@ticketflow/db";
import type {
  ColaImpresionLocal,
  ConfiguracionNegocio as ConfiguracionNegocioDTO,
  Impresora as ImpresoraDTO,
  OperadorPublico,
  PrintJobResult,
  ResultadoDescubrimientoRed,
} from "@ticketflow/shared";
import { createServerApp } from "../../app.ts";
import { PrinterError } from "../../lib/errors.ts";
import { ESC_POS_COMMANDS } from "./protocols/escpos.builder.ts";
import type { TransportTarget } from "./transports/raw-transport.ts";

const TEST_SECRET = "test-secret-key-for-impresion-module-0123456789abcdef";

interface CapturedJob {
  target: TransportTarget;
  payload: Uint8Array;
  docName?: string;
}

function extractSessionCookie(setCookieHeader: string | null): string {
  if (!setCookieHeader) return "";
  const match = setCookieHeader.match(/ticketflow_session=([^;]+)/);
  return match ? `ticketflow_session=${match[1]}` : "";
}

function containsSubsequence(
  haystack: Uint8Array,
  needle: readonly number[] | Uint8Array
): boolean {
  for (let i = 0; i <= haystack.length - needle.length; i += 1) {
    let match = true;
    for (let j = 0; j < needle.length; j += 1) {
      if (haystack[i + j] !== needle[j]) {
        match = false;
        break;
      }
    }
    if (match) return true;
  }
  return false;
}

describe("Módulo /api/impresion", () => {
  const capturedJobs: CapturedJob[] = [];
  let nextTransportError: PrinterError | null = null;
  const mockLocalQueues: ColaImpresionLocal[] = [
    {
      nombre: "EPSON TM-T20III Receipt",
      puerto: "USB001",
      driver: "EPSON TM-T20III Receipt",
      estado: "Normal",
    },
    {
      nombre: "Ribetec RT-420ME",
      puerto: "USB002",
      driver: "Generic / Text Only",
      estado: "Normal",
    },
  ];

  const app = createServerApp({
    secret: TEST_SECRET,
    impresion: {
      transportFactory: (target) => ({
        kind: target.transporte,
        async send(payload, options) {
          if (nextTransportError) {
            throw nextTransportError;
          }
          capturedJobs.push({
            target,
            payload: Uint8Array.from(payload),
            docName: options?.docName,
          });
        },
      }),
      listLocalPrinters: async () => mockLocalQueues,
      discoverNetworkPrinters: async (opts) => ({
        dispositivos: [
          {
            ip: "192.168.1.200",
            puerto: opts.puerto ?? 9100,
            nombreDetectado: "Ribetec RT-420ME",
            hostname: null,
            fabricante: "WIZnet",
            mac: "00:08:DC:11:22:33",
            modeloSugerido: "RIBETEC_RT420ME",
            latenciaMs: 7,
            origen: "TCP_RAW",
            impresoraRegistradaId: null,
            impresoraRegistradaNombre: null,
          },
          {
            ip: "192.168.1.55",
            puerto: opts.puerto ?? 9100,
            nombreDetectado: "TM-T20III",
            hostname: "epson-caja",
            fabricante: "Seiko Epson",
            mac: "00:26:AB:44:55:66",
            modeloSugerido: "EPSON_TM_T20III",
            latenciaMs: 4,
            origen: "TCP_Y_MDNS",
            impresoraRegistradaId: null,
            impresoraRegistradaNombre: null,
          },
        ],
        subredesEscaneadas: [opts.subred ?? "192.168.1.0/24"],
        puerto: opts.puerto ?? 9100,
        duracionMs: 120,
      }),
    },
  });

  const createdPrinterIds: number[] = [];
  const createdVentaIds: number[] = [];
  let previousNegocioRow: typeof ConfiguracionNegocio.$inferSelect | undefined;
  let adminCookie = "";
  let tecnicoCookie = "";
  let mostradorCookie = "";

  async function loginAs(rol: "ADMIN" | "TECNICO" | "MOSTRADOR", pin: string): Promise<string> {
    const opRes = await app.request("/api/auth/operadores");
    expect(opRes.status).toBe(200);
    const operadores = (await opRes.json()) as OperadorPublico[];
    const user = operadores.find((u) => u.rol === rol);
    expect(user).toBeDefined();

    const loginRes = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuarioId: user!.id, pin }),
    });
    expect(loginRes.status).toBe(200);
    const cookie = extractSessionCookie(loginRes.headers.get("set-cookie"));
    expect(cookie).not.toBe("");
    return cookie;
  }

  beforeAll(async () => {
    const [existingNegocio] = await db
      .select()
      .from(ConfiguracionNegocio)
      .where(eq(ConfiguracionNegocio.id, 1))
      .limit(1);
    previousNegocioRow = existingNegocio;

    adminCookie = await loginAs("ADMIN", "1234");
    tecnicoCookie = await loginAs("TECNICO", "2222");
    mostradorCookie = await loginAs("MOSTRADOR", "3333");
  });

  afterAll(async () => {
    if (createdVentaIds.length > 0) {
      await db.delete(VentaDetalle).where(inArray(VentaDetalle.ventaId, createdVentaIds));
      await db.delete(Venta).where(inArray(Venta.id, createdVentaIds));
    }
    if (createdPrinterIds.length > 0) {
      await db.delete(Impresora).where(inArray(Impresora.id, createdPrinterIds));
    }
    if (previousNegocioRow) {
      await db
        .insert(ConfiguracionNegocio)
        .values(previousNegocioRow)
        .onConflictDoUpdate({
          target: ConfiguracionNegocio.id,
          set: {
            nombreComercial: previousNegocioRow.nombreComercial,
            direccion: previousNegocioRow.direccion,
            telefono: previousNegocioRow.telefono,
            pieComprobante: previousNegocioRow.pieComprobante,
            urlPortalPublico: previousNegocioRow.urlPortalPublico,
            logoRasterBase64: previousNegocioRow.logoRasterBase64,
            logoAnchoDots: previousNegocioRow.logoAnchoDots,
            logoAltoDots: previousNegocioRow.logoAltoDots,
            updatedAt: previousNegocioRow.updatedAt,
          },
        });
    } else {
      await db.delete(ConfiguracionNegocio).where(eq(ConfiguracionNegocio.id, 1));
    }
  });

  it("aplica control de acceso 401 sin sesión y 403 a no-ADMIN en endpoints administrativos", async () => {
    expect((await app.request("/api/impresion/impresoras")).status).toBe(401);
    expect((await app.request("/api/impresion/red/descubrir")).status).toBe(401);
    expect(
      (
        await app.request("/api/impresion/impresoras", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        })
      ).status
    ).toBe(401);
    expect(
      (
        await app.request("/api/impresion/etiquetas/personalizada", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ qrContenido: "TEST" }),
        })
      ).status
    ).toBe(401);

    for (const cookie of [tecnicoCookie, mostradorCookie]) {
      expect(
        (await app.request("/api/impresion/impresoras", { headers: { Cookie: cookie } })).status
      ).toBe(200);
      expect(
        (await app.request("/api/impresion/negocio", { headers: { Cookie: cookie } })).status
      ).toBe(200);
      expect(
        (await app.request("/api/impresion/colas-locales", { headers: { Cookie: cookie } })).status
      ).toBe(403);
      expect(
        (await app.request("/api/impresion/red/descubrir", { headers: { Cookie: cookie } })).status
      ).toBe(403);
      expect(
        (
          await app.request("/api/impresion/impresoras", {
            method: "POST",
            headers: { "Content-Type": "application/json", Cookie: cookie },
            body: JSON.stringify({
              nombre: "No permitida",
              rol: "COMPROBANTES",
              modeloPerfil: "EPSON_TM_T20III",
              protocolo: "ESC_POS",
              transporte: "WINDOWS_SPOOLER",
              destino: "EPSON",
            }),
          })
        ).status
      ).toBe(403);
      expect(
        (
          await app.request("/api/impresion/impresoras/999", {
            method: "PATCH",
            headers: { "Content-Type": "application/json", Cookie: cookie },
            body: JSON.stringify({ nombre: "Hack" }),
          })
        ).status
      ).toBe(403);
      expect(
        (
          await app.request("/api/impresion/impresoras/999", {
            method: "DELETE",
            headers: { Cookie: cookie },
          })
        ).status
      ).toBe(403);
      expect(
        (
          await app.request("/api/impresion/impresoras/999/prueba", {
            method: "POST",
            headers: { Cookie: cookie },
          })
        ).status
      ).toBe(403);
      expect(
        (
          await app.request("/api/impresion/negocio", {
            method: "PUT",
            headers: { "Content-Type": "application/json", Cookie: cookie },
            body: JSON.stringify({ nombreComercial: "Hack" }),
          })
        ).status
      ).toBe(403);
    }
  });

  it("permite CRUD de impresoras manteniendo una única predeterminada por rol", async () => {
    const createRes1 = await app.request("/api/impresion/impresoras", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        nombre: "EPSON Caja 1",
        rol: "COMPROBANTES",
        modeloPerfil: "EPSON_TM_T20III",
        protocolo: "ESC_POS",
        transporte: "WINDOWS_SPOOLER",
        destino: "EPSON TM-T20III Receipt",
        esPredeterminada: true,
        opciones: {
          anchoPapelMm: 80,
          corteParcial: true,
          abrirCajonEfectivo: false,
          autoImprimirVenta: false,
        },
      }),
    });
    expect(createRes1.status).toBe(201);
    const epson1 = (await createRes1.json()) as ImpresoraDTO;
    createdPrinterIds.push(epson1.id);
    expect(epson1.esPredeterminada).toBe(true);

    const createRes2 = await app.request("/api/impresion/impresoras", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        nombre: "EPSON Caja 2",
        rol: "COMPROBANTES",
        modeloPerfil: "EPSON_TM_T20III",
        protocolo: "ESC_POS",
        transporte: "TCP_RAW",
        destino: "192.168.1.55",
        puertoTcp: 9100,
        esPredeterminada: true,
        opciones: {
          anchoPapelMm: 80,
          corteParcial: true,
          abrirCajonEfectivo: true,
          autoImprimirVenta: true,
        },
      }),
    });
    expect(createRes2.status).toBe(201);
    const epson2 = (await createRes2.json()) as ImpresoraDTO;
    createdPrinterIds.push(epson2.id);

    const createRes3 = await app.request("/api/impresion/impresoras", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        nombre: "Ribetec Taller",
        rol: "ETIQUETAS",
        modeloPerfil: "RIBETEC_RT420ME",
        protocolo: "ZPL",
        transporte: "WINDOWS_SPOOLER",
        destino: "Ribetec RT-420ME",
        esPredeterminada: true,
        opciones: {
          anchoMm: 50,
          altoMm: 25,
          dpi: 203,
          autoImprimirTicket: false,
        },
      }),
    });
    expect(createRes3.status).toBe(201);
    const ribetec = (await createRes3.json()) as ImpresoraDTO;
    createdPrinterIds.push(ribetec.id);

    const listRes = await app.request("/api/impresion/impresoras", {
      headers: { Cookie: adminCookie },
    });
    expect(listRes.status).toBe(200);
    const all = (await listRes.json()) as ImpresoraDTO[];
    expect(all.find((p) => p.id === epson1.id)?.esPredeterminada).toBe(false);
    expect(all.find((p) => p.id === epson2.id)?.esPredeterminada).toBe(true);
    expect(all.find((p) => p.id === ribetec.id)?.esPredeterminada).toBe(true);

    // PATCH válido
    const patchOk = await app.request(`/api/impresion/impresoras/${ribetec.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        nombre: "Ribetec Mostrador",
        opciones: { autoImprimirTicket: true },
      }),
    });
    expect(patchOk.status).toBe(200);
    const patched = (await patchOk.json()) as ImpresoraDTO;
    expect(patched.nombre).toBe("Ribetec Mostrador");
    expect((patched.opciones as { autoImprimirTicket: boolean }).autoImprimirTicket).toBe(true);

    // PATCH inválido (anchoMm > 104)
    const patchBad = await app.request(`/api/impresion/impresoras/${ribetec.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        opciones: { anchoMm: 999 },
      }),
    });
    expect(patchBad.status).toBe(400);

    // DELETE de epson1 y verificación 404 posterior
    const delRes = await app.request(`/api/impresion/impresoras/${epson1.id}`, {
      method: "DELETE",
      headers: { Cookie: adminCookie },
    });
    expect(delRes.status).toBe(200);
    expect(
      (
        await app.request(`/api/impresion/impresoras/${epson1.id}`, {
          method: "DELETE",
          headers: { Cookie: adminCookie },
        })
      ).status
    ).toBe(404);
  });

  it("valida parámetros de descubrimiento LAN y cruza IPs con impresoras registradas", async () => {
    expect(
      (
        await app.request("/api/impresion/red/descubrir?subred=8.8.8.0/24", {
          headers: { Cookie: adminCookie },
        })
      ).status
    ).toBe(400);

    expect(
      (
        await app.request("/api/impresion/red/descubrir?subred=192.168.0.0/16", {
          headers: { Cookie: adminCookie },
        })
      ).status
    ).toBe(400);

    expect(
      (
        await app.request("/api/impresion/red/descubrir?puerto=99999", {
          headers: { Cookie: adminCookie },
        })
      ).status
    ).toBe(400);

    const okRes = await app.request("/api/impresion/red/descubrir?subred=192.168.1.0/24", {
      headers: { Cookie: adminCookie },
    });
    expect(okRes.status).toBe(200);
    const body = (await okRes.json()) as ResultadoDescubrimientoRed;
    expect(body.subredesEscaneadas).toEqual(["192.168.1.0/24"]);
    expect(body.puerto).toBe(9100);
    expect(body.dispositivos.length).toBe(2);

    const epson = body.dispositivos.find((d) => d.ip === "192.168.1.55");
    expect(epson).toBeDefined();
    expect(epson!.impresoraRegistradaId).toBe(createdPrinterIds[1]!);
    expect(epson!.impresoraRegistradaNombre).toBe("EPSON Caja 2");

    const ribetec = body.dispositivos.find((d) => d.ip === "192.168.1.200");
    expect(ribetec).toBeDefined();
    expect(ribetec!.impresoraRegistradaId).toBeNull();
    expect(ribetec!.impresoraRegistradaNombre).toBeNull();
  });

  it("lista colas locales, actualiza negocio con logo 1-bit y ejecuta pruebas ESC/POS y ZPL", async () => {
    const colasRes = await app.request("/api/impresion/colas-locales", {
      headers: { Cookie: adminCookie },
    });
    expect(colasRes.status).toBe(200);
    expect((await colasRes.json()) as ColaImpresionLocal[]).toEqual(mockLocalQueues);

    // Logo raster válido: 16 dots ancho (2 bytes) x 2 dots alto = 4 bytes
    const validLogoBytes = Uint8Array.from([0xaa, 0x55, 0xff, 0x00]);
    const validLogoBase64 = Buffer.from(validLogoBytes).toString("base64");

    const badNegocio = await app.request("/api/impresion/negocio", {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        nombreComercial: "TicketFlow Test",
        logoRasterBase64: validLogoBase64,
        logoAnchoDots: 24,
        logoAltoDots: 2,
      }),
    });
    expect(badNegocio.status).toBe(400);

    const okNegocio = await app.request("/api/impresion/negocio", {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        nombreComercial: "TicketFlow Centro",
        direccion: "Av. Hidalgo 45",
        telefono: "55 9999 0000",
        pieComprobante: "¡Vuelva pronto!",
        urlPortalPublico: "https://portal.ticketflow.mx/seguimiento",
        logoRasterBase64: validLogoBase64,
        logoAnchoDots: 16,
        logoAltoDots: 2,
      }),
    });
    expect(okNegocio.status).toBe(200);
    const savedNegocio = (await okNegocio.json()) as ConfiguracionNegocioDTO;
    expect(savedNegocio.nombreComercial).toBe("TicketFlow Centro");
    expect(savedNegocio.logoAnchoDots).toBe(16);

    const epsonId = createdPrinterIds[1]!;
    const ribetecId = createdPrinterIds[2]!;

    capturedJobs.length = 0;
    const testEpsonRes = await app.request(`/api/impresion/impresoras/${epsonId}/prueba`, {
      method: "POST",
      headers: { Cookie: adminCookie },
    });
    expect(testEpsonRes.status).toBe(200);
    expect(capturedJobs.length).toBe(1);
    const epsonPayload = capturedJobs[0]!.payload;
    expect(containsSubsequence(epsonPayload, ESC_POS_COMMANDS.INIT)).toBe(true);
    expect(containsSubsequence(epsonPayload, ESC_POS_COMMANDS.CODEPAGE_CP858)).toBe(true);
    expect(containsSubsequence(epsonPayload, [0x1d, 0x76, 0x30, 0x00])).toBe(true);
    expect(containsSubsequence(epsonPayload, ESC_POS_COMMANDS.PARTIAL_CUT)).toBe(true);

    capturedJobs.length = 0;
    const testRibetecRes = await app.request(`/api/impresion/impresoras/${ribetecId}/prueba`, {
      method: "POST",
      headers: { Cookie: adminCookie },
    });
    expect(testRibetecRes.status).toBe(200);
    expect(capturedJobs.length).toBe(1);
    const zplText = new TextDecoder("utf-8").decode(capturedJobs[0]!.payload);
    expect(zplText).toContain("^XA");
    expect(zplText).toContain("^CI28");
    expect(zplText).toContain("^PW400");
    expect(zplText).toContain("^LL200");
    expect(zplText).toContain("TICKETFLOW-TEST");
    expect(zplText).toContain("^XZ");
  });

  it("imprime comprobante MIXTO, abre cajón, imprime etiquetas y propaga 503 ante fallo de hardware", async () => {
    const [serviceVar] = await db
      .select()
      .from(Variacion)
      .where(eq(Variacion.codigo, "SRV-FORM-01"))
      .limit(1);
    expect(serviceVar).toBeDefined();

    // Crear venta MIXTO usando un servicio (sin afectar stock físico)
    const ventaRes = await app.request("/api/pos/ventas", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: mostradorCookie },
      body: JSON.stringify({
        metodoPago: "MIXTO",
        montoEfectivo: 150,
        montoTarjeta: 200,
        notas: "Entregado en bolsa",
        items: [{ variacionId: serviceVar!.id, cantidad: 1, precioUnit: 350 }],
      }),
    });
    expect(ventaRes.status).toBe(201);
    const ventaBody = (await ventaRes.json()) as { venta: { id: number } };
    const ventaId = ventaBody.venta.id;
    createdVentaIds.push(ventaId);

    // 1. Comprobante de venta MIXTO (como MOSTRADOR)
    capturedJobs.length = 0;
    const printVentaRes = await app.request(`/api/impresion/comprobantes/venta/${ventaId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: mostradorCookie },
      body: JSON.stringify({}),
    });
    expect(printVentaRes.status).toBe(200);
    const printVentaBody = (await printVentaRes.json()) as PrintJobResult;
    expect(printVentaBody.ok).toBe(true);
    expect(capturedJobs.length).toBe(1);

    const receiptText = Buffer.from(capturedJobs[0]!.payload).toString("latin1");
    expect(receiptText).toContain("Efectivo:");
    expect(receiptText).toContain("$150.00");
    expect(receiptText).toContain("Tarjeta:");
    expect(receiptText).toContain("$200.00");
    expect(receiptText).toContain("Entregado en bolsa");
    expect(receiptText).not.toContain("[Pago Mixto:");
    expect(
      containsSubsequence(capturedJobs[0]!.payload, ESC_POS_COMMANDS.CASH_DRAWER_PULSE)
    ).toBe(true);

    // 2. Abrir cajón manualmente
    capturedJobs.length = 0;
    const cajonRes = await app.request("/api/impresion/cajon/abrir", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: mostradorCookie },
      body: JSON.stringify({}),
    });
    expect(cajonRes.status).toBe(200);
    expect(
      containsSubsequence(capturedJobs[0]!.payload, ESC_POS_COMMANDS.CASH_DRAWER_PULSE)
    ).toBe(true);

    // 3. Etiqueta de Ticket con URL de portal público y luego solo folio
    const [ticket] = await db
      .select()
      .from(Ticket)
      .where(eq(Ticket.folio, "TK-1001"))
      .limit(1);
    expect(ticket).toBeDefined();

    capturedJobs.length = 0;
    const ticketUrlRes = await app.request(`/api/impresion/etiquetas/ticket/${ticket!.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: tecnicoCookie },
      body: JSON.stringify({ copias: 1 }),
    });
    expect(ticketUrlRes.status).toBe(200);
    const ticketUrlZpl = new TextDecoder("utf-8").decode(capturedJobs[0]!.payload);
    expect(ticketUrlZpl).toContain("https://portal.ticketflow.mx/seguimiento/TK-1001");

    // Limpiar urlPortalPublico para verificar QR con folio exacto y ^PQ2
    await app.request("/api/impresion/negocio", {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        nombreComercial: "TicketFlow Centro",
        urlPortalPublico: null,
      }),
    });

    capturedJobs.length = 0;
    const ticketFolioRes = await app.request(`/api/impresion/etiquetas/ticket/${ticket!.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: tecnicoCookie },
      body: JSON.stringify({ copias: 2 }),
    });
    expect(ticketFolioRes.status).toBe(200);
    const ticketFolioZpl = new TextDecoder("utf-8").decode(capturedJobs[0]!.payload);
    expect(ticketFolioZpl).toContain("^FDQA,TK-1001^FS");
    expect(ticketFolioZpl).toContain("^PQ2");

    // 4. Etiqueta de Variación sin precio
    const [pantallaVar] = await db
      .select()
      .from(Variacion)
      .where(eq(Variacion.codigo, "REF-PNT-IP11"))
      .limit(1);
    expect(pantallaVar).toBeDefined();

    capturedJobs.length = 0;
    const varRes = await app.request(`/api/impresion/etiquetas/variacion/${pantallaVar!.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: tecnicoCookie },
      body: JSON.stringify({ copias: 3, incluirPrecio: false }),
    });
    expect(varRes.status).toBe(200);
    const varZpl = new TextDecoder("utf-8").decode(capturedJobs[0]!.payload);
    expect(varZpl).toContain("^FDQA,REF-PNT-IP11^FS");
    expect(varZpl).not.toContain(`$${pantallaVar!.precioBase.toFixed(2)}`);
    expect(varZpl).toContain("^PQ3");

    // 5. Etiqueta personalizada con sanitización anti-inyección
    capturedJobs.length = 0;
    const customRes = await app.request("/api/impresion/etiquetas/personalizada", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: tecnicoCookie },
      body: JSON.stringify({
        qrContenido: "LOC-A3^XZ~JA",
        titulo: "Estante A3",
        lineas: ["Refacciones iPhone", "Nivel superior"],
        copias: 1,
      }),
    });
    expect(customRes.status).toBe(200);
    const customZpl = new TextDecoder("utf-8").decode(capturedJobs[0]!.payload);
    expect(customZpl).toContain("Estante A3");
    expect(customZpl).toContain("Refacciones iPhone");
    expect((customZpl.match(/\^XZ/g) ?? []).length).toBe(1);
    expect(customZpl).not.toContain("~JA");

    // 6. Resiliencia ante fallo de hardware (503)
    nextTransportError = new PrinterError("Impresora desconectada", 503, {
      code: "ECONNREFUSED",
    });
    try {
      const failRes = await app.request("/api/impresion/etiquetas/personalizada", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: tecnicoCookie },
        body: JSON.stringify({ qrContenido: "FAIL-TEST" }),
      });
      expect(failRes.status).toBe(503);
      const failBody = (await failRes.json()) as { error: string; details?: { code?: string } };
      expect(failBody.error).toBe("Impresora desconectada");
      expect(failBody.details?.code).toBe("ECONNREFUSED");
    } finally {
      nextTransportError = null;
    }
  });
});
