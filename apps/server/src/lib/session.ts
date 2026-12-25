import { createHmac, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Context } from "hono";
import { resolveDataDir } from "@ticketflow/db";
import type { AuthUser } from "@ticketflow/shared";

export interface AppVariables {
  user: AuthUser;
}

export interface AppEnv {
  Variables: AppVariables;
}

export const SESSION_COOKIE_NAME = "ticketflow_session";
export const SESSION_TTL_SECONDS = 8 * 60 * 60; // 8 horas

export interface SessionPayload {
  sub: number;
  exp: number;
}

function generateRandomHexSecret(bytes = 32): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Resolves the HMAC signing key from explicit option, AUTH_SECRET env var,
 * or a persistent `<dataDir>/.auth-secret` file created once.
 */
export function resolveAuthSecret(explicitSecret?: string): string {
  const trimmedExplicit = explicitSecret?.trim();
  if (trimmedExplicit) {
    return trimmedExplicit;
  }

  const envSecret = process.env.AUTH_SECRET?.trim();
  if (envSecret) {
    return envSecret;
  }

  const dataDir = resolveDataDir(process.env.DATABASE_URL);
  const secretPath = path.join(dataDir, ".auth-secret");

  if (existsSync(secretPath)) {
    const stored = readFileSync(secretPath, "utf8").trim();
    if (stored.length > 0) {
      return stored;
    }
  }

  mkdirSync(dataDir, { recursive: true });
  const generated = generateRandomHexSecret(32);
  writeFileSync(secretPath, generated, { encoding: "utf8", mode: 0o600 });
  return generated;
}

function signPayload(payloadB64: string, secret: string): string {
  return createHmac("sha256", secret).update(payloadB64).digest("base64url");
}

export function signSessionToken(
  userId: number,
  secret: string,
  now: () => number = Date.now
): string {
  const nowSeconds = Math.floor(now() / 1000);
  const payload: SessionPayload = {
    sub: userId,
    exp: nowSeconds + SESSION_TTL_SECONDS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = signPayload(payloadB64, secret);
  return `${payloadB64}.${signature}`;
}

export function verifySessionToken(
  token: string,
  secret: string,
  now: () => number = Date.now
): SessionPayload | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [payloadB64, providedSig] = parts;
  if (!payloadB64 || !providedSig) return null;

  const expectedSig = signPayload(payloadB64, secret);
  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");

  if (providedBuf.length !== expectedBuf.length) {
    return null;
  }
  if (!timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as unknown;
    if (!parsed || typeof parsed !== "object") return null;

    const { sub, exp } = parsed as { sub?: unknown; exp?: unknown };
    if (typeof sub !== "number" || !Number.isInteger(sub) || sub <= 0) {
      return null;
    }
    if (typeof exp !== "number" || !Number.isFinite(exp)) {
      return null;
    }

    const nowSeconds = Math.floor(now() / 1000);
    if (exp <= nowSeconds) {
      return null;
    }

    return { sub, exp };
  } catch {
    return null;
  }
}

export function isSecureRequest(c: Context): boolean {
  const forwardedProto = c.req.header("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  if (forwardedProto === "https") {
    return true;
  }
  try {
    return new URL(c.req.url).protocol === "https:";
  } catch {
    return false;
  }
}
