import { afterAll, describe, expect, it } from "bun:test";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createLocalUploadsStorage } from "./uploads-storage.ts";

describe("UploadsStorage (almacenamiento local unificado)", () => {
  const tempRoot = mkdtempSync(path.join(tmpdir(), "ticketflow-storage-test-"));
  const outsideFile = path.join(tmpdir(), `ticketflow-outside-${Date.now()}.txt`);
  writeFileSync(outsideFile, "do-not-delete", "utf8");

  afterAll(() => {
    rmSync(tempRoot, { recursive: true, force: true });
    rmSync(outsideFile, { force: true });
  });

  it("saves files under namespace, serves 200 and 206 Range, and removes safely", async () => {
    const storage = createLocalUploadsStorage(tempRoot);
    const bytes = new Uint8Array([10, 20, 30, 40, 50, 60, 70, 80]);
    const file = new File([bytes], "evidence.webp", { type: "image/webp" });

    const saved = await storage.save({
      namespace: "productos",
      prefix: "prod",
      extension: "webp",
      file,
    });

    expect(saved.relativeUrl).toStartWith("/uploads/productos/prod_");
    expect(saved.relativeUrl).toEndWith(".webp");
    expect(existsSync(saved.absolutePath)).toBe(true);

    const rel = saved.relativeUrl.replace(/^\/uploads\//, "");

    const fullRes = await storage.serve(rel);
    expect(fullRes.status).toBe(200);
    expect(fullRes.headers.get("content-type")).toBe("image/webp");
    expect(fullRes.headers.get("accept-ranges")).toBe("bytes");
    expect(new Uint8Array(await fullRes.arrayBuffer())).toEqual(bytes);

    const rangeRes = await storage.serve(rel, "bytes=1-4");
    expect(rangeRes.status).toBe(206);
    expect(rangeRes.headers.get("content-range")).toBe("bytes 1-4/8");
    expect(rangeRes.headers.get("content-length")).toBe("4");
    expect(new Uint8Array(await rangeRes.arrayBuffer())).toEqual(
      new Uint8Array([20, 30, 40, 50])
    );

    await storage.removeByUrl(saved.relativeUrl);
    expect(existsSync(saved.absolutePath)).toBe(false);

    // Idempotente cuando ya no existe
    await storage.removeByUrl(saved.relativeUrl);
  });

  it("blocks path traversal on serve (403) and removeByUrl, and handles bad encoding (400) / missing (404)", async () => {
    const storage = createLocalUploadsStorage(tempRoot);

    const badEncoding = await storage.serve("%E0%A4%A");
    expect(badEncoding.status).toBe(400);

    const traversal = await storage.serve(`../${path.basename(outsideFile)}`);
    expect(traversal.status).toBe(403);

    const notFound = await storage.serve("tickets/does-not-exist.jpg");
    expect(notFound.status).toBe(404);

    await storage.removeByUrl(`/uploads/../${path.basename(outsideFile)}`);
    expect(existsSync(outsideFile)).toBe(true);
  });
});
