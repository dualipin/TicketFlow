import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { eq } from "drizzle-orm";
import { Variacion } from "@ticketflow/db";
import type {
  CorteCaja,
  CorteCajaActivoResponse,
  Venta as VentaDTO,
} from "@ticketflow/shared";
import { createTestServerContext, type TestServerContext } from "../../test/create-test-context.ts";

let ctx: TestServerContext;
let app: TestServerContext["app"];
let serviceVariacionId = 1;
let sessionCookie = "";

beforeAll(async () => {
  ctx = await createTestServerContext({
    secret: "test-secret-pos-corte-mixto-0123456789abcdef",
  });
  app = ctx.app;

  const [serviceVar] = await ctx.db
    .select()
    .from(Variacion)
    .where(eq(Variacion.codigo, "SRV-FORM-01"))
    .limit(1);
  if (serviceVar) {
    serviceVariacionId = serviceVar.id;
  }

  const login = await ctx.loginAs("ADMIN");
  sessionCookie = login.cookie;
});

afterAll(() => {
  ctx.cleanup();
});

describe("POS & Corte de Caja - Flujo de Pago Mixto (Dual-Tender)", () => {
  describe("POST /api/pos/ventas - Validación de Pago Mixto", () => {
    it("rejects MIXTO payment when montoEfectivo or montoTarjeta are missing", async () => {
      const res = await app.request("/api/pos/ventas", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: sessionCookie,
        },
        body: JSON.stringify({
          metodoPago: "MIXTO",
          items: [{ variacionId: serviceVariacionId, cantidad: 1, precioUnit: 100 }],
        }),
      });

      expect(res.status).toBe(400);
      const data = (await res.json()) as { error: string };
      expect(data.error).toContain("montoEfectivo");
    });

    it("rejects MIXTO payment when cash + card does not match total", async () => {
      const res = await app.request("/api/pos/ventas", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: sessionCookie,
        },
        body: JSON.stringify({
          metodoPago: "MIXTO",
          montoEfectivo: 40,
          montoTarjeta: 50,
          items: [{ variacionId: serviceVariacionId, cantidad: 1, precioUnit: 100 }],
        }),
      });

      expect(res.status).toBe(400);
      const data = (await res.json()) as { error: string };
      expect(data.error).toContain("no coincide con el total");
    });
  });

  describe("Persistencia y Corte de Caja con columnas reales", () => {
    it("persiste montoEfectivo y montoTarjeta sin prefijo en notas y cuadra el Corte de Caja", async () => {
      const beforeActivoRes = await app.request("/api/corte-caja/activo", {
        headers: { Cookie: sessionCookie },
      });
      expect(beforeActivoRes.status).toBe(200);
      const beforeActivo =
        (await beforeActivoRes.json()) as CorteCajaActivoResponse;
      const ventasEfBefore = beforeActivo.corte?.ventasEfectivo ?? 0;

      const res = await app.request("/api/pos/ventas", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: sessionCookie,
        },
        body: JSON.stringify({
          metodoPago: "MIXTO",
          montoEfectivo: 150,
          montoTarjeta: 200,
          notas: "Nota limpia del cajero",
          items: [{ variacionId: serviceVariacionId, cantidad: 1, precioUnit: 350 }],
        }),
      });

      expect(res.status).toBe(201);
      const body = (await res.json()) as { venta: VentaDTO };

      expect(body.venta.total).toBe(350);
      expect(body.venta.montoEfectivo).toBe(150);
      expect(body.venta.montoTarjeta).toBe(200);
      expect(body.venta.notas).toBe("Nota limpia del cajero");
      expect(body.venta.notas).not.toContain("[Pago Mixto:");

      if (beforeActivo.activo && beforeActivo.corte) {
        const afterActivoRes = await app.request("/api/corte-caja/activo", {
          headers: { Cookie: sessionCookie },
        });
        expect(afterActivoRes.status).toBe(200);
        const afterActivo =
          (await afterActivoRes.json()) as CorteCajaActivoResponse;
        expect(afterActivo.corte?.ventasEfectivo).toBe(ventasEfBefore + 150);

        const listRes = await app.request("/api/corte-caja", {
          headers: { Cookie: sessionCookie },
        });
        expect(listRes.status).toBe(200);
        const cortes = (await listRes.json()) as CorteCaja[];
        const target = cortes.find((c) => c.id === beforeActivo.corte?.id);
        expect(target).toBeDefined();
        expect(target?.ventasEfectivo).toBe(ventasEfBefore + 150);
      }
    });
  });
});
