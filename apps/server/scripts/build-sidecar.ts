import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

const serverDir = path.resolve(import.meta.dir, "..");
const repoRoot = path.resolve(serverDir, "..", "..");
const webDistDir = path.join(repoRoot, "apps", "web", "dist");
const drizzleDir = path.join(repoRoot, "packages", "db", "drizzle");
const stageDir = path.join(serverDir, ".sidecar-stage");
const outFile = path.join(
  repoRoot,
  "apps",
  "desktop",
  "src-tauri",
  "binaries",
  "ticketflow-server-x86_64-pc-windows-msvc.exe"
);
const iconPath = path.join(repoRoot, "docs", "brand", "web-icons", "favicon.ico");

const args = new Set(process.argv.slice(2));
const skipWebBuild = args.has("--skip-web-build");
const keepStage = args.has("--keep-stage");
const appVersion = (process.env.TICKETFLOW_VERSION ?? "0.1.0").trim() || "0.1.0";

function toWindowsVersion(semver: string): string {
  const clean = semver.replace(/^v/i, "").split("-")[0] ?? "0.1.0";
  const parts = clean.split(".").map((n) => Number.parseInt(n, 10));
  const major = Number.isFinite(parts[0]) ? parts[0] : 0;
  const minor = Number.isFinite(parts[1]) ? parts[1] : 1;
  const patch = Number.isFinite(parts[2]) ? parts[2] : 0;
  return `${major}.${minor}.${patch}.0`;
}

function formatToMillis(dateStr: string): number {
  const year = Number.parseInt(dateStr.slice(0, 4), 10);
  const month = Number.parseInt(dateStr.slice(4, 6), 10) - 1;
  const day = Number.parseInt(dateStr.slice(6, 8), 10);
  const hour = Number.parseInt(dateStr.slice(8, 10), 10);
  const minute = Number.parseInt(dateStr.slice(10, 12), 10);
  const second = Number.parseInt(dateStr.slice(12, 14), 10);
  return Date.UTC(year, month, day, hour, minute, second);
}

function collectFilesRecursively(dir: string, baseDir = dir): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursively(fullPath, baseDir));
    } else if (entry.isFile()) {
      results.push(path.relative(baseDir, fullPath).replace(/\\/g, "/"));
    }
  }
  return results.sort();
}

function runCommand(cmd: string[], cwd: string): void {
  const result = Bun.spawnSync(cmd, {
    cwd,
    stdout: "inherit",
    stderr: "inherit",
  });
  if (result.exitCode !== 0) {
    throw new Error(`Command failed (${result.exitCode}): ${cmd.join(" ")}`);
  }
}

async function main() {
  if (!skipWebBuild || !existsSync(path.join(webDistDir, "index.html"))) {
    console.log("📦 Building @ticketflow/web...");
    runCommand(["bun", "run", "--filter", "@ticketflow/web", "build"], repoRoot);
  }

  if (!existsSync(path.join(webDistDir, "index.html"))) {
    throw new Error(`Missing web build at ${webDistDir}`);
  }

  rmSync(stageDir, { recursive: true, force: true });
  mkdirSync(stageDir, { recursive: true });
  mkdirSync(path.dirname(outFile), { recursive: true });

  try {
    const stagedWebDir = path.join(stageDir, "web");
    cpSync(webDistDir, stagedWebDir, { recursive: true });

    // 1. Generate static web asset imports
    const webFiles = collectFilesRecursively(stagedWebDir);
    const webImports: string[] = [];
    const webEntries: string[] = [];
    webFiles.forEach((relPath, index) => {
      const varName = `asset_${index}`;
      webImports.push(`import ${varName} from "./web/${relPath}" with { type: "file" };`);
      webEntries.push(`  [${JSON.stringify(relPath)}, ${varName}],`);
    });

    writeFileSync(
      path.join(stageDir, "web-assets.ts"),
      [
        ...webImports,
        "",
        "export const staticAssets = new Map<string, string>([",
        ...webEntries,
        "]);",
        "",
      ].join("\n"),
      "utf8"
    );

    // 2. Generate Drizzle migrations journal
    const migrationFolders = existsSync(drizzleDir)
      ? readdirSync(drizzleDir, { withFileTypes: true })
          .filter((entry) => entry.isDirectory())
          .map((entry) => entry.name)
          .filter((name) => existsSync(path.join(drizzleDir, name, "migration.sql")))
          .sort()
      : [];

    const journalEntries = migrationFolders.map((folderName) => {
      const sql = readFileSync(path.join(drizzleDir, folderName, "migration.sql"), "utf8");
      const timestamp = formatToMillis(folderName.slice(0, 14));
      return {
        name: folderName,
        timestamp,
        sql,
      };
    });

    writeFileSync(
      path.join(stageDir, "migrations.ts"),
      [
        'import type { MigrationsJournal } from "drizzle-orm/migrator";',
        "",
        `export const migrationsJournal: MigrationsJournal = ${JSON.stringify(journalEntries, null, 2)};`,
        "",
      ].join("\n"),
      "utf8"
    );

    // 3. Generate standalone entrypoint
    const entryPath = path.join(stageDir, "entry.ts");
    writeFileSync(
      entryPath,
      [
        'import { startServer } from "../src/index.ts";',
        'import { migrationsJournal } from "./migrations.ts";',
        'import { staticAssets } from "./web-assets.ts";',
        "",
        'process.env.TICKETFLOW_STANDALONE = "1";',
        `process.env.TICKETFLOW_VERSION = process.env.TICKETFLOW_VERSION || ${JSON.stringify(appVersion)};`,
        "",
        "await startServer({",
        "  migrationsJournal,",
        "  staticAssets,",
        "});",
        "",
      ].join("\n"),
      "utf8"
    );

    // 4. Compile standalone Windows executable
    console.log(`🔨 Compiling ticketflow-server (${appVersion})...`);
    const compileArgs = [
      "bun",
      "build",
      "--compile",
      "--target=bun-windows-x64",
      "--windows-hide-console",
      "--no-compile-autoload-dotenv",
      "--windows-title=TicketFlow Server",
      "--windows-publisher=KeySoft",
      `--windows-version=${toWindowsVersion(appVersion)}`,
      ...(existsSync(iconPath) ? [`--windows-icon=${iconPath}`] : []),
      `--outfile=${outFile}`,
      entryPath,
    ];

    runCommand(compileArgs, serverDir);
    console.log(`✅ Sidecar compiled: ${outFile}`);
  } finally {
    if (!keepStage) {
      rmSync(stageDir, { recursive: true, force: true });
    }
  }
}

await main();
