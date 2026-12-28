import { timingSafeEqual } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { Hono, type Context, type Env } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { resolveUploadsDir } from "@ticketflow/db";
import { AppError } from "./lib/errors.ts";
import { resolveAuthSecret, type AppEnv } from "./lib/session.ts";
import { adjuntosRoutes } from "./modules/adjuntos/index.ts";
import { createAuthRoutes, createRequireAuth } from "./modules/auth/index.ts";
import { clientesRoutes } from "./modules/clientes/index.ts";
import { corteCajaRoutes } from "./modules/corte-caja/index.ts";
import {
  createImpresionRoutes,
  impresionRoutes,
  type ImpresionServiceOptions,
} from "./modules/impresion/index.ts";
import { inventarioRoutes } from "./modules/inventario/index.ts";
import { posRoutes } from "./modules/pos/index.ts";
import { tallerRoutes } from "./modules/taller/index.ts";
import { whatsappRoutes } from "./modules/whatsapp/index.ts";
import { registerStaticWebRoutes, type StaticAssetMap } from "./static-web.ts";

export interface ServerAppOptions {
  now?: () => number;
  uploadsDir?: string;
  secret?: string;
  webDistDir?: string;
  staticAssets?: StaticAssetMap;
  controlToken?: string;
  version?: string;
  isLoopbackRequest?: (c: Context<AppEnv>) => boolean;
  onShutdown?: () => void | Promise<void>;
  impresion?: ImpresionServiceOptions;
}

function verifyBearerToken(authHeader: string | undefined, expectedToken: string): boolean {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return false;
  }
  const provided = authHeader.slice("Bearer ".length).trim();
  const providedBuf = Buffer.from(provided, "utf8");
  const expectedBuf = Buffer.from(expectedToken, "utf8");
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(providedBuf, expectedBuf);
}

export function registerErrorHandler<E extends Env>(app: Hono<E>): Hono<E> {
  app.onError((err, c) => {
    if (err instanceof AppError) {
      return c.json(
        {
          error: err.message,
          details: err.details,
        },
        err.statusCode as ContentfulStatusCode
      );
    }

    console.error("Unhandled error:", err);
    return c.json({ error: "Error interno del servidor" }, 500);
  });

  return app;
}

export function createApp(): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  return registerErrorHandler(app);
}

function guessMimeType(pathStr: string): string {
  const ext = pathStr.split(".").pop()?.toLowerCase() ?? "";
  const map: Record<string, string> = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
    heic: "image/heic",
    webm: "video/webm",
    mp4: "video/mp4",
    mov: "video/quicktime",
    m4a: "audio/mp4",
    mp3: "audio/mpeg",
    ogg: "audio/ogg",
    wav: "audio/wav",
    aac: "audio/aac",
  };
  return map[ext] ?? "application/octet-stream";
}

export function createServerApp(options: ServerAppOptions = {}): Hono<AppEnv> {
  const app = createApp();
  const uploadsRoot = path.resolve(
    options.uploadsDir ?? resolveUploadsDir(process.env.UPLOADS_DIR)
  );
  const secret = resolveAuthSecret(options.secret);
  const requireAuthMiddleware = createRequireAuth({ secret, now: options.now });

  app.use("*", logger());

  app.use(
    "*",
    cors({
      origin: (origin) => origin || "*",
      credentials: true,
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowHeaders: ["Content-Type", "Authorization"],
    })
  );

  // Proteger archivos estáticos y módulos operativos con sesión autenticada
  app.use("/uploads/*", requireAuthMiddleware);
  app.use("/api/clientes/*", requireAuthMiddleware);
  app.use("/api/inventario/*", requireAuthMiddleware);
  app.use("/api/taller/*", requireAuthMiddleware);
  app.use("/api/pos/*", requireAuthMiddleware);
  app.use("/api/corte-caja/*", requireAuthMiddleware);
  app.use("/api/impresion/*", requireAuthMiddleware);
  app.use("/api/upload/*", requireAuthMiddleware);

  // Servir archivos estáticos subidos localmente (fotografías, audios y videos de tickets con soporte Range)
  app.get("/uploads/*", async (c) => {
    const rawRelative = c.req.path.replace(/^\/uploads\/?/, "");
    let decodedRelative: string;
    try {
      decodedRelative = decodeURIComponent(rawRelative);
    } catch {
      return c.text("Ruta inválida", 400);
    }

    const filePath = path.resolve(uploadsRoot, decodedRelative);
    if (filePath !== uploadsRoot && !filePath.startsWith(uploadsRoot + path.sep)) {
      return c.text("Acceso denegado", 403);
    }

    const info = await stat(filePath).catch(() => null);
    if (!info || !info.isFile()) {
      return c.text("Archivo no encontrado", 404);
    }

    const totalSize = info.size;
    const contentType = guessMimeType(filePath);
    const rangeHeader = c.req.header("range");

    if (typeof Bun !== "undefined") {
      const file = Bun.file(filePath);
      if (rangeHeader && totalSize > 0) {
        const match = rangeHeader.match(/bytes=(\d*)-(\d*)/);
        if (match) {
          const start = match[1] ? parseInt(match[1], 10) : 0;
          const end = match[2] ? parseInt(match[2], 10) : totalSize - 1;
          const clampedStart = Math.max(0, Math.min(start, totalSize - 1));
          const clampedEnd = Math.max(clampedStart, Math.min(end, totalSize - 1));
          const chunkLength = clampedEnd - clampedStart + 1;

          return new Response(file.slice(clampedStart, clampedEnd + 1), {
            status: 206,
            headers: {
              "Content-Range": `bytes ${clampedStart}-${clampedEnd}/${totalSize}`,
              "Accept-Ranges": "bytes",
              "Content-Length": String(chunkLength),
              "Content-Type": contentType,
            },
          });
        }
      }

      return new Response(file, {
        status: 200,
        headers: {
          "Accept-Ranges": "bytes",
          "Content-Length": String(totalSize),
          "Content-Type": contentType,
        },
      });
    }

    const buffer = await readFile(filePath);
    return new Response(buffer, {
      status: 200,
      headers: {
        "Accept-Ranges": "bytes",
        "Content-Length": String(totalSize),
        "Content-Type": contentType,
      },
    });
  });

  // Rutas de API organizadas por módulos verticales
  app.route("/api/auth", createAuthRoutes({ secret, now: options.now }));
  app.route("/api/clientes", clientesRoutes);
  app.route("/api/inventario", inventarioRoutes);
  app.route("/api/taller", tallerRoutes);
  app.route("/api/pos", posRoutes);
  app.route("/api/corte-caja", corteCajaRoutes);
  app.route(
    "/api/impresion",
    options.impresion ? createImpresionRoutes(options.impresion) : impresionRoutes
  );
  app.route("/api/upload", adjuntosRoutes);
  app.route("/api/whatsapp", whatsappRoutes);

  const version = options.version ?? process.env.TICKETFLOW_VERSION?.trim() ?? "0.1.0";
  const controlToken = options.controlToken?.trim();

  if (controlToken) {
    app.post("/__internal/shutdown", (c) => {
      if (
        c.req.header("cf-connecting-ip") ||
        c.req.header("cf-ray") ||
        c.req.header("x-forwarded-for")
      ) {
        return c.json({ error: "Acceso denegado" }, 403);
      }

      if (options.isLoopbackRequest && !options.isLoopbackRequest(c)) {
        return c.json({ error: "Solo loopback permitido" }, 403);
      }

      if (!verifyBearerToken(c.req.header("authorization"), controlToken)) {
        return c.json({ error: "No autorizado" }, 401);
      }

      if (options.onShutdown) {
        setTimeout(() => {
          void options.onShutdown?.();
        }, 25);
      }

      return c.json({ ok: true });
    });
  }

  app.get("/health", (c) => {
    return c.json({ status: "ok", version, timestamp: new Date().toISOString() });
  });

  const hasWebDistDir = Boolean(
    options.webDistDir && existsSync(path.join(options.webDistDir, "index.html"))
  );
  const hasStaticAssets = Boolean(options.staticAssets?.has("index.html"));

  if (hasStaticAssets || hasWebDistDir) {
    registerStaticWebRoutes(app, {
      webDistDir: options.webDistDir,
      staticAssets: options.staticAssets,
    });
  } else {
    app.get("/", (c) => {
      return c.json({
        nombre: "TicketFlow Backend API",
        estado: "Online",
        version,
        modulos: [
          "/api/auth",
          "/api/clientes",
          "/api/inventario",
          "/api/taller",
          "/api/pos",
          "/api/corte-caja",
          "/api/impresion",
          "/api/upload",
          "/api/whatsapp",
        ],
      });
    });
  }

  return app;
}
