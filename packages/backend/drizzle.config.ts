import { defineConfig } from "drizzle-kit";

const rawUrl = process.env.DATABASE_URL ?? "file:./ticketflow.db";
const dbPath = rawUrl.startsWith("file:") ? rawUrl.slice(5) : rawUrl;

export default defineConfig({
  out: "./drizzle",
  schema: "./src/db/schema.ts",
  dialect: "sqlite",
  dbCredentials: {
    url: dbPath,
  },
});
