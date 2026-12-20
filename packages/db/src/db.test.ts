import { describe, expect, it } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  Usuario,
  db,
  findWorkspaceRoot,
  resolveDatabasePath,
  resolveUploadsDir,
} from "./index.ts";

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
    const root = findWorkspaceRoot();
    expect(resolveDatabasePath()).toBe(path.join(root, "data", "ticketflow.db"));
    expect(resolveDatabasePath("file:./data/custom.db")).toBe(
      path.resolve(root, "data", "custom.db")
    );
    expect(resolveDatabasePath(":memory:")).toBe(":memory:");
  });

  it("resolveUploadsDir defaults to <root>/data/uploads", () => {
    const root = findWorkspaceRoot();
    expect(resolveUploadsDir()).toBe(path.join(root, "data", "uploads"));
  });

  it("executes read-only smoke query against data/ticketflow.db", async () => {
    const rows = await db.select({ id: Usuario.id }).from(Usuario).limit(1);
    expect(rows.length).toBeGreaterThanOrEqual(1);
  });
});
