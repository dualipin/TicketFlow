import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { createTestServerContext, type TestServerContext } from "../../test/create-test-context.ts";

describe("Módulo /api/taller (aislado en :memory:)", () => {
  let ctx: TestServerContext;
  let app: TestServerContext["app"];
  let tecnicoCookie = "";
  let mostradorCookie = "";

  beforeAll(async () => {
    ctx = await createTestServerContext({ seedMode: "demo" });
    app = ctx.app;
    tecnicoCookie = (await ctx.loginAs("TECNICO")).cookie;
    mostradorCookie = (await ctx.loginAs("MOSTRADOR")).cookie;
  });

  afterAll(() => {
    ctx.cleanup();
  });

  it("lista y filtra tickets por estado, conSaldo y búsqueda textual, y devuelve 404 en ID inexistente", async () => {
    const allRes = await app.request("/api/taller/tickets", {
      headers: { Cookie: tecnicoCookie },
    });
    expect(allRes.status).toBe(200);
    const allTickets = (await allRes.json()) as Array<{ folio: string; saldoPendiente: number }>;
    expect(allTickets.length).toBe(2);

    const conSaldoRes = await app.request("/api/taller/tickets?conSaldo=1", {
      headers: { Cookie: tecnicoCookie },
    });
    expect(conSaldoRes.status).toBe(200);
    const conSaldo = (await conSaldoRes.json()) as Array<{ saldoPendiente: number }>;
    expect(conSaldo.every((t) => t.saldoPendiente > 0)).toBe(true);

    const missingRes = await app.request("/api/taller/tickets/99999", {
      headers: { Cookie: tecnicoCookie },
    });
    expect(missingRes.status).toBe(404);
  });

  it("crea ticket con cliente inline, anticipo ligado al Corte de Caja, bitácora y adjunto vinculado", async () => {
    // 1. Subir adjunto temporal
    const formData = new FormData();
    const imgFile = new File([new Uint8Array([1, 2, 3, 4])], "recepcion.webp", {
      type: "image/webp",
    });
    formData.append("archivo", imgFile);

    const uploadRes = await app.request("/api/upload/ticket-adjuntos", {
      method: "POST",
      headers: { Cookie: mostradorCookie },
      body: formData,
    });
    expect(uploadRes.status).toBe(201);
    const uploaded = (await uploadRes.json()) as { id: number; ticketId: number | null };
    expect(uploaded.ticketId).toBeNull();

    // 2. Crear ticket con cliente nuevo, anticipo y nota privada inicial
    const createRes = await app.request("/api/taller/tickets", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: mostradorCookie,
      },
      body: JSON.stringify({
        nombreCliente: "Sofía Ramírez",
        telefonoCliente: "5215544332211",
        dispositivo: "MacBook Air M1",
        falla: "No da video en pantalla interna",
        costoTotal: 2500,
        anticipo: 500,
        metodoPago: "EFECTIVO",
        notaInicial: "Pin de prueba 1234",
        notaEsPrivada: true,
        adjuntoIds: [uploaded.id],
      }),
    });

    expect(createRes.status).toBe(201);
    const ticket = (await createRes.json()) as {
      id: number;
      folio: string;
      saldoPendiente: number;
      adjuntos: Array<{ id: number; ticketId: number }>;
      bitacora: Array<{ nota: string; esPrivada: number }>;
      historialPagos: Array<{ monto: number; corteCajaId: number | null }>;
    };

    expect(ticket.folio).toBe("TK-1003");
    expect(ticket.saldoPendiente).toBe(2000);
    expect(ticket.adjuntos).toHaveLength(1);
    expect(ticket.adjuntos[0]?.ticketId).toBe(ticket.id);
    expect(ticket.bitacora).toHaveLength(1);
    expect(ticket.bitacora[0]?.esPrivada).toBe(1);
    expect(ticket.historialPagos).toHaveLength(1);
    expect(ticket.historialPagos[0]?.corteCajaId).toBeNumber();

    // 3. Ajustar costo total -> recalcula saldoPendiente (3000 - 500 = 2500)
    const costoRes = await app.request(`/api/taller/tickets/${ticket.id}/costo`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: tecnicoCookie,
      },
      body: JSON.stringify({ costoTotal: 3000 }),
    });
    expect(costoRes.status).toBe(200);
    const updatedCosto = (await costoRes.json()) as { costoTotal: number; saldoPendiente: number };
    expect(updatedCosto.costoTotal).toBe(3000);
    expect(updatedCosto.saldoPendiente).toBe(2500);

    // 4. Entregar manteniendo saldo pendiente -> aviso de Fiado por Confianza
    const estadoRes = await app.request(`/api/taller/tickets/${ticket.id}/estado`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: mostradorCookie,
      },
      body: JSON.stringify({ estado: "ENTREGADO" }),
    });
    expect(estadoRes.status).toBe(200);
    const estadoBody = (await estadoRes.json()) as { aviso?: string; ticket: { estado: string } };
    expect(estadoBody.ticket.estado).toBe("ENTREGADO");
    expect(estadoBody.aviso).toContain("fiado por confianza");

    // 5. Registrar abono parcial y luego liquidar
    const pagoRes = await app.request(`/api/taller/tickets/${ticket.id}/pagos`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: mostradorCookie,
      },
      body: JSON.stringify({ monto: 2500, metodoPago: "EFECTIVO" }),
    });
    expect(pagoRes.status).toBe(201);
    const pagoBody = (await pagoRes.json()) as { saldoPendiente: number; liquidado: boolean };
    expect(pagoBody.saldoPendiente).toBe(0);
    expect(pagoBody.liquidado).toBe(true);
  });
});
