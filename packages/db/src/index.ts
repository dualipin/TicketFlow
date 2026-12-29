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

export function createDrizzle(client: Database) {
  return drizzle({
    client,
    relations,
  });
}

export type TicketFlowDb = ReturnType<typeof createDrizzle>;

export interface DatabaseConnection {
  db: TicketFlowDb;
  sqlite: Database;
  path: string;
  close: () => void;
}

export function createDatabase(databaseUrlOrPath?: string): DatabaseConnection {
  const resolvedPath = resolveDatabasePath(databaseUrlOrPath);
  const isMemory =
    resolvedPath === ":memory:" || resolvedPath.startsWith(":memory:");

  if (!isMemory) {
    mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const sqliteClient = new Database(resolvedPath);
  if (!isMemory) {
    sqliteClient.run("PRAGMA journal_mode = WAL;");
  }
  sqliteClient.run("PRAGMA busy_timeout = 5000;");

  const database = createDrizzle(sqliteClient);

  return {
    db: database,
    sqlite: sqliteClient,
    path: resolvedPath,
    close: () => checkpointAndCloseDatabase(sqliteClient),
  };
}

const defaultConnection = createDatabase(process.env.DATABASE_URL);

export const dbPath = defaultConnection.path;
export const sqlite = defaultConnection.sqlite;
export const db = defaultConnection.db;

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
