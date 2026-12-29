import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createDatabase, type TicketFlowDb } from "@ticketflow/db";
import { runStartupMigrations } from "@ticketflow/db/migrate";
import { ensureInitialAdmin, seed } from "@ticketflow/db/seed";
import type { OperadorPublico, RolUsuario } from "@ticketflow/shared";
import { createServerApp, type ServerAppOptions } from "../app.ts";
import { createLocalUploadsStorage, type UploadsStorage } from "../lib/uploads-storage.ts";

export type TestSeedMode = "demo" | "admin-only" | "empty";

export interface TestServerContextOptions {
  seedMode?: TestSeedMode;
  secret?: string;
  now?: () => number;
  impresion?: ServerAppOptions["impresion"];
}

export interface TestServerContext {
  app: ReturnType<typeof createServerApp>;
  db: TicketFlowDb;
  uploadsDir: string;
  uploadsStorage: UploadsStorage;
  extractSessionCookie: (setCookieHeader: string | null) => string;
  loginWithCredentials: (usuarioId: number, pin: string) => Promise<string>;
  loginAs: (rol: RolUsuario) => Promise<{ cookie: string; operador: OperadorPublico }>;
  cleanup: () => void;
}

const DEFAULT_TEST_PINS: Record<RolUsuario, string> = {
  ADMIN: "1234",
  TECNICO: "2222",
  MOSTRADOR: "3333",
};

export function extractSessionCookie(setCookieHeader: string | null): string {
  if (!setCookieHeader) return "";
  const match = setCookieHeader.match(/ticketflow_session=([^;]+)/);
  return match ? `ticketflow_session=${match[1]}` : "";
}

/**
 * Levanta una instancia de servidor completamente aislada en SQLite `:memory:`
 * y un directorio temporal exclusivo para archivos subidos.
 */
export async function createTestServerContext(
  options: TestServerContextOptions = {}
): Promise<TestServerContext> {
  const conn = createDatabase(":memory:");
  runStartupMigrations({
    database: conn.db,
    sqliteClient: conn.sqlite,
    databasePath: conn.path,
  });

  const seedMode = options.seedMode ?? "demo";
  if (seedMode === "demo") {
    await seed(conn.db);
  } else if (seedMode === "admin-only") {
    await ensureInitialAdmin(conn.db);
  }

  const uploadsDir = mkdtempSync(path.join(tmpdir(), "ticketflow-test-uploads-"));
  const uploadsStorage = createLocalUploadsStorage(uploadsDir);

  const app = createServerApp({
    db: conn.db,
    uploadsStorage,
    secret: options.secret ?? "test-secret-key-0123456789abcdef0123456789",
    now: options.now,
    impresion: options.impresion,
  });

  async function loginWithCredentials(usuarioId: number, pin: string): Promise<string> {
    const res = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuarioId, pin }),
    });
    if (res.status !== 200) {
      throw new Error(`Login falló con status ${res.status}`);
    }
    const cookie = extractSessionCookie(res.headers.get("set-cookie"));
    if (!cookie) {
      throw new Error("No se recibió cookie de sesión en login");
    }
    return cookie;
  }

  async function loginAs(rol: RolUsuario): Promise<{ cookie: string; operador: OperadorPublico }> {
    const opRes = await app.request("/api/auth/operadores");
    if (opRes.status !== 200) {
      throw new Error(`Error al listar operadores: ${opRes.status}`);
    }
    const operadores = (await opRes.json()) as OperadorPublico[];
    const operador = operadores.find((u) => u.rol === rol);
    if (!operador) {
      throw new Error(`No hay operador seedeado con rol ${rol}`);
    }
    const cookie = await loginWithCredentials(operador.id, DEFAULT_TEST_PINS[rol]);
    return { cookie, operador };
  }

  return {
    app,
    db: conn.db,
    uploadsDir,
    uploadsStorage,
    extractSessionCookie,
    loginWithCredentials,
    loginAs,
    cleanup: () => {
      conn.close();
      rmSync(uploadsDir, { recursive: true, force: true });
    },
  };
}
