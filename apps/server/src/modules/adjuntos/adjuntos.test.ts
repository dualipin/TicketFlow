import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { existsSync } from "node:fs";
import path from "node:path";
import { createTestServerContext, type TestServerContext } from "../../test/create-test-context.ts";

describe("Módulo /api/upload y /uploads/* (aislado en :memory:)", () => {
  let ctx: TestServerContext;
  let app: TestServerContext["app"];
  let tecnicoCookie = "";

  beforeAll(async () => {
    ctx = await createTestServerContext({ seedMode: "demo" });
    app = ctx.app;
    tecnicoCookie = (await ctx.loginAs("TECNICO")).cookie;
  });

  afterAll(() => {
    ctx.cleanup();
  });

  it("sube imagen, sirve con HTTP Range 206 autenticado y elimina fila + archivo en disco", async () => {
    const bytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
    const formData = new FormData();
    formData.append("archivo", new File([bytes], "diagnostico.webp", { type: "image/webp" }));
    formData.append("ticketId", "1");

    const uploadRes = await app.request("/api/upload/ticket-adjuntos", {
      method: "POST",
      headers: { Cookie: tecnicoCookie },
      body: formData,
    });
    expect(uploadRes.status).toBe(201);
    const created = (await uploadRes.json()) as { id: number; url: string; ticketId: number };
    expect(created.ticketId).toBe(1);
    expect(created.url).toStartWith("/uploads/tickets/");

    const filename = created.url.replace("/uploads/tickets/", "");
    const diskPath = path.join(ctx.uploadsDir, "tickets", filename);
    expect(existsSync(diskPath)).toBe(true);

    // Sin cookie -> 401
    const unauthServe = await app.request(created.url);
    expect(unauthServe.status).toBe(401);

    // Con cookie + Range -> 206
    const rangeServe = await app.request(created.url, {
      headers: {
        Cookie: tecnicoCookie,
        Range: "bytes=2-5",
      },
    });
    expect(rangeServe.status).toBe(206);
    expect(rangeServe.headers.get("content-range")).toBe("bytes 2-5/8");
    expect(new Uint8Array(await rangeServe.arrayBuffer())).toEqual(
      new Uint8Array([3, 4, 5, 6])
    );

    // Listar por ticket
    const listRes = await app.request("/api/upload/ticket/1", {
      headers: { Cookie: tecnicoCookie },
    });
    expect(listRes.status).toBe(200);
    const list = (await listRes.json()) as Array<{ id: number }>;
    expect(list.some((a) => a.id === created.id)).toBe(true);

    // Eliminar adjunto -> borra fila y archivo físico
    const delRes = await app.request(`/api/upload/adjuntos/${created.id}`, {
      method: "DELETE",
      headers: { Cookie: tecnicoCookie },
    });
    expect(delRes.status).toBe(200);
    expect(existsSync(diskPath)).toBe(false);
  });

  it("rechaza MIME no permitido y duración excedida con 400", async () => {
    const badForm = new FormData();
    badForm.append("archivo", new File(["hello"], "script.exe", { type: "application/x-msdownload" }));
    const badRes = await app.request("/api/upload/ticket-adjuntos", {
      method: "POST",
      headers: { Cookie: tecnicoCookie },
      body: badForm,
    });
    expect(badRes.status).toBe(400);

    const longAudioForm = new FormData();
    longAudioForm.append("archivo", new File([new Uint8Array([1, 2])], "nota.mp3", { type: "audio/mpeg" }));
    longAudioForm.append("duracionSegundos", "180");
    const longRes = await app.request("/api/upload/ticket-adjuntos", {
      method: "POST",
      headers: { Cookie: tecnicoCookie },
      body: longAudioForm,
    });
    expect(longRes.status).toBe(400);
  });
});
