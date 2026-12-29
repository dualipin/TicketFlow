import { timingSafeEqual } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { Hono, type Context, type Env } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { db as defaultDb, type TicketFlowDb } from "@ticketflow/db";
import { AppError } from "./lib/errors.ts";
import { resolveAuthSecret, type AppEnv } from "./lib/session.ts";
import { createLocalUploadsStorage, type UploadsStorage } from "./lib/uploads-storage.ts";
import { createAdjuntosRoutes } from "./modules/adjuntos/index.ts";
import { createAuthRoutes, createRequireAuth } from "./modules/auth/index.ts";
import { createClientesRoutes } from "./modules/clientes/index.ts";
import { createCorteCajaRoutes } from "./modules/corte-caja/index.ts";
import {
  createImpresionRoutes,
  type ImpresionServiceOptions,
} from "./modules/impresion/index.ts";
import { createInventarioRoutes } from "./modules/inventario/index.ts";
import { createPosRoutes } from "./modules/pos/index.ts";
import { createTallerRoutes } from "./modules/taller/index.ts";
import { createWhatsappRoutes } from "./modules/whatsapp/index.ts";
import { registerStaticWebRoutes, type StaticAssetMap } from "./static-web.ts";

export interface ServerAppOptions {
  db?: TicketFlowDb;
  uploadsStorage?: UploadsStorage;
  now?: () => number;
  uploadsDir?: string;
  secret?: string;
  webDistDir?: string;
  staticAssets?: StaticAssetMap;
  controlToken?: string;
  version?: string;
  isLoopbackRequest?: (c: Context<AppEnv>) => boolean;
  onShutdown?: () => void | Promise<void>;
  impresion?: Omit<ImpresionServiceOptions, "db">;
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

export function createServerApp(options: ServerAppOptions = {}): Hono<AppEnv> {
  const app = createApp();
  const database = options.db ?? defaultDb;
  const uploadsStorage =
    options.uploadsStorage ?? createLocalUploadsStorage(options.uploadsDir);
  const secret = resolveAuthSecret(options.secret);
  const requireAuthMiddleware = createRequireAuth({
    db: database,
    secret,
    now: options.now,
  });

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
    return uploadsStorage.serve(rawRelative, c.req.header("range"));
  });

  // Rutas de API organizadas por módulos verticales
  app.route("/api/auth", createAuthRoutes({ db: database, secret, now: options.now }));
  app.route("/api/clientes", createClientesRoutes({ db: database }));
  app.route("/api/inventario", createInventarioRoutes({ db: database, uploadsStorage }));
  app.route("/api/taller", createTallerRoutes({ db: database }));
  app.route("/api/pos", createPosRoutes({ db: database }));
  app.route("/api/corte-caja", createCorteCajaRoutes({ db: database }));
  app.route(
    "/api/impresion",
    createImpresionRoutes({ ...options.impresion, db: database })
  );
  app.route("/api/upload", createAdjuntosRoutes({ db: database, uploadsStorage }));
  app.route("/api/whatsapp", createWhatsappRoutes({ db: database }));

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
