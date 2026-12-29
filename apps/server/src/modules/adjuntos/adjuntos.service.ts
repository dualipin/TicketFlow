import { eq } from "drizzle-orm";
import { Ticket, TicketAdjunto, db as defaultDb, type TicketFlowDb } from "@ticketflow/db";
import {
  ADJUNTO_LIMITS,
  ALLOWED_MIME_TYPES,
  type TipoAdjunto,
} from "@ticketflow/shared";
import { BadRequestError, NotFoundError } from "../../lib/errors.ts";
import { createLocalUploadsStorage, type UploadsStorage } from "../../lib/uploads-storage.ts";

function normalizeMimeType(rawMime: string): string {
  return rawMime.split(";")[0]?.trim().toLowerCase() ?? "";
}

export interface UploadAdjuntoParams {
  file: File;
  ticketId?: number;
  duracionSegundos?: number;
}

export interface AdjuntosServiceOptions {
  db?: TicketFlowDb;
  uploadsStorage?: UploadsStorage;
}

export function createAdjuntosService(options: AdjuntosServiceOptions = {}) {
  const database = options.db ?? defaultDb;
  const storage = options.uploadsStorage ?? createLocalUploadsStorage();

  return {
    async listByTicket(ticketId: number) {
      const [ticket] = await database
        .select({ id: Ticket.id })
        .from(Ticket)
        .where(eq(Ticket.id, ticketId))
        .limit(1);
      if (!ticket) {
        throw new NotFoundError(`Ticket con ID ${ticketId} no encontrado`);
      }

      return await database
        .select()
        .from(TicketAdjunto)
        .where(eq(TicketAdjunto.ticketId, ticketId));
    },

    async upload({ file, ticketId, duracionSegundos }: UploadAdjuntoParams) {
      const cleanMime = normalizeMimeType(file.type);
      const mimeConfig = ALLOWED_MIME_TYPES[cleanMime];

      if (!mimeConfig) {
        throw new BadRequestError(
          `Formato de archivo no soportado (${file.type || "desconocido"}). Use imágenes (JPG, PNG, WEBP), audio (WEBM, MP4, MP3, WAV) o video (WEBM, MP4).`
        );
      }

      const { tipo, defaultExt } = mimeConfig;

      // Validar tamaño según tipo
      if (tipo === "IMAGEN" && file.size > ADJUNTO_LIMITS.MAX_IMAGE_BYTES) {
        throw new BadRequestError("La imagen excede el límite máximo de 10 MB.");
      }
      if (tipo === "AUDIO" && file.size > ADJUNTO_LIMITS.MAX_AUDIO_BYTES) {
        throw new BadRequestError("El archivo de audio excede el límite máximo de 15 MB.");
      }
      if (tipo === "VIDEO" && file.size > ADJUNTO_LIMITS.MAX_VIDEO_BYTES) {
        throw new BadRequestError("El archivo de video excede el límite máximo de 25 MB.");
      }

      // Validar duración si fue reportada
      if (duracionSegundos !== undefined && !Number.isNaN(duracionSegundos)) {
        if (tipo === "AUDIO" && duracionSegundos > ADJUNTO_LIMITS.MAX_AUDIO_SECONDS) {
          throw new BadRequestError("La grabación de audio no puede superar los 2 minutos.");
        }
        if (tipo === "VIDEO" && duracionSegundos > ADJUNTO_LIMITS.MAX_VIDEO_SECONDS) {
          throw new BadRequestError("El clip de video no puede superar los 60 segundos.");
        }
      }

      // Si ya viene asociado a un ticket existente, verificar cuotas del ticket
      if (ticketId !== undefined) {
        const [ticket] = await database
          .select({ id: Ticket.id })
          .from(Ticket)
          .where(eq(Ticket.id, ticketId))
          .limit(1);
        if (!ticket) {
          throw new NotFoundError(`Ticket con ID ${ticketId} no encontrado`);
        }

        const existentes = await database
          .select()
          .from(TicketAdjunto)
          .where(eq(TicketAdjunto.ticketId, ticketId));
        if (tipo === "IMAGEN") {
          const totalImagenes = existentes.filter((a) => a.tipo === "IMAGEN").length;
          if (totalImagenes >= ADJUNTO_LIMITS.MAX_IMAGES_PER_TICKET) {
            throw new BadRequestError(
              `Se alcanzó el límite máximo de ${ADJUNTO_LIMITS.MAX_IMAGES_PER_TICKET} imágenes por ticket.`
            );
          }
        }
      }

      const saved = await storage.save({
        namespace: "tickets",
        prefix: `ticket_${tipo.toLowerCase()}`,
        extension: defaultExt,
        file,
      });

      try {
        const [created] = await database
          .insert(TicketAdjunto)
          .values({
            ticketId: ticketId ?? null,
            tipo: tipo as TipoAdjunto,
            url: saved.relativeUrl,
            nombreOriginal: file.name || saved.filename,
            mimeType: cleanMime,
            tamanoBytes: file.size,
            duracionSegundos:
              duracionSegundos !== undefined && !Number.isNaN(duracionSegundos)
                ? Math.round(duracionSegundos * 10) / 10
                : null,
          })
          .returning();

        return created;
      } catch (err) {
        await storage.removeByUrl(saved.relativeUrl);
        throw err;
      }
    },

    async vincularATicket(ticketId: number, adjuntoIds: number[]) {
      if (!adjuntoIds || adjuntoIds.length === 0) return [];

      const vinculados = [];
      for (const id of adjuntoIds) {
        const [existing] = await database
          .select({ id: TicketAdjunto.id })
          .from(TicketAdjunto)
          .where(eq(TicketAdjunto.id, id))
          .limit(1);
        if (existing) {
          const [updated] = await database
            .update(TicketAdjunto)
            .set({ ticketId })
            .where(eq(TicketAdjunto.id, id))
            .returning();
          vinculados.push(updated);
        }
      }
      return vinculados;
    },

    async remove(id: number) {
      const [existing] = await database
        .select()
        .from(TicketAdjunto)
        .where(eq(TicketAdjunto.id, id))
        .limit(1);
      if (!existing) {
        throw new NotFoundError(`Adjunto con ID ${id} no encontrado`);
      }

      await database.delete(TicketAdjunto).where(eq(TicketAdjunto.id, id));
      await storage.removeByUrl(existing.url);

      return { deleted: true, id };
    },
  };
}

export const adjuntosService = createAdjuntosService();
