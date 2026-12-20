import { and, eq } from "drizzle-orm";
import { Usuario, db } from "@ticketflow/db";
import type {
  CreateUsuarioParsed,
  LoginPasswordParsed,
  LoginPinParsed,
  UpdateUsuarioParsed,
} from "@ticketflow/shared";
import {
  BadRequestError,
  NotFoundError,
  TooManyRequestsError,
  UnauthorizedError,
} from "../../lib/errors.ts";

interface RateLimitEntry {
  attempts: number;
  lockedUntil?: number;
}

const rateLimitMap = new Map<string, RateLimitEntry>();
const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 5 * 60 * 1000; // 5 minutos de bloqueo

function checkRateLimit(key: string): { isLocked: boolean; remainingSeconds: number } {
  const entry = rateLimitMap.get(key);
  if (!entry) return { isLocked: false, remainingSeconds: 0 };

  const now = Date.now();
  if (entry.lockedUntil && entry.lockedUntil > now) {
    const remainingSeconds = Math.ceil((entry.lockedUntil - now) / 1000);
    return { isLocked: true, remainingSeconds };
  }

  if (entry.lockedUntil && entry.lockedUntil <= now) {
    rateLimitMap.delete(key);
    return { isLocked: false, remainingSeconds: 0 };
  }

  return { isLocked: false, remainingSeconds: 0 };
}

function recordFailedAttempt(key: string): { isLocked: boolean; attemptsLeft: number } {
  const now = Date.now();
  const entry = rateLimitMap.get(key) || { attempts: 0 };
  entry.attempts += 1;

  if (entry.attempts >= MAX_ATTEMPTS) {
    entry.lockedUntil = now + LOCKOUT_MS;
    rateLimitMap.set(key, entry);
    return { isLocked: true, attemptsLeft: 0 };
  }

  rateLimitMap.set(key, entry);
  return { isLocked: false, attemptsLeft: MAX_ATTEMPTS - entry.attempts };
}

function clearRateLimit(key: string) {
  rateLimitMap.delete(key);
}

async function verifySecret(
  provided: string,
  stored: string | null | undefined
): Promise<boolean> {
  if (!stored) return false;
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
    rol: u.rol,
    activo: Boolean(u.activo),
    hasPin: Boolean(u.pin),
    hasPassword: Boolean(u.password),
    createdAt: u.createdAt,
  };
}

export const authService = {
  async loginPin(input: LoginPinParsed) {
    const { usuarioId, pin } = input;
    const rateKey = `pin:${usuarioId}`;
    const rateStatus = checkRateLimit(rateKey);
    if (rateStatus.isLocked) {
      throw new TooManyRequestsError(
        `Usuario bloqueado temporalmente por demasiados intentos. Intente en ${rateStatus.remainingSeconds} segundos.`
      );
    }

    const [user] = await db
      .select()
      .from(Usuario)
      .where(and(eq(Usuario.id, usuarioId), eq(Usuario.activo, 1)))
      .limit(1);
    if (!user) {
      throw new UnauthorizedError("Usuario no encontrado o inactivo");
    }

    if (!user.pin) {
      throw new BadRequestError(
        "Este usuario no tiene un PIN de mostrador configurado. Ingrese con contraseña."
      );
    }

    const isValid = await verifySecret(pin, user.pin);
    if (!isValid) {
      const { isLocked, attemptsLeft } = recordFailedAttempt(rateKey);
      if (isLocked) {
        throw new TooManyRequestsError(
          "PIN incorrecto. Usuario bloqueado durante 5 minutos por exceso de intentos."
        );
      }
      throw new UnauthorizedError(`PIN incorrecto. ${attemptsLeft} intentos restantes.`);
    }

    clearRateLimit(rateKey);

    if (!user.pin.startsWith("$argon2")) {
      const hashed = await Bun.password.hash(pin);
      await db.update(Usuario).set({ pin: hashed }).where(eq(Usuario.id, user.id));
    }

    return {
      message: `Bienvenido, ${user.nombre}`,
      user: {
        id: user.id,
        nombre: user.nombre,
        rol: user.rol,
      },
    };
  },

  async loginPassword(input: LoginPasswordParsed) {
    const { usuarioId, nombre, password } = input;
    let user = null;

    if (usuarioId) {
      const [found] = await db
        .select()
        .from(Usuario)
        .where(and(eq(Usuario.id, usuarioId), eq(Usuario.activo, 1)))
        .limit(1);
      user = found ?? null;
    } else if (nombre) {
      const [found] = await db
        .select()
        .from(Usuario)
        .where(and(eq(Usuario.nombre, nombre), eq(Usuario.activo, 1)))
        .limit(1);
      user = found ?? null;
    }

    if (!user) {
      throw new UnauthorizedError("Usuario no encontrado o inactivo");
    }

    const rateKey = `pass:${user.id}`;
    const rateStatus = checkRateLimit(rateKey);
    if (rateStatus.isLocked) {
      throw new TooManyRequestsError(
        `Cuenta bloqueada temporalmente. Intente en ${rateStatus.remainingSeconds} segundos.`
      );
    }

    if (!user.password) {
      throw new BadRequestError(
        "Este usuario no cuenta con contraseña tradicional configurada."
      );
    }

    const isValid = await verifySecret(password, user.password);
    if (!isValid) {
      const { isLocked, attemptsLeft } = recordFailedAttempt(rateKey);
      if (isLocked) {
        throw new TooManyRequestsError(
          "Contraseña incorrecta. Cuenta bloqueada durante 5 minutos."
        );
      }
      throw new UnauthorizedError(
        `Contraseña incorrecta. ${attemptsLeft} intentos restantes.`
      );
    }

    clearRateLimit(rateKey);

    if (!user.password.startsWith("$argon2")) {
      const hashed = await Bun.password.hash(password);
      await db.update(Usuario).set({ password: hashed }).where(eq(Usuario.id, user.id));
    }

    return {
      message: `Bienvenido, ${user.nombre}`,
      user: {
        id: user.id,
        nombre: user.nombre,
        rol: user.rol,
      },
    };
  },

  async listUsuarios() {
    const usuarios = await db.select().from(Usuario);
    return usuarios.map(toSafeUsuario);
  },

  async createUsuario(input: CreateUsuarioParsed) {
    const pinHash = input.pin ? await Bun.password.hash(input.pin) : null;
    const passwordHash = input.password ? await Bun.password.hash(input.password) : null;

    const [nuevo] = await db
      .insert(Usuario)
      .values({
        nombre: input.nombre,
        rol: input.rol,
        pin: pinHash,
        password: passwordHash,
        activo: 1,
      })
      .returning();

    return {
      id: nuevo.id,
      nombre: nuevo.nombre,
      rol: nuevo.rol,
      activo: Boolean(nuevo.activo),
      hasPin: Boolean(nuevo.pin),
      hasPassword: Boolean(nuevo.password),
    };
  },

  async updateUsuario(id: number, input: UpdateUsuarioParsed) {
    const [existing] = await db
      .select()
      .from(Usuario)
      .where(eq(Usuario.id, id))
      .limit(1);
    if (!existing) {
      throw new NotFoundError("Usuario no encontrado");
    }

    const updateData: Partial<typeof Usuario.$inferInsert> = {};
    if (input.nombre !== undefined) updateData.nombre = input.nombre;
    if (input.rol !== undefined) updateData.rol = input.rol;
    if (input.pin !== undefined && input.pin.length > 0) {
      updateData.pin = await Bun.password.hash(input.pin);
    }
    if (input.password !== undefined) {
      updateData.password = await Bun.password.hash(input.password);
    }
    if (input.activo !== undefined) {
      updateData.activo = input.activo ? 1 : 0;
    }

    if (Object.keys(updateData).length === 0) {
      return {
        id: existing.id,
        nombre: existing.nombre,
        rol: existing.rol,
        activo: Boolean(existing.activo),
        hasPin: Boolean(existing.pin),
        hasPassword: Boolean(existing.password),
      };
    }

    const [updated] = await db
      .update(Usuario)
      .set(updateData)
      .where(eq(Usuario.id, id))
      .returning();

    return {
      id: updated.id,
      nombre: updated.nombre,
      rol: updated.rol,
      activo: Boolean(updated.activo),
      hasPin: Boolean(updated.pin),
      hasPassword: Boolean(updated.password),
    };
  },
};
