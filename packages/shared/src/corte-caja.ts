import { z } from "zod";
import type { CorteCajaEstado } from "./common.ts";
import type { Usuario } from "./auth.ts";
import type { Venta } from "./pos.ts";
import type { HistorialPago } from "./taller.ts";

export const corteIdParamSchema = z.object({
  id: z.string().regex(/^\d+$/, "ID inválido").transform(Number),
});

export const abrirCorteSchema = z.object({
  usuarioId: z.coerce
    .number({ error: "usuarioId es obligatorio para abrir caja" })
    .int("usuarioId es obligatorio para abrir caja")
    .positive("usuarioId es obligatorio para abrir caja"),
  montoInicial: z.coerce.number().min(0).optional().default(0),
  notas: z.string().trim().optional().nullable(),
});

export const cerrarCorteSchema = z.object({
  montoReal: z.coerce.number({
    error: "Se requiere el montoReal (dinero físico contado)",
  }),
  notas: z.string().trim().optional().nullable(),
});

export type AbrirCorteInput = z.input<typeof abrirCorteSchema>;
export type AbrirCorteParsed = z.infer<typeof abrirCorteSchema>;
export type CerrarCorteInput = z.input<typeof cerrarCorteSchema>;
export type CerrarCorteParsed = z.infer<typeof cerrarCorteSchema>;

export interface CorteCaja {
  id: number;
  usuarioId: number;
  montoInicial: number;
  montoCalculado: number;
  montoReal: number | null;
  diferencia: number | null;
  estado: CorteCajaEstado;
  notas: string | null;
  fechaApertura: string;
  fechaCierre: string | null;
  createdAt?: string;
  updatedAt?: string;
  usuario?: Usuario;
  ventas?: Venta[];
  pagosCobrados?: HistorialPago[];
}

export interface CorteCajaActivo extends CorteCaja {
  ventasEfectivo: number;
  pagosEfectivo: number;
}

export interface CorteCajaActivoResponse {
  activo: boolean;
  corte: CorteCajaActivo | null;
}

export interface CerrarCorteResumen {
  id: number;
  montoInicial: number;
  ventasEfectivo: number;
  pagosEfectivo: number;
  montoCalculado: number;
  montoReal: number;
  diferencia: number;
  resultado: string;
}

export interface CerrarCorteResponse {
  mensaje: string;
  resumen: CerrarCorteResumen;
  corte: CorteCaja;
}
