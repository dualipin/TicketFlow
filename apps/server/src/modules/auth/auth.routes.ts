import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import {
  createUsuarioSchema,
  loginPasswordSchema,
  loginPinSchema,
  updateUsuarioSchema,
  usuarioIdParamSchema,
} from "@ticketflow/shared";
import { throwOnValidationError } from "../../lib/validate.ts";
import { authService } from "./auth.service.ts";

export const authRoutes = new Hono();

// POST /api/auth/login-pin - Inicio rápido de sesión mediante selección de usuario + PIN
authRoutes.post(
  "/login-pin",
  zValidator("json", loginPinSchema, throwOnValidationError),
  async (c) => {
    const body = c.req.valid("json");
    const result = await authService.loginPin(body);
    return c.json(result);
  }
);

// POST /api/auth/login-password - Inicio de sesión tradicional para Dueño/ADMIN o acceso remoto
authRoutes.post(
  "/login-password",
  zValidator("json", loginPasswordSchema, throwOnValidationError),
  async (c) => {
    const body = c.req.valid("json");
    const result = await authService.loginPassword(body);
    return c.json(result);
  }
);

// GET /api/auth/usuarios - Lista de usuarios para pantalla de bloqueo o administración
authRoutes.get("/usuarios", async (c) => {
  const usuarios = await authService.listUsuarios();
  return c.json(usuarios);
});

// POST /api/auth/usuarios - Crear nuevo usuario con PIN y/o contraseña hasheados
authRoutes.post(
  "/usuarios",
  zValidator("json", createUsuarioSchema, throwOnValidationError),
  async (c) => {
    const body = c.req.valid("json");
    const created = await authService.createUsuario(body);
    return c.json(created, 201);
  }
);

// PATCH /api/auth/usuarios/:id - Modificar usuario
authRoutes.patch(
  "/usuarios/:id",
  zValidator("param", usuarioIdParamSchema, throwOnValidationError),
  zValidator("json", updateUsuarioSchema, throwOnValidationError),
  async (c) => {
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const updated = await authService.updateUsuario(id, body);
    return c.json(updated);
  }
);
