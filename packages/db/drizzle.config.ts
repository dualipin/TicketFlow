import { defineConfig } from "drizzle-kit";
import { resolveDatabasePath } from "./src/paths.ts";

export default defineConfig({
  out: "./drizzle",
  schema: "./src/schema.ts",
  dialect: "sqlite",
  dbCredentials: {
    url: resolveDatabasePath(process.env.DATABASE_URL),
  },
});
