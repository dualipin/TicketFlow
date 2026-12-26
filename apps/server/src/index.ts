import { serve } from "@hono/node-server";
import type { MigrationsJournal } from "drizzle-orm/migrator";
import { checkpointAndCloseDatabase } from "@ticketflow/db";
import { runStartupMigrations } from "@ticketflow/db/migrate";
import { ensureInitialAdmin, seed } from "@ticketflow/db/seed";
import { createServerApp } from "./app.ts";
import type { StaticAssetMap } from "./static-web.ts";

export interface StartServerOptions {
  migrationsJournal?: MigrationsJournal;
  staticAssets?: StaticAssetMap;
  webDistDir?: string;
}

const LOOPBACK_IPS = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

export async function startServer(options: StartServerOptions = {}) {
  const isStandalone =
    process.env.TICKETFLOW_STANDALONE === "1" || process.env.NODE_ENV === "production";
  const appVersion = process.env.TICKETFLOW_VERSION?.trim() || "0.1.0";

  if (isStandalone) {
    const migrationResult = runStartupMigrations({
      appVersion,
      migrationsJournal: options.migrationsJournal,
    });
    console.log(`[db] Startup migrations: ${migrationResult.status}`);
    await ensureInitialAdmin();
  } else {
    await seed().catch((err) => {
      console.error("Error al ejecutar seed inicial:", err);
    });
  }

  const rawPort = (process.env.PORT ?? "").trim();
  const parsedPort = rawPort.length > 0 ? Number(rawPort) : Number.NaN;
  const port =
    Number.isInteger(parsedPort) && parsedPort >= 0 && parsedPort <= 65535
      ? parsedPort
      : 3000;
  const hostname = process.env.HOST?.trim() || "0.0.0.0";
  const webDistDir = options.webDistDir ?? process.env.WEB_DIST_DIR?.trim();

  let stopHttpServer: (() => void) | undefined;
  let requestIpLookup: ((req: Request) => string | undefined) | undefined;

  const shutdown = () => {
    try {
      stopHttpServer?.();
    } catch {
      // Ignore stop errors
    }
    checkpointAndCloseDatabase();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  const app = createServerApp({
    webDistDir,
    staticAssets: options.staticAssets,
    controlToken: process.env.TICKETFLOW_CONTROL_TOKEN,
    version: appVersion,
    isLoopbackRequest: (c) => {
      if (!requestIpLookup) return true;
      const ip = requestIpLookup(c.req.raw);
      return ip ? LOOPBACK_IPS.has(ip) : true;
    },
    onShutdown: shutdown,
  });

  if (typeof Bun !== "undefined") {
    const bunServer = Bun.serve({
      hostname,
      port,
      fetch: app.fetch,
    });
    stopHttpServer = () => bunServer.stop(true);
    requestIpLookup = (req) => bunServer.requestIP(req)?.address;
    console.log(`🚀 TicketFlow Server corriendo en http://${hostname}:${bunServer.port}`);
    return bunServer;
  }

  const nodeServer = serve({
    fetch: app.fetch,
    hostname,
    port,
  });
  stopHttpServer = () => nodeServer.close();
  console.log(`🚀 TicketFlow Backend corriendo en http://${hostname}:${port}`);
  return nodeServer;
}

if (import.meta.main) {
  await startServer();
}
