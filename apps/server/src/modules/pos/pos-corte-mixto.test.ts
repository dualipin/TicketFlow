import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { eq, inArray } from "drizzle-orm";
import { Variacion, Venta, VentaDetalle, db } from "@ticketflow/db";
import type {
  CorteCaja,
  CorteCajaActivoResponse,
  OperadorPublico,
  Venta as VentaDTO,
} from "@ticketflow/shared";
import { createServerApp } from "../../app.ts";

const TEST_SECRET = "test-secret-pos-corte-mixto-0123456789abcdef";
const app = createServerApp({ secret: TEST_SECRET });

let serviceVariacionId = 1;
let sessionCookie = "";
const createdVentaIds: number[] = [];

function extractSessionCookie(setCookieHeader: string | null): string {
  if (!setCookieHeader) return "";
  const match = setCookieHeader.match(/ticketflow_session=([^;]+)/);
  return match ? `ticketflow_session=${match[1]}` : "";
}

beforeAll(async () => {
  const [serviceVar] = await db
    .select()
    .from(Variacion)
    .where(eq(Variacion.codigo, "SRV-FORM-01"))
    .limit(1);
  if (serviceVar) {
    serviceVariacionId = serviceVar.id;
  }

  const opRes = await app.request("/api/auth/operadores");
  expect(opRes.status).toBe(200);
  const operadores = (await opRes.json()) as OperadorPublico[];
  const admin = operadores.find((u) => u.rol === "ADMIN")!;

  const loginRes = await app.request("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ usuarioId: admin.id, pin: "1234" }),
  });
  expect(loginRes.status).toBe(200);
  sessionCookie = extractSessionCookie(loginRes.headers.get("set-cookie"));
});

afterAll(async () => {
  if (createdVentaIds.length > 0) {
    await db
      .delete(VentaDetalle)
      .where(inArray(VentaDetalle.ventaId, createdVentaIds));
    await db.delete(Venta).where(inArray(Venta.id, createdVentaIds));
  }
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
      createdVentaIds.push(body.venta.id);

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
