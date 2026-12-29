import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Categoria, Producto, Variacion } from "@ticketflow/db";
import type { CorteCajaActivoResponse } from "@ticketflow/shared";
import { createTestServerContext, type TestServerContext } from "../../test/create-test-context.ts";

describe("Módulo /api/corte-caja (aislado en :memory:)", () => {
  let ctx: TestServerContext;
  let app: TestServerContext["app"];
  let adminCookie = "";
  let serviceVarId = 0;

  beforeAll(async () => {
    ctx = await createTestServerContext({ seedMode: "admin-only" });
    app = ctx.app;
    adminCookie = (await ctx.loginAs("ADMIN")).cookie;

    const cat = ctx.db.insert(Categoria).values({ nombre: "Servicios" }).returning().get();
    const prod = ctx.db
      .insert(Producto)
      .values({ categoriaId: cat.id, nombre: "Revisión", esServicio: 1 })
      .returning()
      .get();
    const variacion = ctx.db
      .insert(Variacion)
      .values({ productoId: prod.id, codigo: "SRV-TEST", nombre: "Estándar", precioBase: 100, stock: 0 })
      .returning()
      .get();
    serviceVarId = variacion.id;
  });

  afterAll(() => {
    ctx.cleanup();
  });

  it("gestiona ciclo completo de apertura única, acumulación de efectivo/mixto/abonos y cierre con arqueo", async () => {
    // 1. Sin corte abierto
    const emptyRes = await app.request("/api/corte-caja/activo", {
      headers: { Cookie: adminCookie },
    });
    expect(emptyRes.status).toBe(200);
    expect((await emptyRes.json()) as CorteCajaActivoResponse).toEqual({
      activo: false,
      corte: null,
    });

    // 2. Abrir corte con $500 iniciales
    const openRes = await app.request("/api/corte-caja/abrir", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ montoInicial: 500, notas: "Turno mañana" }),
    });
    expect(openRes.status).toBe(201);
    const opened = (await openRes.json()) as { id: number };

    // 3. Segundo abrir debe fallar con 409
    const doubleOpenRes = await app.request("/api/corte-caja/abrir", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ montoInicial: 100 }),
    });
    expect(doubleOpenRes.status).toBe(409);

    // 4. Registrar Venta EFECTIVO ($200) y Venta MIXTO ($150 ef + $100 tarjeta)
    const v1 = await app.request("/api/pos/ventas", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        metodoPago: "EFECTIVO",
        items: [{ variacionId: serviceVarId, cantidad: 2, precioUnit: 100 }],
      }),
    });
    expect(v1.status).toBe(201);

    const v2 = await app.request("/api/pos/ventas", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        metodoPago: "MIXTO",
        montoEfectivo: 150,
        montoTarjeta: 100,
        items: [{ variacionId: serviceVarId, cantidad: 1, precioUnit: 250 }],
      }),
    });
    expect(v2.status).toBe(201);

    // 5. Registrar Ticket con anticipo en efectivo ($300)
    const t1 = await app.request("/api/taller/tickets", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        nombreCliente: "Carlos Ruiz",
        telefonoCliente: "5215500001111",
        dispositivo: "iPad",
        falla: "Conector",
        costoTotal: 800,
        anticipo: 300,
        metodoPago: "EFECTIVO",
      }),
    });
    expect(t1.status).toBe(201);

    // Esperado: 500 + (200 + 150) + 300 = 1150
    const activeRes = await app.request("/api/corte-caja/activo", {
      headers: { Cookie: adminCookie },
    });
    const activeBody = (await activeRes.json()) as CorteCajaActivoResponse;
    expect(activeBody.activo).toBe(true);
    expect(activeBody.corte?.ventasEfectivo).toBe(350);
    expect(activeBody.corte?.pagosEfectivo).toBe(300);
    expect(activeBody.corte?.ventasTarjeta).toBe(100);
    expect(activeBody.corte?.montoCalculado).toBe(1150);

    // 6. Cerrar con $1170 -> sobrante de $20
    const closeRes = await app.request(`/api/corte-caja/${opened.id}/cerrar`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ montoReal: 1170 }),
    });
    expect(closeRes.status).toBe(200);
    const closeBody = (await closeRes.json()) as {
      resumen: { montoCalculado: number; diferencia: number; resultado: string };
    };
    expect(closeBody.resumen.montoCalculado).toBe(1150);
    expect(closeBody.resumen.diferencia).toBe(20);
    expect(closeBody.resumen.resultado).toContain("Sobrante");

    // 7. Re-cierre falla con 400
    const secondClose = await app.request(`/api/corte-caja/${opened.id}/cerrar`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ montoReal: 1170 }),
    });
    expect(secondClose.status).toBe(400);
  });
});
