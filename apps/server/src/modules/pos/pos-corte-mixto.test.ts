import { describe, expect, it, beforeAll } from "bun:test";
import { gt } from "drizzle-orm";
import { Variacion, db } from "@ticketflow/db";
import type { OperadorPublico } from "@ticketflow/shared";
import { createServerApp } from "../../app.ts";
import { calcularMontoEfectivoVenta } from "../corte-caja/index.ts";

const TEST_SECRET = "test-secret-pos-corte-mixto-0123456789abcdef";
const app = createServerApp({ secret: TEST_SECRET });

let sampleVariacionId = 1;
let sessionCookie = "";

function extractSessionCookie(setCookieHeader: string | null): string {
  if (!setCookieHeader) return "";
  const match = setCookieHeader.match(/ticketflow_session=([^;]+)/);
  return match ? `ticketflow_session=${match[1]}` : "";
}

beforeAll(async () => {
  const [existingVar] = await db
    .select()
    .from(Variacion)
    .where(gt(Variacion.stock, 0))
    .limit(1);
  if (existingVar) {
    sampleVariacionId = existingVar.id;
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

describe("POS & Corte de Caja - Flujo de Pago Mixto (Dual-Tender)", () => {
  describe("calcularMontoEfectivoVenta", () => {
    it("returns full amount for pure EFECTIVO sales", () => {
      const v = { total: 500, metodoPago: "EFECTIVO", notas: null };
      expect(calcularMontoEfectivoVenta(v)).toBe(500);
    });

    it("returns 0 for pure TARJETA or TRANSFERENCIA sales", () => {
      expect(calcularMontoEfectivoVenta({ total: 700, metodoPago: "TARJETA", notas: null })).toBe(0);
      expect(calcularMontoEfectivoVenta({ total: 300, metodoPago: "TRANSFERENCIA", notas: null })).toBe(0);
    });

    it("extracts exact cash portion from MIXTO sale notes", () => {
      const v = {
        total: 1200,
        metodoPago: "MIXTO",
        notas: "[Pago Mixto: efectivo=$450.50, tarjeta=$749.50] Cliente pagó anticipo en efectivo",
      };
      expect(calcularMontoEfectivoVenta(v)).toBe(450.5);
    });

    it("returns 0 if MIXTO sale note is malformed or missing", () => {
      expect(calcularMontoEfectivoVenta({ total: 500, metodoPago: "MIXTO", notas: null })).toBe(0);
      expect(calcularMontoEfectivoVenta({ total: 500, metodoPago: "MIXTO", notas: "Nota sin tag" })).toBe(0);
    });
  });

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
          items: [{ variacionId: sampleVariacionId, cantidad: 1, precioUnit: 100 }],
        }),
      });

      expect(res.status).toBe(400);
      const data = await res.json();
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
          montoTarjeta: 50, // Sum = 90, Total = 100
          items: [{ variacionId: sampleVariacionId, cantidad: 1, precioUnit: 100 }],
        }),
      });

      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toContain("no coincide con el total");
    });
  });
});
