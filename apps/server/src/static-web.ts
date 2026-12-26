import { existsSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import type { Hono } from "hono";
import type { AppEnv } from "./lib/session.ts";

const MIME_MAP: Record<string, string> = {
  html: "text/html; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  ico: "image/x-icon",
  woff: "font/woff",
  woff2: "font/woff2",
  json: "application/json; charset=utf-8",
  txt: "text/plain; charset=utf-8",
  webmanifest: "application/manifest+json; charset=utf-8",
};

function guessStaticMimeType(filePath: string): string {
  const ext = filePath.split(".").pop()?.toLowerCase() ?? "";
  return MIME_MAP[ext] ?? "application/octet-stream";
}

function getCacheControl(relPath: string): string {
  if (relPath === "index.html" || relPath.endsWith(".html")) {
    return "no-cache";
  }
  if (relPath.startsWith("assets/") || relPath.startsWith("assets\\")) {
    return "public, max-age=31536000, immutable";
  }
  return "public, max-age=3600";
}

async function serveFile(filePath: string, relPath: string): Promise<Response> {
  const contentType = guessStaticMimeType(filePath);
  const cacheControl = getCacheControl(relPath);

  if (typeof Bun !== "undefined") {
    return new Response(Bun.file(filePath), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": cacheControl,
      },
    });
  }

  const buffer = await readFile(filePath);
  return new Response(buffer, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": cacheControl,
    },
  });
}

export type StaticAssetMap = ReadonlyMap<string, string>;

async function serveMappedFile(
  mappedPath: string,
  relPath: string
): Promise<Response> {
  const contentType = guessStaticMimeType(relPath);
  const cacheControl = getCacheControl(relPath);

  if (typeof Bun !== "undefined") {
    return new Response(Bun.file(mappedPath), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": cacheControl,
      },
    });
  }

  const buffer = await readFile(mappedPath);
  return new Response(buffer, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": cacheControl,
    },
  });
}

export interface StaticWebOptions {
  webDistDir?: string;
  staticAssets?: StaticAssetMap;
}

export function registerStaticWebRoutes(
  app: Hono<AppEnv>,
  options: string | StaticWebOptions
): void {
  const resolvedOptions: StaticWebOptions =
    typeof options === "string" ? { webDistDir: options } : options;

  const distRoot = resolvedOptions.webDistDir
    ? path.resolve(resolvedOptions.webDistDir)
    : undefined;
  const staticAssets = resolvedOptions.staticAssets;

  app.get("*", async (c) => {
    const reqPath = c.req.path;

    if (
      reqPath === "/api" ||
      reqPath.startsWith("/api/") ||
      reqPath === "/uploads" ||
      reqPath.startsWith("/uploads/") ||
      reqPath === "/__internal" ||
      reqPath.startsWith("/__internal/")
    ) {
      return c.notFound();
    }

    let decoded: string;
    try {
      decoded = decodeURIComponent(reqPath);
    } catch {
      return c.text("Ruta inválida", 400);
    }

    // Reject raw path-traversal attempts explicitly
    const segments = decoded.split(/[\\/]+/);
    if (segments.includes("..")) {
      return c.text("Acceso denegado", 403);
    }

    const cleanRelative = decoded.replace(/^\/+/, "") || "index.html";

    if (staticAssets) {
      const normalizedKey = cleanRelative.replace(/\\/g, "/");
      const exactMapped = staticAssets.get(normalizedKey);
      if (exactMapped) {
        return serveMappedFile(exactMapped, normalizedKey);
      }

      const indexMapped = staticAssets.get("index.html");
      if (indexMapped) {
        return serveMappedFile(indexMapped, "index.html");
      }

      return c.notFound();
    }

    if (!distRoot) {
      return c.notFound();
    }

    const candidatePath = path.resolve(distRoot, cleanRelative);
    if (candidatePath !== distRoot && !candidatePath.startsWith(distRoot + path.sep)) {
      return c.text("Acceso denegado", 403);
    }

    const candidateInfo = await stat(candidatePath).catch(() => null);
    if (candidateInfo?.isFile()) {
      return serveFile(candidatePath, cleanRelative);
    }

    const indexPath = path.join(distRoot, "index.html");
    if (existsSync(indexPath)) {
      return serveFile(indexPath, "index.html");
    }

    return c.notFound();
  });
}
