import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const desktopDir = path.resolve(import.meta.dir, "..");
const repoRoot = path.resolve(desktopDir, "..", "..");
const binariesDir = path.join(desktopDir, "src-tauri", "binaries");

const CLOUDFLARED_VERSION = "2026.12.2";
const CLOUDFLARED_URL = `https://github.com/cloudflare/cloudflared/releases/download/${CLOUDFLARED_VERSION}/cloudflared-windows-amd64.exe`;
const CLOUDFLARED_SHA256 =
  "6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264";
const cloudflaredDest = path.join(
  binariesDir,
  "cloudflared-x86_64-pc-windows-msvc.exe"
);

const passThroughArgs = process.argv.slice(2);

async function sha256File(filePath: string): Promise<string> {
  const bytes = await Bun.file(filePath).arrayBuffer();
  const hasher = new Bun.CryptoHasher("sha256");
  hasher.update(new Uint8Array(bytes));
  return hasher.digest("hex");
}

async function ensureCloudflared(): Promise<void> {
  mkdirSync(binariesDir, { recursive: true });

  if (existsSync(cloudflaredDest)) {
    const existingHash = await sha256File(cloudflaredDest);
    if (existingHash === CLOUDFLARED_SHA256) {
      console.log(`✅ cloudflared ${CLOUDFLARED_VERSION} already cached and verified.`);
      return;
    }
    console.warn("⚠️ Cached cloudflared hash mismatch; re-downloading...");
    rmSync(cloudflaredDest, { force: true });
  }

  console.log(`⬇️ Downloading cloudflared ${CLOUDFLARED_VERSION}...`);
  const response = await fetch(CLOUDFLARED_URL, { redirect: "follow" });
  if (!response.ok) {
    throw new Error(
      `Failed to download cloudflared (${response.status} ${response.statusText})`
    );
  }

  const buffer = await response.arrayBuffer();
  const hasher = new Bun.CryptoHasher("sha256");
  hasher.update(new Uint8Array(buffer));
  const actualHash = hasher.digest("hex");

  if (actualHash !== CLOUDFLARED_SHA256) {
    throw new Error(
      `cloudflared SHA-256 mismatch! Expected ${CLOUDFLARED_SHA256}, got ${actualHash}`
    );
  }

  writeFileSync(cloudflaredDest, new Uint8Array(buffer));
  console.log(`✅ cloudflared verified and saved: ${cloudflaredDest}`);
}

async function main() {
  console.log("🔨 Preparing ticketflow-server sidecar...");
  const serverBuild = Bun.spawnSync(
    ["bun", "run", "build:sidecar", ...passThroughArgs],
    {
      cwd: repoRoot,
      stdout: "inherit",
      stderr: "inherit",
    }
  );
  if (serverBuild.exitCode !== 0) {
    throw new Error(`build:sidecar failed with exit code ${serverBuild.exitCode}`);
  }

  await ensureCloudflared();
}

await main();
