import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import { readMigrationFiles, type MigrationsJournal } from "drizzle-orm/migrator";
import { db, dbPath, sqlite, type TicketFlowDb } from "./index.ts";
import { resolveBackupsDir } from "./paths.ts";

export interface StartupMigrateOptions {
  appVersion?: string;
  migrationsFolder?: string;
  migrationsJournal?: MigrationsJournal;
  database?: TicketFlowDb;
  sqliteClient?: typeof sqlite;
  databasePath?: string;
  backupsDir?: string;
}

export type StartupMigrateResult =
  | { status: "migrated"; backupPath?: string }
  | { status: "up-to-date" }
  | { status: "skipped-legacy-dev-db" };

function defaultMigrationsFolder(): string {
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "drizzle");
}

function formatBackupTimestamp(date: Date): string {
  return date.toISOString().replace(/[:.]/g, "-");
}

function sanitizeVersion(rawVersion?: string): string {
  const cleaned = (rawVersion?.trim() || "0.0.0").replace(/[^0-9A-Za-z._-]/g, "_");
  return cleaned.length > 0 ? cleaned : "0.0.0";
}

export function runStartupMigrations(
  options: StartupMigrateOptions = {}
): StartupMigrateResult {
  const sqliteClient = options.sqliteClient ?? sqlite;
  const database = options.database ?? db;
  const databasePath = options.databasePath ?? dbPath;
  const backupsDir = options.backupsDir ?? resolveBackupsDir();

  const tables = sqliteClient
    .query("SELECT name FROM sqlite_master WHERE type='table'")
    .all() as Array<{ name: string }>;
  const tableNames = new Set(tables.map((t) => t.name));

  const hasDrizzleMigrations = tableNames.has("__drizzle_migrations");
  const hasUsuario = tableNames.has("Usuario");

  // Entorno dev legacy creado con `drizzle-kit push` sin historial de migraciones
  if (hasUsuario && !hasDrizzleMigrations) {
    console.warn(
      "[db] Base de datos existente sin __drizzle_migrations (creada con db:push); se omiten migraciones automáticas."
    );
    return { status: "skipped-legacy-dev-db" };
  }

  const migrationsFolder = options.migrationsFolder ?? defaultMigrationsFolder();
  const migrations = options.migrationsJournal
    ? options.migrationsJournal.map((m) => ({ name: m.name }))
    : readMigrationFiles({ migrationsFolder }).map((m) => ({ name: m.name }));

  let appliedCount = 0;
  if (hasDrizzleMigrations) {
    const row = sqliteClient
      .query('SELECT count(*) as count FROM "__drizzle_migrations"')
      .get() as { count: number } | null;
    appliedCount = row?.count ?? 0;

    if (migrations.length > 0 && appliedCount >= migrations.length) {
      return { status: "up-to-date" };
    }
  }

  let backupPath: string | undefined;
  const isFileDb =
    databasePath !== ":memory:" &&
    !databasePath.startsWith(":memory:") &&
    existsSync(databasePath);

  // Respaldo automático antes de aplicar migraciones sobre una BD existente con historial
  if (hasDrizzleMigrations && isFileDb) {
    sqliteClient.run("PRAGMA wal_checkpoint(TRUNCATE);");
    mkdirSync(backupsDir, { recursive: true });
    const safeVersion = sanitizeVersion(options.appVersion);
    const stamp = formatBackupTimestamp(new Date());
    backupPath = path.join(backupsDir, `pre-v${safeVersion}-${stamp}.db`);
    copyFileSync(databasePath, backupPath);
  }

  if (options.migrationsJournal) {
    migrate(database, { migrationsJournal: options.migrationsJournal });
  } else {
    migrate(database, { migrationsFolder });
  }

  return { status: "migrated", backupPath };
}
