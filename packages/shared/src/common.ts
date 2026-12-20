import { z } from "zod";

export const ticketEstadoEnum = z.enum([
  "RECIBIDO",
  "DIAGNOSTICO",
  "EN_REPARACION",
  "LISTO",
  "ENTREGADO",
  "CANCELADO",
]);

export type TicketEstado = z.infer<typeof ticketEstadoEnum>;

export const metodoPagoEnum = z.enum(["EFECTIVO", "TARJETA", "TRANSFERENCIA"]);

export type MetodoPago = z.infer<typeof metodoPagoEnum>;

export const metodoPagoVentaEnum = z.enum([
  "EFECTIVO",
  "TARJETA",
  "TRANSFERENCIA",
  "MIXTO",
]);

export type MetodoPagoVenta = z.infer<typeof metodoPagoVentaEnum>;

export const rolUsuarioEnum = z.enum(["ADMIN", "TECNICO", "MOSTRADOR"]);

export type RolUsuario = z.infer<typeof rolUsuarioEnum>;

export const corteCajaEstadoEnum = z.enum(["ABIERTO", "CERRADO"]);

export type CorteCajaEstado = z.infer<typeof corteCajaEstadoEnum>;

export const tipoAdjuntoEnum = z.enum(["IMAGEN", "AUDIO", "VIDEO"]);

export type TipoAdjunto = z.infer<typeof tipoAdjuntoEnum>;

export function numericIdParamSchema(fieldLabel = "ID") {
  return z.object({
    id: z
      .string()
      .regex(/^\d+$/, `El ${fieldLabel} debe ser numérico`)
      .transform(Number),
  });
}
