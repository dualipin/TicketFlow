import path from "node:path";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { relations } from "./relations.ts";
import * as schema from "./schema.ts";

function resolveDatabasePath(rawUrl?: string): string {
  if (!rawUrl) {
    return path.resolve(import.meta.dir, "../../ticketflow.db");
  }
  const cleanUrl = rawUrl.startsWith("file:") ? rawUrl.slice(5) : rawUrl;
  return path.isAbsolute(cleanUrl)
    ? cleanUrl
    : path.resolve(import.meta.dir, "../../", cleanUrl);
}

const dbPath = resolveDatabasePath(process.env.DATABASE_URL);

export const sqlite = new Database(dbPath);
sqlite.run("PRAGMA journal_mode = WAL;");
sqlite.run("PRAGMA busy_timeout = 5000;");

export const db = drizzle({
  client: sqlite,
  relations,
});

export { schema };
export * from "./schema.ts";
