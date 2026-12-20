import { z } from "zod";
import {
  metodoPagoEnum,
  ticketEstadoEnum,
  type MetodoPago,
  type TicketEstado,
} from "./common.ts";
import type { TicketAdjunto } from "./adjuntos.ts";
import type { Usuario } from "./auth.ts";
import type { Cliente } from "./clientes.ts";

export const tallerTicketIdParamSchema = z.object({
  id: z.string().regex(/^\d+$/, "ID inválido").transform(Number),
});

export const searchTicketsQuerySchema = z.object({
  estado: z.string().trim().optional(),
  q: z.string().trim().optional(),
  tecnicoId: z
    .string()
    .regex(/^\d+$/, "tecnicoId debe ser numérico")
    .transform(Number)
    .optional(),
  conSaldo: z.string().trim().optional(),
});

export const createTicketSchema = z
  .object({
    clienteId: z.coerce.number().int().positive().optional(),
    nombreCliente: z.string().trim().optional(),
    telefonoCliente: z.string().trim().optional(),
    notasCliente: z.string().trim().optional(),
    dispositivo: z
      .string({ error: "Dispositivo y falla reportada son obligatorios" })
      .trim()
      .min(1, "Dispositivo y falla reportada son obligatorios"),
    falla: z
      .string({ error: "Dispositivo y falla reportada son obligatorios" })
      .trim()
      .min(1, "Dispositivo y falla reportada son obligatorios"),
    contrasena: z.string().trim().optional(),
    accesorios: z.string().trim().optional(),
    fotoRecepcion: z.string().trim().optional(),
    fotoAccesorios: z.string().trim().optional(),
    costoTotal: z.coerce.number().min(0).optional().default(0),
    anticipo: z.coerce.number().min(0).optional().default(0),
    metodoPago: metodoPagoEnum.optional().default("EFECTIVO"),
    usuarioId: z.coerce.number().int().positive().optional(),
    notaInicial: z.string().trim().optional(),
    notaEsPrivada: z.boolean().optional(),
    tecnicoId: z.coerce.number().int().positive().optional(),
    adjuntoIds: z.array(z.coerce.number().int().positive()).optional(),
  })
  .refine(
    (d) => Boolean(d.clienteId || (d.nombreCliente?.trim() && d.telefonoCliente?.trim())),
    { message: "Se requiere clienteId o (nombreCliente y telefonoCliente)" }
  );

export const updateTicketEstadoSchema = z.object({
  estado: z
    .string({ error: "El nuevo estado es requerido" })
    .trim()
    .min(1, "El nuevo estado es requerido")
    .transform((s) => s.toUpperCase())
    .pipe(ticketEstadoEnum),
  usuarioId: z.coerce.number().int().positive().optional(),
  nota: z.string().trim().optional(),
  esPrivada: z.boolean().optional(),
});

export const updateTicketCostoSchema = z.object({
  costoTotal: z.number({ error: "costoTotal debe ser un número" }),
  usuarioId: z.coerce.number().int().positive().optional(),
});

export const addBitacoraSchema = z.object({
  usuarioId: z.coerce.number({ error: "nota y usuarioId son obligatorios" }).int().positive(),
  nota: z
    .string({ error: "nota y usuarioId son obligatorios" })
    .trim()
    .min(1, "nota y usuarioId son obligatorios"),
  esPrivada: z.boolean().optional(),
});

export const registerPagoSchema = z.object({
  usuarioId: z.coerce.number({ error: "monto y usuarioId son obligatorios" }).int().positive(),
  monto: z.coerce
    .number({ error: "monto y usuarioId son obligatorios" })
    .positive("El monto debe ser mayor a 0"),
  metodoPago: metodoPagoEnum.optional().default("EFECTIVO"),
  notas: z.string().trim().optional().nullable(),
});

export type SearchTicketsQuery = z.infer<typeof searchTicketsQuerySchema>;
export type CreateTicketInput = z.input<typeof createTicketSchema>;
export type CreateTicketParsed = z.infer<typeof createTicketSchema>;
export type UpdateTicketEstadoBody = z.infer<typeof updateTicketEstadoSchema>;
export type UpdateTicketCostoBody = z.infer<typeof updateTicketCostoSchema>;
export type AddBitacoraBody = z.infer<typeof addBitacoraSchema>;
export type RegisterPagoBody = z.infer<typeof registerPagoSchema>;
export type RegisterPagoParsed = z.infer<typeof registerPagoSchema>;

// Composite frontend mutation inputs (include route param `id` / `ticketId`)
export interface UpdateTicketStatusInput {
  id: number;
  estado: TicketEstado;
  usuarioId?: number;
  nota?: string;
  esPrivada?: boolean;
}

export interface AddBitacoraInput {
  ticketId: number;
  usuarioId: number;
  nota: string;
  esPrivada?: boolean;
}

export interface UpdateTicketCostoInput {
  id: number;
  costoTotal: number;
  usuarioId?: number;
}

export interface RegisterPagoInput {
  ticketId: number;
  usuarioId: number;
  monto: number;
  metodoPago?: MetodoPago;
  notas?: string;
}

export interface Bitacora {
  id: number;
  ticketId: number;
  usuarioId: number;
  nota: string;
  esPrivada: number; // 0 o 1
  createdAt: string;
  updatedAt: string;
}

export interface HistorialPago {
  id: number;
  ticketId: number;
  usuarioId: number;
  corteCajaId: number | null;
  monto: number;
  metodoPago: MetodoPago;
  notas: string | null;
  fecha: string;
}

export interface Ticket {
  id: number;
  folio: string;
  clienteId: number;
  tecnicoId: number | null;
  estado: TicketEstado;
  dispositivo: string;
  falla: string;
  contrasena: string | null;
  accesorios: string | null;
  fotoRecepcion: string | null;
  fotoAccesorios: string | null;
  costoTotal: number;
  saldoPendiente: number;
  createdAt: string;
  updatedAt: string;
  cliente: Cliente;
  tecnico: Usuario | null;
  adjuntos?: TicketAdjunto[];
  bitacora: Bitacora[];
  historialPagos: HistorialPago[];
}

export interface TicketFilters {
  estado?: TicketEstado | "ALL";
  q?: string;
  tecnicoId?: number;
  conSaldo?: boolean;
}
