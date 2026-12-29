import { and, eq, ne } from "drizzle-orm";
import { Usuario, db as defaultDb, type TicketFlowDb } from "@ticketflow/db";
import type {
  AuthUser,
  CreateUsuarioParsed,
  LoginPinParsed,
  OperadorPublico,
  RolUsuario,
  UpdateUsuarioParsed,
} from "@ticketflow/shared";
import {
  ConflictError,
  NotFoundError,
  TooManyRequestsError,
  UnauthorizedError,
} from "../../lib/errors.ts";

interface RateLimitEntry {
  attempts: number;
  lockedUntil?: number;
  escalated: boolean;
}

const MAX_ATTEMPTS = 5;
const FIRST_LOCKOUT_MS = 5 * 60 * 1000;
const ESCALATED_LOCKOUT_MS = 15 * 60 * 1000;

async function verifyPin(provided: string, stored: string): Promise<boolean> {
  const trimmed = provided.trim();
  if (
    stored.startsWith("$argon2") ||
    stored.startsWith("$2b$") ||
    stored.startsWith("$2a$")
  ) {
    return await Bun.password.verify(trimmed, stored);
  }
  return trimmed === stored;
}

function toSafeUsuario(u: typeof Usuario.$inferSelect) {
  return {
    id: u.id,
    nombre: u.nombre,
    rol: u.rol as RolUsuario,
    activo: Boolean(u.activo),
    createdAt: u.createdAt,
  };
}

export interface AuthServiceOptions {
  db?: TicketFlowDb;
  now?: () => number;
}

export function createAuthService(options: AuthServiceOptions = {}) {
  const database = options.db ?? defaultDb;
  const now = options.now ?? Date.now;
  const rateLimitMap = new Map<number, RateLimitEntry>();

  function checkRateLimit(usuarioId: number): { isLocked: boolean; remainingSeconds: number } {
    const entry = rateLimitMap.get(usuarioId);
    if (!entry?.lockedUntil) {
      return { isLocked: false, remainingSeconds: 0 };
    }

    const currentTime = now();
    if (entry.lockedUntil > currentTime) {
      const remainingSeconds = Math.ceil((entry.lockedUntil - currentTime) / 1000);
      return { isLocked: true, remainingSeconds };
    }

    return { isLocked: false, remainingSeconds: 0 };
  }

  function recordFailedAttempt(usuarioId: number): {
    isLocked: boolean;
    lockoutMinutes: number;
    attemptsLeft: number;
  } {
    const currentTime = now();
    const entry: RateLimitEntry = rateLimitMap.get(usuarioId) ?? {
      attempts: 0,
      escalated: false,
    };

    if (entry.escalated) {
      entry.lockedUntil = currentTime + ESCALATED_LOCKOUT_MS;
      rateLimitMap.set(usuarioId, entry);
      return { isLocked: true, lockoutMinutes: 15, attemptsLeft: 0 };
    }

    entry.attempts += 1;
    if (entry.attempts >= MAX_ATTEMPTS) {
      entry.escalated = true;
      entry.lockedUntil = currentTime + FIRST_LOCKOUT_MS;
      rateLimitMap.set(usuarioId, entry);
      return { isLocked: true, lockoutMinutes: 5, attemptsLeft: 0 };
    }

    rateLimitMap.set(usuarioId, entry);
    return {
      isLocked: false,
      lockoutMinutes: 0,
      attemptsLeft: MAX_ATTEMPTS - entry.attempts,
    };
  }

  return {
    async listOperadores(): Promise<OperadorPublico[]> {
      const rows = await database
        .select({
          id: Usuario.id,
          nombre: Usuario.nombre,
          rol: Usuario.rol,
        })
        .from(Usuario)
        .where(eq(Usuario.activo, 1));

      return rows.map((row) => ({
        id: row.id,
        nombre: row.nombre,
        rol: row.rol as RolUsuario,
      }));
    },

    async findActiveAuthUserById(id: number): Promise<AuthUser | null> {
      const [user] = await database
        .select({
          id: Usuario.id,
          nombre: Usuario.nombre,
          rol: Usuario.rol,
        })
        .from(Usuario)
        .where(and(eq(Usuario.id, id), eq(Usuario.activo, 1)))
        .limit(1);

      if (!user) return null;
      return {
        id: user.id,
        nombre: user.nombre,
        rol: user.rol as RolUsuario,
      };
    },

    async loginPin(input: LoginPinParsed) {
      const { usuarioId, pin } = input;
      const rateStatus = checkRateLimit(usuarioId);
      if (rateStatus.isLocked) {
        throw new TooManyRequestsError(
          `Usuario bloqueado temporalmente por demasiados intentos. Intente en ${rateStatus.remainingSeconds} segundos.`
        );
      }

      const [user] = await database
        .select()
        .from(Usuario)
        .where(and(eq(Usuario.id, usuarioId), eq(Usuario.activo, 1)))
        .limit(1);

      if (!user) {
        throw new UnauthorizedError("Usuario no encontrado o inactivo");
      }

      const isValid = await verifyPin(pin, user.pin);
      if (!isValid) {
        const { isLocked, lockoutMinutes, attemptsLeft } = recordFailedAttempt(usuarioId);
        if (isLocked) {
          throw new TooManyRequestsError(
            `PIN incorrecto. Usuario bloqueado durante ${lockoutMinutes} minutos por exceso de intentos.`
          );
        }
        throw new UnauthorizedError(`PIN incorrecto. ${attemptsLeft} intentos restantes.`);
      }

      rateLimitMap.delete(usuarioId);

      if (!user.pin.startsWith("$argon2")) {
        const hashed = await Bun.password.hash(pin);
        await database.update(Usuario).set({ pin: hashed }).where(eq(Usuario.id, user.id));
      }

      return {
        message: `Bienvenido, ${user.nombre}`,
        user: {
          id: user.id,
          nombre: user.nombre,
          rol: user.rol as RolUsuario,
        },
      };
    },

    async listUsuarios() {
      const usuarios = await database.select().from(Usuario);
      return usuarios.map(toSafeUsuario);
    },

    async createUsuario(input: CreateUsuarioParsed) {
      const pinHash = await Bun.password.hash(input.pin);

      const [nuevo] = await database
        .insert(Usuario)
        .values({
          nombre: input.nombre,
          rol: input.rol,
          pin: pinHash,
          activo: 1,
        })
        .returning();

      return toSafeUsuario(nuevo);
    },

    async updateUsuario(id: number, input: UpdateUsuarioParsed) {
      const [existing] = await database
        .select()
        .from(Usuario)
        .where(eq(Usuario.id, id))
        .limit(1);
      if (!existing) {
        throw new NotFoundError("Usuario no encontrado");
      }

      const willDeactivate = input.activo !== undefined && !Boolean(input.activo);
      const willDemoteFromAdmin = input.rol !== undefined && input.rol !== "ADMIN";

      if (
        existing.rol === "ADMIN" &&
        existing.activo === 1 &&
        (willDeactivate || willDemoteFromAdmin)
      ) {
        const otherActiveAdmins = await database
          .select({ id: Usuario.id })
          .from(Usuario)
          .where(
            and(
              eq(Usuario.rol, "ADMIN"),
              eq(Usuario.activo, 1),
              ne(Usuario.id, id)
            )
          )
          .limit(1);

        if (otherActiveAdmins.length === 0) {
          throw new ConflictError(
            "No se puede desactivar o cambiar el rol del último administrador activo"
          );
        }
      }

      const updateData: Partial<typeof Usuario.$inferInsert> = {};
      if (input.nombre !== undefined) updateData.nombre = input.nombre;
      if (input.rol !== undefined) updateData.rol = input.rol;
      if (input.pin !== undefined && input.pin.length > 0) {
        updateData.pin = await Bun.password.hash(input.pin);
      }
      if (input.activo !== undefined) {
        updateData.activo = input.activo ? 1 : 0;
      }

      if (Object.keys(updateData).length === 0) {
        return toSafeUsuario(existing);
      }

      const [updated] = await database
        .update(Usuario)
        .set(updateData)
        .where(eq(Usuario.id, id))
        .returning();

      return toSafeUsuario(updated);
    },
  };
}

export const authService = createAuthService();
