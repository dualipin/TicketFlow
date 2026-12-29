import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { createTestServerContext, type TestServerContext } from "../../test/create-test-context.ts";

describe("Módulo /api/clientes (aislado en :memory:)", () => {
  let ctx: TestServerContext;
  let app: TestServerContext["app"];
  let mostradorCookie = "";

  beforeAll(async () => {
    ctx = await createTestServerContext({ seedMode: "demo" });
    app = ctx.app;
    mostradorCookie = (await ctx.loginAs("MOSTRADOR")).cookie;
  });

  afterAll(() => {
    ctx.cleanup();
  });

  it("crea, busca por teléfono/q, valida unicidad de teléfono (409) y actualiza cliente", async () => {
    const createRes = await app.request("/api/clientes", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: mostradorCookie },
      body: JSON.stringify({
        nombre: "Andrea López",
        telefono: "5215588776655",
        notas: "Prefiere WhatsApp",
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { id: number; telefono: string };

    // Teléfono duplicado -> 409
    const dupRes = await app.request("/api/clientes", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: mostradorCookie },
      body: JSON.stringify({
        nombre: "Otro Nombre",
        telefono: "5215588776655",
      }),
    });
    expect(dupRes.status).toBe(409);

    // Buscar por teléfono exacto
    const byPhone = await app.request("/api/clientes?telefono=5215588776655", {
      headers: { Cookie: mostradorCookie },
    });
    expect(byPhone.status).toBe(200);
    const found = (await byPhone.json()) as Array<{ id: number }>;
    expect(found).toHaveLength(1);
    expect(found[0]?.id).toBe(created.id);

    // Actualizar nombre
    const updateRes = await app.request(`/api/clientes/${created.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: mostradorCookie },
      body: JSON.stringify({ nombre: "Andrea López M." }),
    });
    expect(updateRes.status).toBe(200);
    const updated = (await updateRes.json()) as { nombre: string };
    expect(updated.nombre).toBe("Andrea López M.");

    // Conflicto al cambiar al teléfono de Roberto (seed)
    const conflictUpdate = await app.request(`/api/clientes/${created.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: mostradorCookie },
      body: JSON.stringify({ telefono: "5215511223344" }),
    });
    expect(conflictUpdate.status).toBe(409);
  });
});
