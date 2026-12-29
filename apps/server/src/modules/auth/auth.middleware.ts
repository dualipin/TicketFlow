import { and, eq } from "drizzle-orm";
import type { MiddlewareHandler } from "hono";
import { getCookie } from "hono/cookie";
import { Usuario, db as defaultDb, type TicketFlowDb } from "@ticketflow/db";
import type { RolUsuario } from "@ticketflow/shared";
import { ForbiddenError, UnauthorizedError } from "../../lib/errors.ts";
import {
  SESSION_COOKIE_NAME,
  resolveAuthSecret,
  verifySessionToken,
  type AppEnv,
} from "../../lib/session.ts";

export interface AuthMiddlewareOptions {
  db?: TicketFlowDb;
  secret?: string;
  now?: () => number;
}

/**
 * Verifies the signed session cookie and checks the Usuario row by PK in SQLite
 * to ensure immediate revocation when a user is deactivated or their role changes.
 */
export function createRequireAuth(
  options: AuthMiddlewareOptions = {}
): MiddlewareHandler<AppEnv> {
  const database = options.db ?? defaultDb;
  const secret = resolveAuthSecret(options.secret);
  const now = options.now ?? Date.now;

  return async (c, next) => {
    const token = getCookie(c, SESSION_COOKIE_NAME);
    if (!token) {
      throw new UnauthorizedError("Sesión no iniciada");
    }

    const payload = verifySessionToken(token, secret, now);
    if (!payload) {
      throw new UnauthorizedError("Sesión inválida o expirada");
    }

    const [user] = await database
      .select({
        id: Usuario.id,
        nombre: Usuario.nombre,
        rol: Usuario.rol,
      })
      .from(Usuario)
      .where(and(eq(Usuario.id, payload.sub), eq(Usuario.activo, 1)))
      .limit(1);

    if (!user) {
      throw new UnauthorizedError("Usuario no encontrado o inactivo");
    }

    c.set("user", {
      id: user.id,
      nombre: user.nombre,
      rol: user.rol as RolUsuario,
    });

    await next();
  };
}

export const requireAuth: MiddlewareHandler<AppEnv> = createRequireAuth();

export const requireAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = c.get("user");
  if (!user) {
    throw new UnauthorizedError("Sesión no iniciada");
  }
  if (user.rol !== "ADMIN") {
    throw new ForbiddenError("Acceso restringido a administradores");
  }
  await next();
};
