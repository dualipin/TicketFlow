import { z } from "zod";
import type { TicketEstado } from "./common.ts";

export const whatsappTelefonoParamSchema = z.object({
  telefono: z.string().trim().min(1, "El teléfono es obligatorio"),
});

export interface WhatsappTicketBitacoraItem {
  fecha: string;
  nota: string;
}

export interface WhatsappTicketPublico {
  folio: string;
  dispositivo: string;
  falla: string;
  estado: TicketEstado;
  costoTotal: number;
  totalPagado: number;
  saldoPendiente: number;
  estaListo: boolean;
  bitacora: WhatsappTicketBitacoraItem[];
  fechaRecepcion: string;
}

export interface WhatsappConsultaResponse {
  encontrado: boolean;
  mensaje?: string;
  cliente?: {
    id: number;
    nombre: string;
    telefono: string;
  };
  tickets: WhatsappTicketPublico[];
}

export interface WhatsappStatusResponse {
  activo: boolean;
  geminiConfigurado: boolean;
  timestamp: string;
}
