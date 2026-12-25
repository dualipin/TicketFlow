import { afterAll, describe, expect, it } from "bun:test";
import { eq, inArray } from "drizzle-orm";
import { Usuario, db } from "@ticketflow/db";
import type { OperadorPublico, Usuario as UsuarioDTO } from "@ticketflow/shared";
import { createServerApp } from "../../app.ts";

const TEST_SECRET = "test-secret-key-for-admin-auth-suite-0123456789abcdef";

function extractSessionCookie(setCookieHeader: string | null): string {
  if (!setCookieHeader) return "";
  const match = setCookieHeader.match(/ticketflow_session=([^;]+)/);
  return match ? `ticketflow_session=${match[1]}` : "";
}

describe("Auth Admin Routes & Last-Admin Protection", () => {
  const app = createServerApp({ secret: TEST_SECRET });
  const createdUserIds: number[] = [];

  async function getOperadores(): Promise<OperadorPublico[]> {
    const res = await app.request("/api/auth/operadores");
    expect(res.status).toBe(200);
    return (await res.json()) as OperadorPublico[];
  }

  async function loginAs(usuarioId: number, pin: string): Promise<string> {
    const res = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuarioId, pin }),
    });
    expect(res.status).toBe(200);
    const cookie = extractSessionCookie(res.headers.get("set-cookie"));
    expect(cookie).not.toBe("");
    return cookie;
  }

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await db.delete(Usuario).where(inArray(Usuario.id, createdUserIds));
    }
    // Restore seeded users to active state in case any test modified them
    await db.update(Usuario).set({ activo: 1 });
  });

  it("rejects unauthenticated requests (401) and non-ADMIN roles (403) on /api/auth/usuarios*", async () => {
    const noAuthGet = await app.request("/api/auth/usuarios");
    expect(noAuthGet.status).toBe(401);

    const noAuthPost = await app.request("/api/auth/usuarios", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nombre: "Sin Permiso", rol: "TECNICO", pin: "9999" }),
    });
    expect(noAuthPost.status).toBe(401);

    const noAuthPatch = await app.request("/api/auth/usuarios/1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nombre: "Hack" }),
    });
    expect(noAuthPatch.status).toBe(401);

    const operadores = await getOperadores();
    const tecnico = operadores.find((u) => u.rol === "TECNICO")!;
    const mostrador = operadores.find((u) => u.rol === "MOSTRADOR")!;

    const tecnicoCookie = await loginAs(tecnico.id, "2222");
    const mostradorCookie = await loginAs(mostrador.id, "3333");

    for (const cookie of [tecnicoCookie, mostradorCookie]) {
      const getRes = await app.request("/api/auth/usuarios", {
        headers: { Cookie: cookie },
      });
      expect(getRes.status).toBe(403);

      const postRes = await app.request("/api/auth/usuarios", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookie,
        },
        body: JSON.stringify({ nombre: "No Autorizado", rol: "TECNICO", pin: "9999" }),
      });
      expect(postRes.status).toBe(403);

      const patchRes = await app.request(`/api/auth/usuarios/${tecnico.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookie,
        },
        body: JSON.stringify({ nombre: "Cambio Ilegal" }),
      });
      expect(patchRes.status).toBe(403);
    }
  });

  it("allows ADMIN full CRUD without exposing pin, including PIN reset and soft deactivate/reactivate", async () => {
    const operadores = await getOperadores();
    const admin = operadores.find((u) => u.rol === "ADMIN")!;
    const adminCookie = await loginAs(admin.id, "1234");

    // 1. Create user with 4-digit PIN
    const createRes = await app.request("/api/auth/usuarios", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
      },
      body: JSON.stringify({
        nombre: "Nuevo Técnico Prueba",
        rol: "TECNICO",
        pin: "4321",
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as UsuarioDTO;
    createdUserIds.push(created.id);

    expect(created.nombre).toBe("Nuevo Técnico Prueba");
    expect(created.rol).toBe("TECNICO");
    expect(created.activo).toBe(true);
    expect(created).not.toHaveProperty("pin");
    expect(created).not.toHaveProperty("password");

    // 2. New user can log in with the created 4-digit PIN
    const newUserCookie = await loginAs(created.id, "4321");
    expect(newUserCookie).toContain("ticketflow_session=");

    // 3. Edit nombre, rol, and reset PIN
    const updateRes = await app.request(`/api/auth/usuarios/${created.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
      },
      body: JSON.stringify({
        nombre: "Técnico Promovido",
        rol: "MOSTRADOR",
        pin: "8765",
      }),
    });
    expect(updateRes.status).toBe(200);
    const updated = (await updateRes.json()) as UsuarioDTO;
    expect(updated.nombre).toBe("Técnico Promovido");
    expect(updated.rol).toBe("MOSTRADOR");
    expect(updated).not.toHaveProperty("pin");

    // Old PIN fails, new PIN succeeds
    const oldPinRes = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuarioId: created.id, pin: "4321" }),
    });
    expect(oldPinRes.status).toBe(401);
    await loginAs(created.id, "8765");

    // 4. Deactivate without physical deletion
    const deactivateRes = await app.request(`/api/auth/usuarios/${created.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
      },
      body: JSON.stringify({ activo: false }),
    });
    expect(deactivateRes.status).toBe(200);
    const deactivated = (await deactivateRes.json()) as UsuarioDTO;
    expect(deactivated.activo).toBe(false);
    expect(deactivated).not.toHaveProperty("pin");

    // List includes both active and inactive users, never exposing pin
    const listRes = await app.request("/api/auth/usuarios", {
      headers: { Cookie: adminCookie },
    });
    expect(listRes.status).toBe(200);
    const list = (await listRes.json()) as UsuarioDTO[];
    const foundInactive = list.find((u) => u.id === created.id);
    expect(foundInactive).toBeDefined();
    expect(foundInactive?.activo).toBe(false);
    for (const u of list) {
      expect(u).not.toHaveProperty("pin");
      expect(u).not.toHaveProperty("password");
    }

    // 5. Reactivate user
    const reactivateRes = await app.request(`/api/auth/usuarios/${created.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
      },
      body: JSON.stringify({ activo: true }),
    });
    expect(reactivateRes.status).toBe(200);
    const reactivated = (await reactivateRes.json()) as UsuarioDTO;
    expect(reactivated.activo).toBe(true);
    await loginAs(created.id, "8765");
  });

  it("prevents deactivating or downgrading the last active ADMIN (409 Conflict)", async () => {
    const operadores = await getOperadores();
    const admins = operadores.filter((u) => u.rol === "ADMIN");
    expect(admins.length).toBe(1);
    const soleAdmin = admins[0]!;
    const adminCookie = await loginAs(soleAdmin.id, "1234");

    const deactivateSole = await app.request(`/api/auth/usuarios/${soleAdmin.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
      },
      body: JSON.stringify({ activo: false }),
    });
    expect(deactivateSole.status).toBe(409);

    const downgradeSole = await app.request(`/api/auth/usuarios/${soleAdmin.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
      },
      body: JSON.stringify({ rol: "TECNICO" }),
    });
    expect(downgradeSole.status).toBe(409);

    // Editing name of sole active ADMIN is still allowed
    const renameSole = await app.request(`/api/auth/usuarios/${soleAdmin.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
      },
      body: JSON.stringify({ nombre: soleAdmin.nombre }),
    });
    expect(renameSole.status).toBe(200);
  });

  it("immediately revokes access in requireAuth/requireAdmin when a logged-in user is deactivated or demoted", async () => {
    const operadores = await getOperadores();
    const mainAdmin = operadores.find((u) => u.rol === "ADMIN")!;
    const mainAdminCookie = await loginAs(mainAdmin.id, "1234");

    // Create a second ADMIN so we can demote and deactivate them
    const createSecond = await app.request("/api/auth/usuarios", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: mainAdminCookie,
      },
      body: JSON.stringify({
        nombre: "Admin Temporal",
        rol: "ADMIN",
        pin: "5678",
      }),
    });
    expect(createSecond.status).toBe(201);
    const secondAdmin = (await createSecond.json()) as UsuarioDTO;
    createdUserIds.push(secondAdmin.id);

    const secondAdminCookie = await loginAs(secondAdmin.id, "5678");

    // Second admin can access /api/auth/usuarios initially
    const initialRes = await app.request("/api/auth/usuarios", {
      headers: { Cookie: secondAdminCookie },
    });
    expect(initialRes.status).toBe(200);

    // Main admin demotes second admin to TECNICO
    const demoteRes = await app.request(`/api/auth/usuarios/${secondAdmin.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: mainAdminCookie,
      },
      body: JSON.stringify({ rol: "TECNICO" }),
    });
    expect(demoteRes.status).toBe(200);

    // Next request with second admin's existing cookie immediately returns 403
    const afterDemoteRes = await app.request("/api/auth/usuarios", {
      headers: { Cookie: secondAdminCookie },
    });
    expect(afterDemoteRes.status).toBe(403);

    // Main admin deactivates second user
    const deactivateRes = await app.request(`/api/auth/usuarios/${secondAdmin.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: mainAdminCookie,
      },
      body: JSON.stringify({ activo: false }),
    });
    expect(deactivateRes.status).toBe(200);

    // Next request with second user's existing cookie immediately fails requireAuth with 401
    const afterDeactivateRes = await app.request("/api/auth/usuarios", {
      headers: { Cookie: secondAdminCookie },
    });
    expect(afterDeactivateRes.status).toBe(401);

    // Also verify DB row still exists (no physical delete)
    const [row] = await db
      .select({ id: Usuario.id, activo: Usuario.activo })
      .from(Usuario)
      .where(eq(Usuario.id, secondAdmin.id));
    expect(row).toBeDefined();
    expect(row?.activo).toBe(0);
  });
});
