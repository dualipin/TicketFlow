import { z } from "zod";
import { metodoPagoVentaEnum, type MetodoPagoVenta } from "./common.ts";
import type { Usuario } from "./auth.ts";
import type { Cliente } from "./clientes.ts";
import type { VariacionWithProducto } from "./inventario.ts";

export const ventaIdParamSchema = z.object({
  id: z.string().regex(/^\d+$/, "ID inválido").transform(Number),
});

export const searchVentasQuerySchema = z.object({
  corteCajaId: z
    .string()
    .regex(/^\d+$/, "corteCajaId debe ser numérico")
    .transform(Number)
    .optional(),
  usuarioId: z
    .string()
    .regex(/^\d+$/, "usuarioId debe ser numérico")
    .transform(Number)
    .optional(),
});

export const createVentaItemSchema = z.object({
  variacionId: z.coerce.number().int().positive(),
  cantidad: z.coerce.number().int().min(1).default(1),
  precioUnit: z.coerce.number().min(0).optional(),
});

export const createVentaSchema = z.object({
  usuarioId: z.coerce
    .number({ error: "usuarioId e items (lista de productos) son obligatorios" })
    .int()
    .positive("usuarioId e items (lista de productos) son obligatorios"),
  items: z
    .array(createVentaItemSchema, {
      error: "usuarioId e items (lista de productos) son obligatorios",
    })
    .min(1, "usuarioId e items (lista de productos) son obligatorios"),
  clienteId: z.coerce.number().int().positive().nullable().optional(),
  metodoPago: metodoPagoVentaEnum.optional().default("EFECTIVO"),
  montoEfectivo: z.coerce.number().optional(),
  montoTarjeta: z.coerce.number().optional(),
  notas: z.string().trim().optional().nullable(),
});

export type SearchVentasQuery = z.infer<typeof searchVentasQuerySchema>;
export type CreateVentaItemInput = z.input<typeof createVentaItemSchema>;
export type CreateVentaItemParsed = z.infer<typeof createVentaItemSchema>;
export type CreateVentaInput = z.input<typeof createVentaSchema>;
export type CreateVentaParsed = z.infer<typeof createVentaSchema>;

export interface VentaDetalle {
  id: number;
  ventaId: number;
  variacionId: number;
  cantidad: number;
  precioUnit: number;
  subtotal: number;
  variacion?: VariacionWithProducto;
}

export interface Venta {
  id: number;
  corteCajaId: number | null;
  clienteId: number | null;
  usuarioId: number;
  total: number;
  metodoPago: MetodoPagoVenta;
  notas: string | null;
  fecha: string;
  detalles?: VentaDetalle[];
  cliente?: Cliente | null;
  usuario?: Usuario;
}

export interface VentaFilters {
  corteCajaId?: number;
  usuarioId?: number;
}
