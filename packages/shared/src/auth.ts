import { z } from "zod";
import { rolUsuarioEnum, type RolUsuario } from "./common.ts";

export const usuarioIdParamSchema = z.object({
  id: z.string().regex(/^\d+$/, "ID inválido").transform(Number),
});

export const loginPinSchema = z.object({
  usuarioId: z.coerce
    .number({ error: "Debe seleccionar un usuario (usuarioId es obligatorio)" })
    .int("Debe seleccionar un usuario (usuarioId es obligatorio)")
    .positive("Debe seleccionar un usuario (usuarioId es obligatorio)"),
  pin: z
    .union([z.string(), z.number()], { error: "El PIN es obligatorio" })
    .transform((v) => String(v).trim())
    .refine((v) => v.length > 0, "El PIN es obligatorio"),
});

export const loginPasswordSchema = z
  .object({
    usuarioId: z.coerce.number().int().positive().optional(),
    nombre: z.string().trim().min(1).optional(),
    password: z
      .string({ error: "La contraseña es obligatoria" })
      .trim()
      .min(1, "La contraseña es obligatoria"),
  })
  .refine((d) => Boolean(d.usuarioId || d.nombre), {
    message: "Debe indicar el usuarioId o el nombre de usuario",
  });

export const createUsuarioSchema = z
  .object({
    nombre: z.string({ error: "El nombre es obligatorio" }).trim().min(1, "El nombre es obligatorio"),
    rol: rolUsuarioEnum.optional().default("TECNICO"),
    pin: z
      .union([z.string(), z.number()])
      .transform((v) => String(v).trim())
      .optional(),
    password: z.string().trim().optional(),
  })
  .refine((d) => Boolean(d.pin || d.password), {
    message: "El nombre y al menos un PIN o Contraseña son obligatorios",
  });

export const updateUsuarioSchema = z.object({
  nombre: z.string().trim().min(1, "El nombre no puede estar vacío").optional(),
  rol: rolUsuarioEnum.optional(),
  pin: z
    .union([z.string(), z.number()])
    .transform((v) => String(v).trim())
    .optional(),
  password: z.string().trim().min(1).optional(),
  activo: z.union([z.boolean(), z.number().int().min(0).max(1)]).optional(),
});

export type LoginPinInput = z.input<typeof loginPinSchema>;
export type LoginPinParsed = z.infer<typeof loginPinSchema>;
export type LoginPasswordInput = z.input<typeof loginPasswordSchema>;
export type LoginPasswordParsed = z.infer<typeof loginPasswordSchema>;
export type CreateUsuarioInput = z.input<typeof createUsuarioSchema>;
export type CreateUsuarioParsed = z.infer<typeof createUsuarioSchema>;
export type UpdateUsuarioInput = z.input<typeof updateUsuarioSchema>;
export type UpdateUsuarioParsed = z.infer<typeof updateUsuarioSchema>;

export interface Usuario {
  id: number;
  nombre: string;
  rol: RolUsuario;
  pin?: string;
  password?: string;
  activo: number | boolean;
  hasPin?: boolean;
  hasPassword?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface AuthUser {
  id: number;
  nombre: string;
  rol: RolUsuario;
}

export interface LoginPinPayload {
  usuarioId: number;
  pin: string;
}

export interface LoginPasswordPayload {
  usuarioId?: number;
  nombre?: string;
  password: string;
}

export interface LoginResponse {
  message: string;
  user: AuthUser;
}
