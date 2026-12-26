import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

function searchUpForWorkspaceRoot(startDir: string): string | null {
  let current = path.resolve(startDir);

  while (true) {
    const pkgPath = path.join(current, "package.json");
    if (existsSync(pkgPath)) {
      try {
        const parsed = JSON.parse(readFileSync(pkgPath, "utf8")) as {
          workspaces?: unknown;
        };
        if (Array.isArray(parsed.workspaces)) {
          return current;
        }
      } catch {
        // Ignore malformed package.json while walking up
      }
    }

    const parent = path.dirname(current);
    if (parent === current) {
      return null;
    }
    current = parent;
  }
}

export function findWorkspaceRoot(startDir?: string): string {
  const moduleDir = path.dirname(fileURLToPath(import.meta.url));
  return (
    searchUpForWorkspaceRoot(startDir ?? moduleDir) ??
    searchUpForWorkspaceRoot(process.cwd()) ??
    process.cwd()
  );
}

export function resolveBaseDataDir(rawDataDir?: string): string {
  const trimmed = rawDataDir?.trim() || process.env.TICKETFLOW_DATA_DIR?.trim();
  if (!trimmed) {
    return path.join(findWorkspaceRoot(), "data");
  }

  return path.isAbsolute(trimmed)
    ? trimmed
    : path.resolve(findWorkspaceRoot(), trimmed);
}

export function resolveDatabasePath(rawUrl?: string): string {
  const trimmed = rawUrl?.trim();
  if (!trimmed) {
    return path.join(resolveBaseDataDir(), "ticketflow.db");
  }

  const cleanUrl = trimmed.startsWith("file:") ? trimmed.slice(5) : trimmed;
  if (cleanUrl === ":memory:" || cleanUrl.startsWith(":memory:")) {
    return cleanUrl;
  }

  return path.isAbsolute(cleanUrl)
    ? cleanUrl
    : path.resolve(findWorkspaceRoot(), cleanUrl);
}

export function resolveDataDir(rawUrl?: string): string {
  const dbPath = resolveDatabasePath(rawUrl);
  if (dbPath === ":memory:" || dbPath.startsWith(":memory:")) {
    return resolveBaseDataDir();
  }
  return path.dirname(dbPath);
}

export function resolveUploadsDir(rawDir?: string): string {
  const trimmed = rawDir?.trim();
  if (!trimmed) {
    return path.join(resolveBaseDataDir(), "uploads");
  }

  return path.isAbsolute(trimmed)
    ? trimmed
    : path.resolve(findWorkspaceRoot(), trimmed);
}

export function resolveBackupsDir(rawDataDir?: string): string {
  return path.join(resolveBaseDataDir(rawDataDir), "backups");
}

export function resolveConfigPath(rawDataDir?: string): string {
  return path.join(resolveBaseDataDir(rawDataDir), "config.json");
}
