import { z } from "zod";
import { rolUsuarioEnum, type RolUsuario } from "./common.ts";

const pin4Schema = z
  .union([z.string(), z.number()], { error: "El PIN es obligatorio" })
  .transform((v) => String(v).trim())
  .refine((v) => /^\d{4}$/.test(v), "El PIN debe ser de exactamente 4 dígitos numéricos");

export const usuarioIdParamSchema = z.object({
  id: z.string().regex(/^\d+$/, "ID inválido").transform(Number),
});

export const loginPinSchema = z.object({
  usuarioId: z.coerce
    .number({ error: "Debe seleccionar un usuario (usuarioId es obligatorio)" })
    .int("Debe seleccionar un usuario (usuarioId es obligatorio)")
    .positive("Debe seleccionar un usuario (usuarioId es obligatorio)"),
  pin: pin4Schema,
});

export const createUsuarioSchema = z.object({
  nombre: z.string({ error: "El nombre es obligatorio" }).trim().min(1, "El nombre es obligatorio"),
  rol: rolUsuarioEnum.optional().default("TECNICO"),
  pin: pin4Schema,
});

export const updateUsuarioSchema = z.object({
  nombre: z.string().trim().min(1, "El nombre no puede estar vacío").optional(),
  rol: rolUsuarioEnum.optional(),
  pin: pin4Schema.optional(),
  activo: z.union([z.boolean(), z.number().int().min(0).max(1)]).optional(),
});

export type LoginPinInput = z.input<typeof loginPinSchema>;
export type LoginPinParsed = z.infer<typeof loginPinSchema>;
export type CreateUsuarioInput = z.input<typeof createUsuarioSchema>;
export type CreateUsuarioParsed = z.infer<typeof createUsuarioSchema>;
export type UpdateUsuarioInput = z.input<typeof updateUsuarioSchema>;
export type UpdateUsuarioParsed = z.infer<typeof updateUsuarioSchema>;

export interface OperadorPublico {
  id: number;
  nombre: string;
  rol: RolUsuario;
}

export interface Usuario {
  id: number;
  nombre: string;
  rol: RolUsuario;
  activo: number | boolean;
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

export interface LoginResponse {
  message: string;
  user: AuthUser;
}

export interface MeResponse {
  user: AuthUser | null;
}
