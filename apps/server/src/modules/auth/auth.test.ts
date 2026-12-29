import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { Usuario } from "@ticketflow/db";
import type { OperadorPublico } from "@ticketflow/shared";
import { registerErrorHandler } from "../../app.ts";
import type { AppEnv } from "../../lib/session.ts";
import { createTestServerContext, type TestServerContext } from "../../test/create-test-context.ts";
import { createRequireAuth, requireAdmin } from "./auth.middleware.ts";

const TEST_SECRET = "test-secret-key-for-auth-suite-0123456789abcdef";

function extractSessionCookie(setCookieHeader: string | null): string {
  if (!setCookieHeader) return "";
  const match = setCookieHeader.match(/ticketflow_session=([^;]+)/);
  return match ? `ticketflow_session=${match[1]}` : "";
}

describe("Auth Routes & Session Middleware (PIN-only + HttpOnly Cookie)", () => {
  let currentTimeMs = 1_700_000_000_000;
  let ctx: TestServerContext;
  let app: TestServerContext["app"];

  beforeAll(async () => {
    ctx = await createTestServerContext({
      secret: TEST_SECRET,
      now: () => currentTimeMs,
    });
    app = ctx.app;
  });

  async function getOperadores(): Promise<OperadorPublico[]> {
    const res = await app.request("/api/auth/operadores");
    expect(res.status).toBe(200);
    return (await res.json()) as OperadorPublico[];
  }

  afterAll(() => {
    ctx.cleanup();
  });

  it("GET /api/auth/operadores returns minimal active operators without secrets", async () => {
    const operadores = await getOperadores();
    expect(operadores.length).toBeGreaterThanOrEqual(3);

    const first = operadores[0];
    expect(first).toHaveProperty("id");
    expect(first).toHaveProperty("nombre");
    expect(first).toHaveProperty("rol");
    expect(first).not.toHaveProperty("pin");
    expect(first).not.toHaveProperty("password");
    expect(first).not.toHaveProperty("activo");
  });

  it("POST /api/auth/login-password is removed (404)", async () => {
    const res = await app.request("/api/auth/login-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nombre: "Administrador", password: "Admin1234!" }),
    });
    expect(res.status).toBe(404);
  });

  it("POST /api/auth/login validates usuarioId and exact 4-digit PIN", async () => {
    const missingUser = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin: "1234" }),
    });
    expect(missingUser.status).toBe(400);

    const operadores = await getOperadores();
    const admin = operadores.find((u) => u.rol === "ADMIN")!;

    const badPinLength = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuarioId: admin.id, pin: "123456" }),
    });
    expect(badPinLength.status).toBe(400);
  });

  it("POST /api/auth/login sets HttpOnly cookie with conditional Secure attribute", async () => {
    const operadores = await getOperadores();
    const admin = operadores.find((u) => u.rol === "ADMIN")!;

    // HTTP local LAN: no Secure flag
    const httpRes = await app.request("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuarioId: admin.id, pin: "1234" }),
    });
    expect(httpRes.status).toBe(200);
    const httpBody = await httpRes.json();
    expect(httpBody.user).toEqual({
      id: admin.id,
      nombre: admin.nombre,
      rol: "ADMIN",
    });

    const httpCookie = httpRes.headers.get("set-cookie") ?? "";
    expect(httpCookie).toContain("ticketflow_session=");
    expect(httpCookie).toContain("HttpOnly");
    expect(httpCookie).toContain("SameSite=Lax");
    expect(httpCookie).toContain("Path=/");
    expect(httpCookie).toContain("Max-Age=28800");
    expect(httpCookie).not.toContain("Secure");

    // HTTPS via Cloudflare Tunnel (X-Forwarded-Proto: https): includes Secure
    const httpsRes = await app.request("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Forwarded-Proto": "https",
      },
      body: JSON.stringify({ usuarioId: admin.id, pin: "1234" }),
    });
    expect(httpsRes.status).toBe(200);
    const httpsCookie = httpsRes.headers.get("set-cookie") ?? "";
    expect(httpsCookie).toContain("Secure");
  });

  it("GET /api/auth/me validates cookie, 8h expiration, active status in SQLite, and POST /logout clears it", async () => {
    const operadores = await getOperadores();
    const tecnico = operadores.find((u) => u.rol === "TECNICO")!;

    // Without cookie -> null
    const unauthMe = await app.request("/api/auth/me");
    expect(unauthMe.status).toBe(200);
    expect(await unauthMe.json()).toEqual({ user: null });

    // Login as TECNICO
    const loginRes = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuarioId: tecnico.id, pin: "2222" }),
    });
    expect(loginRes.status).toBe(200);
    const cookie = extractSessionCookie(loginRes.headers.get("set-cookie"));
    expect(cookie).toContain("ticketflow_session=");

    // Valid session -> returns user
    const validMe = await app.request("/api/auth/me", {
      headers: { Cookie: cookie },
    });
    expect(validMe.status).toBe(200);
    expect(await validMe.json()).toEqual({
      user: { id: tecnico.id, nombre: tecnico.nombre, rol: "TECNICO" },
    });

    // Deactivated in SQLite -> immediate revocation
    await ctx.db.update(Usuario).set({ activo: 0 }).where(eq(Usuario.id, tecnico.id));
    const deactivatedMe = await app.request("/api/auth/me", {
      headers: { Cookie: cookie },
    });
    expect(deactivatedMe.status).toBe(200);
    expect(await deactivatedMe.json()).toEqual({ user: null });
    await ctx.db.update(Usuario).set({ activo: 1 }).where(eq(Usuario.id, tecnico.id));

    // Advance clock past 8h TTL -> expired
    currentTimeMs += 28800 * 1000 + 1000;
    const expiredMe = await app.request("/api/auth/me", {
      headers: { Cookie: cookie },
    });
    expect(expiredMe.status).toBe(200);
    expect(await expiredMe.json()).toEqual({ user: null });

    // Logout clears cookie
    const logoutRes = await app.request("/api/auth/logout", {
      method: "POST",
      headers: { Cookie: cookie },
    });
    expect(logoutRes.status).toBe(200);
    const logoutCookie = logoutRes.headers.get("set-cookie") ?? "";
    expect(logoutCookie).toContain("Max-Age=0");
  });

  it("enforces progressive rate limit: 5 failures -> 5 min -> next failure -> 15 min, reset on success", async () => {
    const operadores = await getOperadores();
    const mostrador = operadores.find((u) => u.rol === "MOSTRADOR")!;

    // 4 failed attempts -> 401
    for (let i = 0; i < 4; i++) {
      const res = await app.request("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ usuarioId: mostrador.id, pin: "9999" }),
      });
      expect(res.status).toBe(401);
    }

    // 5th failed attempt -> 429 (5 min lockout)
    const fifthRes = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuarioId: mostrador.id, pin: "9999" }),
    });
    expect(fifthRes.status).toBe(429);

    // Even valid PIN is blocked during the 5 min window
    const blockedRes = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuarioId: mostrador.id, pin: "3333" }),
    });
    expect(blockedRes.status).toBe(429);

    // Advance clock 5 min + 1s -> next failure triggers 15 min lockout
    currentTimeMs += 5 * 60 * 1000 + 1000;
    const escalatedRes = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuarioId: mostrador.id, pin: "9999" }),
    });
    expect(escalatedRes.status).toBe(429);

    // Still locked after 10 minutes (within 15 min window)
    currentTimeMs += 10 * 60 * 1000;
    const stillLockedRes = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuarioId: mostrador.id, pin: "3333" }),
    });
    expect(stillLockedRes.status).toBe(429);

    // Advance past remaining 5 min -> valid PIN succeeds and resets counter
    currentTimeMs += 5 * 60 * 1000 + 1000;
    const successRes = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuarioId: mostrador.id, pin: "3333" }),
    });
    expect(successRes.status).toBe(200);

    // Next wrong PIN returns 401 (counter was reset to 0, not 429)
    const afterResetFail = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuarioId: mostrador.id, pin: "9999" }),
    });
    expect(afterResetFail.status).toBe(401);
  });

  it("requireAuth and requireAdmin enforce authentication (401) and ADMIN role (403)", async () => {
    const protectedApp = registerErrorHandler(new Hono<AppEnv>());
    const requireAuthMiddleware = createRequireAuth({
      db: ctx.db,
      secret: TEST_SECRET,
      now: () => currentTimeMs,
    });

    protectedApp.get("/protected", requireAuthMiddleware, (c) => {
      return c.json({ user: c.get("user") });
    });
    protectedApp.get("/admin-only", requireAuthMiddleware, requireAdmin, (c) => {
      return c.json({ ok: true, user: c.get("user") });
    });

    // Unauthenticated -> 401
    const unauth = await protectedApp.request("/protected");
    expect(unauth.status).toBe(401);

    const operadores = await getOperadores();
    const tecnico = operadores.find((u) => u.rol === "TECNICO")!;
    const admin = operadores.find((u) => u.rol === "ADMIN")!;

    // Login as TECNICO
    const tecLogin = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuarioId: tecnico.id, pin: "2222" }),
    });
    const tecCookie = extractSessionCookie(tecLogin.headers.get("set-cookie"));

    const tecProtected = await protectedApp.request("/protected", {
      headers: { Cookie: tecCookie },
    });
    expect(tecProtected.status).toBe(200);
    expect(await tecProtected.json()).toEqual({
      user: { id: tecnico.id, nombre: tecnico.nombre, rol: "TECNICO" },
    });

    const tecAdmin = await protectedApp.request("/admin-only", {
      headers: { Cookie: tecCookie },
    });
    expect(tecAdmin.status).toBe(403);

    // Login as ADMIN
    const adminLogin = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuarioId: admin.id, pin: "1234" }),
    });
    const adminCookie = extractSessionCookie(adminLogin.headers.get("set-cookie"));

    const adminRes = await protectedApp.request("/admin-only", {
      headers: { Cookie: adminCookie },
    });
    expect(adminRes.status).toBe(200);
  });
});
