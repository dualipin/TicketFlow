import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { TicketFlowDb } from "@ticketflow/db";
import {
  createUsuarioSchema,
  loginPinSchema,
  updateUsuarioSchema,
  usuarioIdParamSchema,
} from "@ticketflow/shared";
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  isSecureRequest,
  resolveAuthSecret,
  signSessionToken,
  verifySessionToken,
  type AppEnv,
} from "../../lib/session.ts";
import { throwOnValidationError } from "../../lib/validate.ts";
import { createRequireAuth, requireAdmin } from "./auth.middleware.ts";
import { createAuthService } from "./auth.service.ts";

export interface AuthRoutesOptions {
  db?: TicketFlowDb;
  secret?: string;
  now?: () => number;
}

export function createAuthRoutes(options: AuthRoutesOptions = {}): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  const secret = resolveAuthSecret(options.secret);
  const now = options.now ?? Date.now;
  const service = createAuthService({ db: options.db, now });
  const requireAuthMiddleware = createRequireAuth({ db: options.db, secret, now });

  // GET /api/auth/operadores - Lista pública mínima de operadores activos para LockScreen
  routes.get("/operadores", async (c) => {
    const operadores = await service.listOperadores();
    return c.json(operadores);
  });

  // POST /api/auth/login - Inicio de sesión uniforme con usuarioId + PIN de 4 dígitos
  routes.post(
    "/login",
    zValidator("json", loginPinSchema, throwOnValidationError),
    async (c) => {
      const body = c.req.valid("json");
      const result = await service.loginPin(body);
      const token = signSessionToken(result.user.id, secret, now);

      setCookie(c, SESSION_COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: "Lax",
        path: "/",
        maxAge: SESSION_TTL_SECONDS,
        secure: isSecureRequest(c),
      });

      return c.json(result);
    }
  );

  // POST /api/auth/logout - Cierra sesión expirando la cookie
  routes.post("/logout", (c) => {
    deleteCookie(c, SESSION_COOKIE_NAME, {
      httpOnly: true,
      sameSite: "Lax",
      path: "/",
      secure: isSecureRequest(c),
    });

    return c.json({ message: "Sesión cerrada" });
  });

  // GET /api/auth/me - Devuelve { user: AuthUser | null } validando cookie y SQLite
  routes.get("/me", async (c) => {
    const token = getCookie(c, SESSION_COOKIE_NAME);
    if (!token) {
      return c.json({ user: null });
    }

    const payload = verifySessionToken(token, secret, now);
    if (!payload) {
      return c.json({ user: null });
    }

    const user = await service.findActiveAuthUserById(payload.sub);
    return c.json({ user });
  });

  // GET /api/auth/usuarios - Lista administrativa de usuarios (solo ADMIN)
  routes.get("/usuarios", requireAuthMiddleware, requireAdmin, async (c) => {
    const usuarios = await service.listUsuarios();
    return c.json(usuarios);
  });

  // POST /api/auth/usuarios - Crear nuevo usuario con PIN hasheado (solo ADMIN)
  routes.post(
    "/usuarios",
    requireAuthMiddleware,
    requireAdmin,
    zValidator("json", createUsuarioSchema, throwOnValidationError),
    async (c) => {
      const body = c.req.valid("json");
      const created = await service.createUsuario(body);
      return c.json(created, 201);
    }
  );

  // PATCH /api/auth/usuarios/:id - Modificar usuario (solo ADMIN)
  routes.patch(
    "/usuarios/:id",
    requireAuthMiddleware,
    requireAdmin,
    zValidator("param", usuarioIdParamSchema, throwOnValidationError),
    zValidator("json", updateUsuarioSchema, throwOnValidationError),
    async (c) => {
      const { id } = c.req.valid("param");
      const body = c.req.valid("json");
      const updated = await service.updateUsuario(id, body);
      return c.json(updated);
    }
  );

  return routes;
}

export const authRoutes = createAuthRoutes();
