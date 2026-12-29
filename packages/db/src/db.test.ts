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
import { readMigrationFiles } from "drizzle-orm/migrator";
import {
  Cliente,
  ConfiguracionNegocio,
  CorteCaja,
  Impresora,
  Producto,
  Ticket,
  Usuario,
  Venta,
  createDatabase,
  findWorkspaceRoot,
  resolveBackupsDir,
  resolveConfigPath,
  resolveDataDir,
  resolveDatabasePath,
  resolveUploadsDir,
  sqlite,
} from "./index.ts";
import { runStartupMigrations } from "./migrate.ts";
import { ensureInitialAdmin, seed } from "./seed.ts";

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
    const conn = createDatabase(tempDbPath);
    const { db: tempDb, sqlite: tempSqlite } = conn;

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

      // 2b. Verify Impresora & ConfiguracionNegocio tables and defaults
      const insertedPrinter = tempDb
        .insert(Impresora)
        .values({
          nombre: "Etiquetas Taller",
          rol: "ETIQUETAS",
          modeloPerfil: "RIBETEC_RT420ME",
          protocolo: "ZPL",
          transporte: "TCP_RAW",
          destino: "192.168.1.50",
        })
        .returning()
        .get();
      expect(insertedPrinter.puertoTcp).toBe(9100);
      expect(insertedPrinter.activa).toBe(1);
      expect(insertedPrinter.esPredeterminada).toBe(0);
      expect(insertedPrinter.opcionesJson).toBe("{}");

      const insertedNegocio = tempDb
        .insert(ConfiguracionNegocio)
        .values({ id: 1 })
        .returning()
        .get();
      expect(insertedNegocio.id).toBe(1);
      expect(insertedNegocio.nombreComercial).toBe("TicketFlow");

      const insertedVenta = tempDb
        .insert(Venta)
        .values({
          usuarioId: users[0]!.id,
          total: 250,
          metodoPago: "EFECTIVO",
        })
        .returning()
        .get();
      expect(insertedVenta.montoEfectivo).toBe(0);
      expect(insertedVenta.montoTarjeta).toBe(0);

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
      const existingMigrations = readMigrationFiles({
        migrationsFolder: path.resolve(import.meta.dir, "..", "drizzle"),
      });
      const journalRun = runStartupMigrations({
        appVersion: "0.1.1",
        database: tempDb,
        sqliteClient: tempSqlite,
        databasePath: tempDbPath,
        backupsDir,
        migrationsJournal: [
          ...existingMigrations.map((m, idx) => ({
            name: `existing_${idx}`,
            timestamp: m.folderMillis,
            sql: "SELECT 1;",
          })),
          {
            name: "20990101000000_test_noop",
            timestamp: Date.UTC(2099, 0, 1, 0, 0, 0),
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
      conn.close();
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("createDatabase(':memory:') runs migrations and idempotent seed without touching disk", async () => {
    const conn = createDatabase(":memory:");
    try {
      const migResult = runStartupMigrations({
        database: conn.db,
        sqliteClient: conn.sqlite,
        databasePath: conn.path,
      });
      expect(migResult.status).toBe("migrated");

      await seed(conn.db);
      await seed(conn.db);

      expect(await conn.db.select().from(Usuario)).toHaveLength(3);
      expect(await conn.db.select().from(CorteCaja)).toHaveLength(1);
      expect(await conn.db.select().from(Cliente)).toHaveLength(2);
      expect(await conn.db.select().from(Producto)).toHaveLength(6);
      expect(await conn.db.select().from(Ticket)).toHaveLength(2);
    } finally {
      conn.close();
    }
  });

  it("executes read-only smoke query on default sqlite connection", () => {
    const row = sqlite.query("SELECT 1 as ok").get() as { ok: number } | null;
    expect(row?.ok).toBe(1);
  });
});
