import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { createTestServerContext, type TestServerContext } from "../../test/create-test-context.ts";

describe("Módulo /api/whatsapp (aislado en :memory:)", () => {
  let ctx: TestServerContext;
  let app: TestServerContext["app"];

  beforeAll(async () => {
    ctx = await createTestServerContext({ seedMode: "demo" });
    app = ctx.app;
  });

  afterAll(() => {
    ctx.cleanup();
  });

  it("consulta tickets públicos por teléfono y filtra estrictamente notas con esPrivada === 1", async () => {
    const res = await app.request("/api/whatsapp/consultar/5215511223344");
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      encontrado: boolean;
      cliente: { nombre: string };
      tickets: Array<{
        folio: string;
        bitacora: Array<{ nota: string }>;
      }>;
    };

    expect(data.encontrado).toBe(true);
    expect(data.cliente.nombre).toBe("Roberto Gómez");
    expect(data.tickets).toHaveLength(1);
    expect(data.tickets[0]?.folio).toBe("TK-1001");

    // En seed, TK-1001 tiene 1 nota pública y 1 privada ("capacitor C3201")
    const notas = data.tickets[0]?.bitacora.map((b) => b.nota) ?? [];
    expect(notas).toHaveLength(1);
    expect(notas[0]).toContain("anticipo de $500");
    expect(notas.some((n) => n.includes("C3201"))).toBe(false);
  });

  it("devuelve encontrado: false para teléfono sin reparaciones", async () => {
    const res = await app.request("/api/whatsapp/consultar/5215599990000");
    expect(res.status).toBe(200);
    const data = (await res.json()) as { encontrado: boolean; tickets: unknown[] };
    expect(data.encontrado).toBe(false);
    expect(data.tickets).toHaveLength(0);
  });
});
