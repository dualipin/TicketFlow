import { describe, expect, it } from "bun:test";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import {
  Cliente,
  CorteCaja,
  Producto,
  Ticket,
  Usuario,
  checkpointAndCloseDatabase,
  db,
  findWorkspaceRoot,
  relations,
  resolveBackupsDir,
  resolveConfigPath,
  resolveDataDir,
  resolveDatabasePath,
  resolveUploadsDir,
} from "./index.ts";
import { runStartupMigrations } from "./migrate.ts";
import { ensureInitialAdmin } from "./seed.ts";

describe("@ticketflow/db paths and SQLite connection", () => {
  it("findWorkspaceRoot resolves to the monorepo root with workspaces", () => {
    const root = findWorkspaceRoot();
    const pkgPath = path.join(root, "package.json");
    expect(existsSync(pkgPath)).toBe(true);

    const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as {
      workspaces?: unknown;
    };
    expect(Array.isArray(pkg.workspaces)).toBe(true);
  });

  it("resolveDatabasePath defaults to <root>/data/ticketflow.db and supports overrides", () => {
    const prevDataDir = process.env.TICKETFLOW_DATA_DIR;
    delete process.env.TICKETFLOW_DATA_DIR;
    try {
      const root = findWorkspaceRoot();
      expect(resolveDatabasePath()).toBe(path.join(root, "data", "ticketflow.db"));
      expect(resolveDatabasePath("file:./data/custom.db")).toBe(
        path.resolve(root, "data", "custom.db")
      );
      expect(resolveDatabasePath(":memory:")).toBe(":memory:");
    } finally {
      if (prevDataDir !== undefined) {
        process.env.TICKETFLOW_DATA_DIR = prevDataDir;
      }
    }
  });

  it("resolveUploadsDir defaults to <root>/data/uploads", () => {
    const prevDataDir = process.env.TICKETFLOW_DATA_DIR;
    delete process.env.TICKETFLOW_DATA_DIR;
    try {
      const root = findWorkspaceRoot();
      expect(resolveUploadsDir()).toBe(path.join(root, "data", "uploads"));
    } finally {
      if (prevDataDir !== undefined) {
        process.env.TICKETFLOW_DATA_DIR = prevDataDir;
      }
    }
  });

  it("TICKETFLOW_DATA_DIR controls default db, uploads, backups, config, and resolveDataDir()", () => {
    const prevDataDir = process.env.TICKETFLOW_DATA_DIR;
    const customDir = path.join(tmpdir(), "ticketflow-data-dir-test");
    process.env.TICKETFLOW_DATA_DIR = customDir;
    try {
      expect(resolveDatabasePath()).toBe(path.join(customDir, "ticketflow.db"));
      expect(resolveDataDir()).toBe(customDir);
      expect(resolveUploadsDir()).toBe(path.join(customDir, "uploads"));
      expect(resolveBackupsDir()).toBe(path.join(customDir, "backups"));
      expect(resolveConfigPath()).toBe(path.join(customDir, "config.json"));

      // Explicit overrides still take precedence over TICKETFLOW_DATA_DIR
      const explicitDb = path.join(tmpdir(), "explicit.db");
      const explicitUploads = path.join(tmpdir(), "explicit-uploads");
      expect(resolveDatabasePath(explicitDb)).toBe(explicitDb);
      expect(resolveDataDir(explicitDb)).toBe(tmpdir());
      expect(resolveUploadsDir(explicitUploads)).toBe(explicitUploads);
    } finally {
      if (prevDataDir === undefined) {
        delete process.env.TICKETFLOW_DATA_DIR;
      } else {
        process.env.TICKETFLOW_DATA_DIR = prevDataDir;
      }
    }
  });

  it("runs migrations on fresh DB, bootstraps single ADMIN user without demo data, and backs up before pending migrations", async () => {
    const tempDir = mkdtempSync(path.join(tmpdir(), "ticketflow-migrate-test-"));
    const tempDbPath = path.join(tempDir, "ticketflow.db");
    const backupsDir = path.join(tempDir, "backups");
    const tempSqlite = new Database(tempDbPath);
    tempSqlite.run("PRAGMA journal_mode = WAL;");
    const tempDb = drizzle({ client: tempSqlite, relations });

    try {
      // 1. Fresh DB migration
      const firstRun = runStartupMigrations({
        appVersion: "0.1.0",
        database: tempDb,
        sqliteClient: tempSqlite,
        databasePath: tempDbPath,
        backupsDir,
      });
      expect(firstRun.status).toBe("migrated");
      if (firstRun.status === "migrated") {
        expect(firstRun.backupPath).toBeUndefined();
      }

      // 2. Clean admin bootstrap (only 1 ADMIN, 0 demo rows)
      const created = await ensureInitialAdmin(tempDb);
      expect(created).toBe(true);
      const createdAgain = await ensureInitialAdmin(tempDb);
      expect(createdAgain).toBe(false);

      const users = await tempDb.select().from(Usuario);
      expect(users).toHaveLength(1);
      expect(users[0]?.nombre).toBe("Administrador");
      expect(users[0]?.rol).toBe("ADMIN");
      expect(await Bun.password.verify("1234", users[0]!.pin)).toBe(true);

      expect(await tempDb.select().from(Cliente)).toHaveLength(0);
      expect(await tempDb.select().from(Producto)).toHaveLength(0);
      expect(await tempDb.select().from(Ticket)).toHaveLength(0);
      expect(await tempDb.select().from(CorteCaja)).toHaveLength(0);

      // 3. Second run with no pending migrations returns up-to-date without extra backup
      const secondRun = runStartupMigrations({
        appVersion: "0.1.0",
        database: tempDb,
        sqliteClient: tempSqlite,
        databasePath: tempDbPath,
        backupsDir,
      });
      expect(secondRun.status).toBe("up-to-date");
      expect(existsSync(backupsDir)).toBe(false);

      // 4. Simulate pending migration (journal with an extra migration) -> triggers backup first
      const journalRun = runStartupMigrations({
        appVersion: "0.1.1",
        database: tempDb,
        sqliteClient: tempSqlite,
        databasePath: tempDbPath,
        backupsDir,
        migrationsJournal: [
          {
            name: "20261226215308_init",
            timestamp: Date.UTC(2026, 11, 26, 21, 53, 8),
            sql: "SELECT 1;",
          },
          {
            name: "20261226220000_test_noop",
            timestamp: Date.UTC(2026, 11, 26, 22, 0, 0),
            sql: "SELECT 1;",
          },
        ],
      });
      expect(journalRun.status).toBe("migrated");
      if (journalRun.status === "migrated") {
        expect(journalRun.backupPath).toBeDefined();
        expect(existsSync(journalRun.backupPath!)).toBe(true);
      }
      const backups = readdirSync(backupsDir);
      expect(backups.some((name) => name.startsWith("pre-v0.1.1-"))).toBe(true);
    } finally {
      checkpointAndCloseDatabase(tempSqlite);
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("executes read-only smoke query against data/ticketflow.db", async () => {
    const rows = await db.select({ id: Usuario.id }).from(Usuario).limit(1);
    expect(rows.length).toBeGreaterThanOrEqual(1);
  });
});
