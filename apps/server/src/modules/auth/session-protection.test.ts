import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq, gt } from "drizzle-orm";
import {
  Bitacora,
  Cliente,
  CorteCaja,
  HistorialPago,
  Ticket,
  Usuario,
  Variacion,
  Venta,
  VentaDetalle,
  db,
} from "@ticketflow/db";
import type { OperadorPublico } from "@ticketflow/shared";
import { createServerApp } from "../../app.ts";

const TEST_SECRET = "test-secret-session-protection-0123456789abcdef";

function extractSessionCookie(setCookieHeader: string | null): string {
  if (!setCookieHeader) return "";
  const match = setCookieHeader.match(/ticketflow_session=([^;]+)/);
  return match ? `ticketflow_session=${match[1]}` : "";
}

describe("Route Protection & Session-Derived Authorship", () => {
  let tempUploadsDir = "";
  let app: ReturnType<typeof createServerApp>;

  let adminCookie = "";
  let mostradorCookie = "";
  let adminId = 0;
  let tecnicoId = 0;
  let mostradorId = 0;
  let sampleVariacionId = 1;
  let originalVariacionStock: number | null = null;

  const createdVentaIds: number[] = [];
  const createdTicketIds: number[] = [];
  const createdCorteIds: number[] = [];
  let createdClienteId: number | null = null;

  beforeAll(async () => {
    tempUploadsDir = mkdtempSync(join(tmpdir(), "ticketflow-prot-test-"));
    writeFileSync(join(tempUploadsDir, "sample.txt"), "hello-ticketflow", "utf8");

    app = createServerApp({
      secret: TEST_SECRET,
      uploadsDir: tempUploadsDir,
    });

    const opRes = await app.request("/api/auth/operadores");
    expect(opRes.status).toBe(200);
    const operadores = (await opRes.json()) as OperadorPublico[];

    const admin = operadores.find((u) => u.rol === "ADMIN")!;
    const tecnico = operadores.find((u) => u.rol === "TECNICO")!;
    const mostrador = operadores.find((u) => u.rol === "MOSTRADOR")!;

    adminId = admin.id;
    tecnicoId = tecnico.id;
    mostradorId = mostrador.id;

    const loginAdmin = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuarioId: admin.id, pin: "1234" }),
    });
    expect(loginAdmin.status).toBe(200);
    adminCookie = extractSessionCookie(loginAdmin.headers.get("set-cookie"));

    const loginMostrador = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuarioId: mostrador.id, pin: "3333" }),
    });
    expect(loginMostrador.status).toBe(200);
    mostradorCookie = extractSessionCookie(loginMostrador.headers.get("set-cookie"));

    const [existingVar] = await db
      .select()
      .from(Variacion)
      .where(gt(Variacion.stock, 0))
      .limit(1);
    if (existingVar) {
      sampleVariacionId = existingVar.id;
      originalVariacionStock = existingVar.stock;
    }
  });

  afterAll(async () => {
    for (const ventaId of createdVentaIds) {
      await db.delete(VentaDetalle).where(eq(VentaDetalle.ventaId, ventaId));
      await db.delete(Venta).where(eq(Venta.id, ventaId));
    }
    if (originalVariacionStock !== null) {
      await db
        .update(Variacion)
        .set({ stock: originalVariacionStock })
        .where(eq(Variacion.id, sampleVariacionId));
    }
    for (const ticketId of createdTicketIds) {
      await db.delete(HistorialPago).where(eq(HistorialPago.ticketId, ticketId));
      await db.delete(Bitacora).where(eq(Bitacora.ticketId, ticketId));
      await db.delete(Ticket).where(eq(Ticket.id, ticketId));
    }
    for (const corteId of createdCorteIds) {
      await db.delete(CorteCaja).where(eq(CorteCaja.id, corteId));
    }
    if (createdClienteId) {
      await db.delete(Cliente).where(eq(Cliente.id, createdClienteId));
    }
    if (tempUploadsDir) {
      rmSync(tempUploadsDir, { recursive: true, force: true });
    }
    await db.update(Usuario).set({ activo: 1 });
  });

  it("blocks all operational routes and /uploads/* with 401 when unauthenticated", async () => {
    const protectedEndpoints: Array<{ method: string; path: string }> = [
      { method: "GET", path: "/api/taller/tickets" },
      { method: "GET", path: "/api/pos/ventas" },
      { method: "GET", path: "/api/corte-caja/activo" },
      { method: "GET", path: "/api/inventario/categorias" },
      { method: "GET", path: "/api/clientes" },
      { method: "POST", path: "/api/upload/ticket-adjuntos" },
      { method: "GET", path: "/uploads/sample.txt" },
    ];

    for (const endpoint of protectedEndpoints) {
      const res = await app.request(endpoint.path, { method: endpoint.method });
      expect(res.status).toBe(401);
    }

    // Authenticated access to /uploads/* succeeds
    const authedUploadRes = await app.request("/uploads/sample.txt", {
      headers: { Cookie: adminCookie },
    });
    expect(authedUploadRes.status).toBe(200);
    expect(await authedUploadRes.text()).toBe("hello-ticketflow");
  });

  it("keeps /, /health, and /api/whatsapp/* public without session", async () => {
    const rootRes = await app.request("/");
    expect(rootRes.status).toBe(200);

    const healthRes = await app.request("/health");
    expect(healthRes.status).toBe(200);

    const waRes = await app.request("/api/whatsapp/status");
    expect(waRes.status).toBe(200);
  });

  it("derives usuarioId from session in POS, Corte de Caja, and Taller (ignoring body usuarioId) and hides pin", async () => {
    // 1. Corte de Caja: open if no active corte, or verify active corte has no pin
    const activeRes = await app.request("/api/corte-caja/activo", {
      headers: { Cookie: mostradorCookie },
    });
    expect(activeRes.status).toBe(200);
    const activeData = (await activeRes.json()) as {
      activo: boolean;
      corte: { usuario?: Record<string, unknown> } | null;
    };

    if (!activeData.activo) {
      const abrirRes = await app.request("/api/corte-caja/abrir", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: mostradorCookie,
        },
        body: JSON.stringify({
          usuarioId: adminId, // Should be ignored; session is mostradorId
          montoInicial: 100,
        }),
      });
      expect(abrirRes.status).toBe(201);
      const opened = (await abrirRes.json()) as { id: number; usuarioId: number };
      expect(opened.usuarioId).toBe(mostradorId);
      createdCorteIds.push(opened.id);

      const activeAfterRes = await app.request("/api/corte-caja/activo", {
        headers: { Cookie: mostradorCookie },
      });
      const activeAfter = (await activeAfterRes.json()) as {
        corte: { usuario?: Record<string, unknown> } | null;
      };
      expect(activeAfter.corte?.usuario).toBeDefined();
      expect(activeAfter.corte?.usuario).not.toHaveProperty("pin");
    } else if (activeData.corte?.usuario) {
      expect(activeData.corte.usuario).not.toHaveProperty("pin");
    }

    const cortesListRes = await app.request("/api/corte-caja", {
      headers: { Cookie: mostradorCookie },
    });
    expect(cortesListRes.status).toBe(200);
    const cortesList = (await cortesListRes.json()) as Array<{
      usuario?: Record<string, unknown>;
    }>;
    for (const c of cortesList) {
      if (c.usuario) {
        expect(c.usuario).not.toHaveProperty("pin");
      }
    }

    // 2. POS Venta: usuarioId derived from session (mostradorCookie), ignoring body usuarioId
    const ventaRes = await app.request("/api/pos/ventas", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: mostradorCookie,
      },
      body: JSON.stringify({
        usuarioId: adminId, // Spoofed in body -> must be ignored
        metodoPago: "EFECTIVO",
        items: [{ variacionId: sampleVariacionId, cantidad: 1, precioUnit: 10 }],
      }),
    });
    expect(ventaRes.status).toBe(201);
    const ventaData = (await ventaRes.json()) as {
      venta: { id: number; usuarioId: number; usuario?: Record<string, unknown> };
    };
    createdVentaIds.push(ventaData.venta.id);
    expect(ventaData.venta.usuarioId).toBe(mostradorId);
    expect(ventaData.venta.usuario).toBeDefined();
    expect(ventaData.venta.usuario).not.toHaveProperty("pin");

    // 3. Taller Ticket, Estado, Costo, Bitacora, Pago: usuarioId derived from session, tecnicoId kept optional, pin hidden
    const uniquePhone = `55${Date.now().toString().slice(-8)}`;
    const ticketRes = await app.request("/api/taller/tickets", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: mostradorCookie,
      },
      body: JSON.stringify({
        usuarioId: adminId, // Spoofed -> must be ignored
        nombreCliente: "Cliente Auth Test",
        telefonoCliente: uniquePhone,
        dispositivo: "MacBook Air",
        falla: "No carga",
        costoTotal: 500,
        anticipo: 100,
        notaInicial: "Recepción inicial",
        tecnicoId,
      }),
    });
    expect(ticketRes.status).toBe(201);
    const ticket = (await ticketRes.json()) as {
      id: number;
      clienteId: number;
      tecnicoId: number | null;
      tecnico?: Record<string, unknown> | null;
      bitacora: Array<{ usuarioId: number }>;
      historialPagos: Array<{ usuarioId: number }>;
    };
    createdTicketIds.push(ticket.id);
    createdClienteId = ticket.clienteId;

    expect(ticket.tecnicoId).toBe(tecnicoId);
    expect(ticket.tecnico).toBeDefined();
    expect(ticket.tecnico).not.toHaveProperty("pin");
    expect(ticket.bitacora[0]?.usuarioId).toBe(mostradorId);
    expect(ticket.historialPagos[0]?.usuarioId).toBe(mostradorId);

    const estadoRes = await app.request(`/api/taller/tickets/${ticket.id}/estado`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
      },
      body: JSON.stringify({
        usuarioId: mostradorId, // Spoofed -> must be ignored; session is adminId
        estado: "DIAGNOSTICO",
      }),
    });
    expect(estadoRes.status).toBe(200);
    const estadoData = (await estadoRes.json()) as {
      ticket: { bitacora: Array<{ usuarioId: number }> };
    };
    expect(estadoData.ticket.bitacora.at(-1)?.usuarioId).toBe(adminId);

    const costoRes = await app.request(`/api/taller/tickets/${ticket.id}/costo`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
      },
      body: JSON.stringify({
        usuarioId: mostradorId, // Spoofed
        costoTotal: 600,
      }),
    });
    expect(costoRes.status).toBe(200);

    const bitacoraRes = await app.request(`/api/taller/tickets/${ticket.id}/bitacora`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
      },
      body: JSON.stringify({
        usuarioId: mostradorId, // Spoofed
        nota: "Nota de prueba",
      }),
    });
    expect(bitacoraRes.status).toBe(201);
    const bitacoraData = (await bitacoraRes.json()) as { usuarioId: number };
    expect(bitacoraData.usuarioId).toBe(adminId);

    const pagoRes = await app.request(`/api/taller/tickets/${ticket.id}/pagos`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
      },
      body: JSON.stringify({
        usuarioId: mostradorId, // Spoofed
        monto: 150,
      }),
    });
    expect(pagoRes.status).toBe(201);
    const pagoData = (await pagoRes.json()) as { pago: { usuarioId: number } };
    expect(pagoData.pago.usuarioId).toBe(adminId);
  });
});
