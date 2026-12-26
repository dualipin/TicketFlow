import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createServerApp } from "./app.ts";

let tempWebDir = "";

beforeAll(() => {
  tempWebDir = mkdtempSync(path.join(tmpdir(), "ticketflow-web-dist-"));
  mkdirSync(path.join(tempWebDir, "assets"), { recursive: true });
  writeFileSync(
    path.join(tempWebDir, "index.html"),
    '<!doctype html><html><body><div id="root"></div></body></html>',
    "utf8"
  );
  writeFileSync(
    path.join(tempWebDir, "assets", "app-abc123.js"),
    'console.log("ticketflow");',
    "utf8"
  );
});

afterAll(() => {
  if (tempWebDir) {
    rmSync(tempWebDir, { recursive: true, force: true });
  }
});

describe("Standalone server mode (static web & internal shutdown)", () => {
  it("serves index.html on / and SPA routes with no-cache, and immutable assets on /assets/*", async () => {
    const app = createServerApp({ webDistDir: tempWebDir, version: "0.1.0" });

    const rootRes = await app.request("/");
    expect(rootRes.status).toBe(200);
    expect(rootRes.headers.get("content-type")).toContain("text/html");
    expect(rootRes.headers.get("cache-control")).toBe("no-cache");
    expect(await rootRes.text()).toContain('<div id="root"></div>');

    const spaRes = await app.request("/usuarios");
    expect(spaRes.status).toBe(200);
    expect(spaRes.headers.get("content-type")).toContain("text/html");
    expect(await spaRes.text()).toContain('<div id="root"></div>');

    const assetRes = await app.request("/assets/app-abc123.js");
    expect(assetRes.status).toBe(200);
    expect(assetRes.headers.get("content-type")).toContain("text/javascript");
    expect(assetRes.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(await assetRes.text()).toContain('console.log("ticketflow")');
  });

  it("blocks path traversal and does not intercept protected /api/* routes", async () => {
    const app = createServerApp({ webDistDir: tempWebDir });

    const traversalRes = await app.request("/assets/%2e%2e%5c%2e%2e%5cetc/passwd");
    expect(traversalRes.status).toBe(403);

    const apiRes = await app.request("/api/clientes");
    expect(apiRes.status).toBe(401);
  });

  it("exposes version on /health and enforces token + non-proxy loopback on POST /__internal/shutdown", async () => {
    let shutdownCalled = false;
    const app = createServerApp({
      webDistDir: tempWebDir,
      version: "0.1.0",
      controlToken: "super-secret-token",
      onShutdown: () => {
        shutdownCalled = true;
      },
    });

    const healthRes = await app.request("/health");
    expect(healthRes.status).toBe(200);
    const healthJson = (await healthRes.json()) as { status: string; version: string };
    expect(healthJson.status).toBe("ok");
    expect(healthJson.version).toBe("0.1.0");

    const noTokenRes = await app.request("/__internal/shutdown", { method: "POST" });
    expect(noTokenRes.status).toBe(401);
    expect(shutdownCalled).toBe(false);

    const badTokenRes = await app.request("/__internal/shutdown", {
      method: "POST",
      headers: { Authorization: "Bearer wrong-token" },
    });
    expect(badTokenRes.status).toBe(401);

    const proxiedRes = await app.request("/__internal/shutdown", {
      method: "POST",
      headers: {
        Authorization: "Bearer super-secret-token",
        "cf-connecting-ip": "1.2.3.4",
      },
    });
    expect(proxiedRes.status).toBe(403);
    expect(shutdownCalled).toBe(false);

    const okRes = await app.request("/__internal/shutdown", {
      method: "POST",
      headers: { Authorization: "Bearer super-secret-token" },
    });
    expect(okRes.status).toBe(200);
    const okJson = (await okRes.json()) as { ok: boolean };
    expect(okJson.ok).toBe(true);

    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(shutdownCalled).toBe(true);
  });
});
