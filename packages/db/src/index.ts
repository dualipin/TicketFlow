import { mkdirSync } from "node:fs";
import path from "node:path";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import {
  findWorkspaceRoot,
  resolveBackupsDir,
  resolveBaseDataDir,
  resolveConfigPath,
  resolveDataDir,
  resolveDatabasePath,
  resolveUploadsDir,
} from "./paths.ts";
import { relations } from "./relations.ts";
import * as schema from "./schema.ts";

export const dbPath = resolveDatabasePath(process.env.DATABASE_URL);

if (dbPath !== ":memory:" && !dbPath.startsWith(":memory:")) {
  mkdirSync(path.dirname(dbPath), { recursive: true });
}

export const sqlite = new Database(dbPath);
sqlite.run("PRAGMA journal_mode = WAL;");
sqlite.run("PRAGMA busy_timeout = 5000;");

export const db = drizzle({
  client: sqlite,
  relations,
});

export function checkpointAndCloseDatabase(client: Database = sqlite): void {
  try {
    client.run("PRAGMA wal_checkpoint(TRUNCATE);");
  } catch {
    // Ignore if already closed or read-only
  }
  try {
    client.close();
  } catch {
    // Ignore if already closed
  }
}

export {
  findWorkspaceRoot,
  relations,
  resolveBackupsDir,
  resolveBaseDataDir,
  resolveConfigPath,
  resolveDataDir,
  resolveDatabasePath,
  resolveUploadsDir,
  schema,
};
export * from "./schema.ts";
