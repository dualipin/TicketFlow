import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { Producto, Venta, VentaDetalle, db } from "@ticketflow/db";
import type { OperadorPublico } from "@ticketflow/shared";
import { createServerApp } from "../../app.ts";

const TEST_SECRET = "test-secret-inventario-0123456789abcdef";

let serverApp: ReturnType<typeof createServerApp>;
let sessionCookie = "";

function extractSessionCookie(setCookieHeader: string | null): string {
  if (!setCookieHeader) return "";
  const match = setCookieHeader.match(/ticketflow_session=([^;]+)/);
  return match ? `ticketflow_session=${match[1]}` : "";
}

const app = {
  request(input: string, init?: RequestInit) {
    const headers = new Headers(init?.headers);
    if (sessionCookie && !headers.has("Cookie")) {
      headers.set("Cookie", sessionCookie);
    }
    return serverApp.request(input, { ...init, headers });
  },
};

let tempUploadsDir = "";
let prevUploadsDir: string | undefined;

beforeAll(async () => {
  prevUploadsDir = process.env.UPLOADS_DIR;
  tempUploadsDir = mkdtempSync(join(tmpdir(), "ticketflow-inv-test-"));
  process.env.UPLOADS_DIR = tempUploadsDir;

  serverApp = createServerApp({
    secret: TEST_SECRET,
    uploadsDir: tempUploadsDir,
  });

  const opRes = await serverApp.request("/api/auth/operadores");
  expect(opRes.status).toBe(200);
  const operadores = (await opRes.json()) as OperadorPublico[];
  const admin = operadores.find((u) => u.rol === "ADMIN")!;

  const loginRes = await serverApp.request("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ usuarioId: admin.id, pin: "1234" }),
  });
  expect(loginRes.status).toBe(200);
  sessionCookie = extractSessionCookie(loginRes.headers.get("set-cookie"));
});

afterAll(() => {
  if (prevUploadsDir === undefined) {
    delete process.env.UPLOADS_DIR;
  } else {
    process.env.UPLOADS_DIR = prevUploadsDir;
  }
  if (tempUploadsDir) {
    rmSync(tempUploadsDir, { recursive: true, force: true });
  }
});

async function uploadTestImage(filename = "test.webp", mimeType = "image/webp") {
  const formData = new FormData();
  const blob = new Blob([new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4])], {
    type: mimeType,
  });
  formData.append("archivo", new File([blob], filename, { type: mimeType }));

  const res = await app.request("/api/inventario/imagenes", {
    method: "POST",
    body: formData,
  });
  expect(res.status).toBe(201);
  return await res.json();
}

describe("Inventario Module - Categorías", () => {
  it("GET /api/inventario/categorias returns categories list", async () => {
    const res = await app.request("/api/inventario/categorias");
    expect(res.status).toBe(200);

    const data = await res.json();
    expect(Array.isArray(data)).toBe(true);
  });

  it("POST /api/inventario/categorias creates a new unique category", async () => {
    const testName = `Test Cat ${Date.now()}`;
    const res = await app.request("/api/inventario/categorias", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nombre: testName }),
    });

    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data).toHaveProperty("id");
    expect(data.nombre).toBe(testName);

    // Duplicate creation returns 409 Conflict
    const dupRes = await app.request("/api/inventario/categorias", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nombre: testName }),
    });
    expect(dupRes.status).toBe(409);
    const dupData = await dupRes.json();
    expect(dupData.error).toContain("ya existe");
  });

  it("POST /api/inventario/categorias validates required name", async () => {
    const res = await app.request("/api/inventario/categorias", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nombre: "   " }),
    });

    expect(res.status).toBe(400);
  });

  it("POST /api/inventario/productos creates a simple physical product", async () => {
    const catRes = await app.request("/api/inventario/categorias", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nombre: `Cat Prod ${Date.now()}` }),
    });
    const cat = await catRes.json();
    const img = await uploadTestImage("cable.webp");

    const uniqueSku = `SKU-TEST-${Date.now()}`;
    const res = await app.request("/api/inventario/productos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        categoriaId: cat.id,
        nombre: "Cable USB-C Reforzado",
        descripcion: "Cable de 2 metros carga rápida",
        esServicio: 0,
        codigo: uniqueSku,
        precioBase: 120.5,
        stock: 15,
        imagenIds: [img.id],
      }),
    });

    expect(res.status).toBe(201);
    const prod = await res.json();
    expect(prod).toHaveProperty("id");
    expect(prod.nombre).toBe("Cable USB-C Reforzado");
    expect(prod.esServicio).toBe(0);
    expect(prod.variaciones.length).toBe(1);
    expect(prod.variaciones[0].codigo).toBe(uniqueSku);
    expect(prod.variaciones[0].precioBase).toBe(120.5);
    expect(prod.variaciones[0].stock).toBe(15);
    expect(prod.variaciones[0].imagenes).toHaveLength(1);
    expect(prod.variaciones[0].imagenes[0].id).toBe(img.id);
    expect(prod.variaciones[0].imagenes[0].orden).toBe(0);
  });

  it("POST /api/inventario/productos creates a service with zero stock", async () => {
    const catRes = await app.request("/api/inventario/categorias", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nombre: `Cat Serv ${Date.now()}` }),
    });
    const cat = await catRes.json();

    const uniqueSku = `SRV-TEST-${Date.now()}`;
    const res = await app.request("/api/inventario/productos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        categoriaId: cat.id,
        nombre: "Mantenimiento Preventivo",
        descripcion: "Limpieza interna y cambio de pasta térmica",
        esServicio: 1,
        codigo: uniqueSku,
        precioBase: 350,
        stock: 50, // Should be forced to 0 because it's a service
      }),
    });

    expect(res.status).toBe(201);
    const prod = await res.json();
    expect(prod.esServicio).toBe(1);
    expect(prod.variaciones[0].stock).toBe(0);
  });

  it("POST /api/inventario/productos rejects duplicate SKU with 409 Conflict", async () => {
    const catRes = await app.request("/api/inventario/categorias", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nombre: `Cat Dup ${Date.now()}` }),
    });
    const cat = await catRes.json();

    const img = await uploadTestImage("orig.webp");
    const uniqueSku = `SKU-DUP-${Date.now()}`;
    await app.request("/api/inventario/productos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        categoriaId: cat.id,
        nombre: "Original",
        esServicio: 0,
        codigo: uniqueSku,
        precioBase: 100,
        stock: 5,
        imagenIds: [img.id],
      }),
    });

    const imgDup = await uploadTestImage("dup.webp");
    const dupRes = await app.request("/api/inventario/productos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        categoriaId: cat.id,
        nombre: "Duplicate SKU product",
        esServicio: 0,
        codigo: uniqueSku,
        precioBase: 200,
        stock: 2,
        imagenIds: [imgDup.id],
      }),
    });

    expect(dupRes.status).toBe(409);
    const err = await dupRes.json();
    expect(err.error).toContain("ya está registrado");
  });

  it("POST /api/inventario/productos creates a multi-variant product with unique SKUs", async () => {
    const catRes = await app.request("/api/inventario/categorias", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nombre: `Cat Multi ${Date.now()}` }),
    });
    const cat = await catRes.json();

    const sku1 = `SKU-OLED-${Date.now()}`;
    const sku2 = `SKU-INC-${Date.now()}`;
    const img1 = await uploadTestImage("oled.webp");
    const img2 = await uploadTestImage("incell.webp");

    const res = await app.request("/api/inventario/productos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        categoriaId: cat.id,
        nombre: "Pantalla iPhone 12 Pro",
        descripcion: "Pantallas de repuesto varias calidades",
        esServicio: 0,
        variaciones: [
          {
            nombre: "Calidad OLED Premium",
            codigo: sku1,
            precioBase: 1450,
            stock: 4,
            imagenIds: [img1.id],
          },
          {
            nombre: "Calidad Incell Genérica",
            codigo: sku2,
            precioBase: 850,
            stock: 8,
            imagenIds: [img2.id],
          },
        ],
      }),
    });

    expect(res.status).toBe(201);
    const prod = await res.json();
    expect(prod.variaciones.length).toBe(2);
    expect(prod.variaciones[0].codigo).toBe(sku1);
    expect(prod.variaciones[0].precioBase).toBe(1450);
    expect(prod.variaciones[1].codigo).toBe(sku2);
    expect(prod.variaciones[1].stock).toBe(8);
  });

  it("POST /api/inventario/productos rejects duplicate SKUs within the same multi-variant payload", async () => {
    const catRes = await app.request("/api/inventario/categorias", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nombre: `Cat DupPayload ${Date.now()}` }),
    });
    const cat = await catRes.json();

    const dupSku = `SKU-SAME-${Date.now()}`;

    const res = await app.request("/api/inventario/productos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        categoriaId: cat.id,
        nombre: "Producto con SKU interno duplicado",
        esServicio: 0,
        variaciones: [
          { nombre: "Var A", codigo: dupSku, precioBase: 100, stock: 1 },
          { nombre: "Var B", codigo: dupSku, precioBase: 100, stock: 1 },
        ],
      }),
    });

    expect(res.status).toBe(409);
    const err = await res.json();
    expect(err.error).toContain("duplicados");
  });

  it("PUT /api/inventario/productos/:id updates product information and variations", async () => {
    const catRes = await app.request("/api/inventario/categorias", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nombre: `Cat Edit ${Date.now()}` }),
    });
    const cat = await catRes.json();

    const imgEdit = await uploadTestImage("edit-orig.webp");
    const createRes = await app.request("/api/inventario/productos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        categoriaId: cat.id,
        nombre: "Producto Original",
        codigo: `SKU-ORIG-${Date.now()}`,
        precioBase: 100,
        stock: 5,
        imagenIds: [imgEdit.id],
      }),
    });
    const created = await createRes.json();
    const varId = created.variaciones[0].id;

    // Update product
    const updatedSku = `SKU-UPD-${Date.now()}`;
    const updateRes = await app.request(`/api/inventario/productos/${created.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nombre: "Producto Renombrado",
        descripcion: "Nueva descripción",
        variaciones: [
          {
            id: varId,
            nombre: "Variante Modificada",
            codigo: updatedSku,
            precioBase: 150,
            stock: 12,
          },
        ],
      }),
    });

    expect(updateRes.status).toBe(200);
    const updated = await updateRes.json();
    expect(updated.nombre).toBe("Producto Renombrado");
    expect(updated.descripcion).toBe("Nueva descripción");
    expect(updated.variaciones[0].codigo).toBe(updatedSku);
    expect(updated.variaciones[0].precioBase).toBe(150);
    expect(updated.variaciones[0].stock).toBe(12);
  });

  it("DELETE /api/inventario/productos/:id hard-deletes when product has never been sold", async () => {
    const catRes = await app.request("/api/inventario/categorias", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nombre: `Cat DelHard ${Date.now()}` }),
    });
    const cat = await catRes.json();

    const imgDel = await uploadTestImage("del-hard.webp");
    const createRes = await app.request("/api/inventario/productos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        categoriaId: cat.id,
        nombre: "Producto Sin Ventas",
        codigo: `SKU-DEL-${Date.now()}`,
        precioBase: 50,
        stock: 10,
        imagenIds: [imgDel.id],
      }),
    });
    const created = await createRes.json();

    const delRes = await app.request(`/api/inventario/productos/${created.id}`, {
      method: "DELETE",
    });

    expect(delRes.status).toBe(200);
    const delResult = await delRes.json();
    expect(delResult.eliminado).toBe(true);
    expect(delResult.archivado).toBe(false);

    // Verify it no longer exists
    const getRes = await app.request(`/api/inventario/productos/${created.id}`);
    expect(getRes.status).toBe(404);
  });

  it("DELETE /api/inventario/productos/:id soft-deletes (archives) when product has sales history", async () => {
    const catRes = await app.request("/api/inventario/categorias", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nombre: `Cat SoftDel ${Date.now()}` }),
    });
    const cat = await catRes.json();

    const imgSold = await uploadTestImage("sold.webp");
    const sku = `SKU-SOLD-${Date.now()}`;
    const createRes = await app.request("/api/inventario/productos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        categoriaId: cat.id,
        nombre: "Producto Con Ventas",
        codigo: sku,
        precioBase: 250,
        stock: 20,
        imagenIds: [imgSold.id],
      }),
    });
    const created = await createRes.json();
    const varId = created.variaciones[0].id;

    // Simulate a sale in POS
    const [venta] = await db
      .insert(Venta)
      .values({
        total: 250,
        metodoPago: "EFECTIVO",
        usuarioId: 1,
      })
      .returning();
    await db.insert(VentaDetalle).values({
      ventaId: venta.id,
      variacionId: varId,
      cantidad: 1,
      precioUnit: 250,
      subtotal: 250,
    });

    // Attempt delete -> should soft-delete
    const delRes = await app.request(`/api/inventario/productos/${created.id}`, {
      method: "DELETE",
    });

    expect(delRes.status).toBe(200);
    const delResult = await delRes.json();
    expect(delResult.eliminado).toBe(false);
    expect(delResult.archivado).toBe(true);

    // Verify product still exists in db but activo = 0
    const [inDb] = await db
      .select()
      .from(Producto)
      .where(eq(Producto.id, created.id))
      .limit(1);
    expect(inDb?.activo).toBe(0);

    // Verify it is excluded from default POS / variaciones list
    const varRes = await app.request(`/api/inventario/variaciones?codigo=${sku}`);
    const varData = await varRes.json();
    expect(varData.length).toBe(0);
  });

  it("PATCH /api/inventario/productos/:id/reactivar reactivates an archived product", async () => {
    const catRes = await app.request("/api/inventario/categorias", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nombre: `Cat Reactivar ${Date.now()}` }),
    });
    const cat = await catRes.json();

    const imgReact = await uploadTestImage("react.webp");
    const createRes = await app.request("/api/inventario/productos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        categoriaId: cat.id,
        nombre: "Producto Para Reactivar",
        codigo: `SKU-REACT-${Date.now()}`,
        precioBase: 70,
        stock: 3,
        imagenIds: [imgReact.id],
      }),
    });
    const created = await createRes.json();

    // Reactivate
    const reactRes = await app.request(`/api/inventario/productos/${created.id}/reactivar`, {
      method: "PATCH",
    });

    expect(reactRes.status).toBe(200);
    const reactivated = await reactRes.json();
    expect(reactivated.activo).toBe(1);
  });
});

describe("Inventario Module - Fotografías de Catálogo (Ticket 01)", () => {
  it("POST /api/inventario/imagenes uploads image to UPLOADS_DIR/productos and DELETE removes temp file", async () => {
    const uploaded = await uploadTestImage("funda-negra.jpg", "image/jpeg");
    expect(uploaded.id).toBeGreaterThan(0);
    expect(uploaded.variacionId).toBeNull();
    expect(uploaded.url).toMatch(/^\/uploads\/productos\/.+\.jpg$/);
    expect(uploaded.nombreOriginal).toBe("funda-negra.jpg");
    expect(uploaded.mimeType).toBe("image/jpeg");

    const fileName = uploaded.url.replace("/uploads/productos/", "");
    const diskPath = join(tempUploadsDir, "productos", fileName);
    expect(existsSync(diskPath)).toBe(true);

    const delRes = await app.request(`/api/inventario/imagenes/${uploaded.id}`, {
      method: "DELETE",
    });
    expect(delRes.status).toBe(200);
    expect(existsSync(diskPath)).toBe(false);
  });

  it("POST /api/inventario/imagenes rejects unsupported MIME type and > 10MB files", async () => {
    const badForm = new FormData();
    badForm.append(
      "archivo",
      new File([new Uint8Array([1, 2, 3])], "doc.pdf", { type: "application/pdf" })
    );
    const badRes = await app.request("/api/inventario/imagenes", {
      method: "POST",
      body: badForm,
    });
    expect(badRes.status).toBe(400);

    const bigForm = new FormData();
    const oversized = new Uint8Array(10 * 1024 * 1024 + 1);
    bigForm.append("archivo", new File([oversized], "huge.jpg", { type: "image/jpeg" }));
    const bigRes = await app.request("/api/inventario/imagenes", {
      method: "POST",
      body: bigForm,
    });
    expect(bigRes.status).toBe(400);
  });

  it("POST /api/inventario/productos enforces >= 1 and <= 5 images per Variación for physical products", async () => {
    const catRes = await app.request("/api/inventario/categorias", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nombre: `Cat ImgVal ${Date.now()}` }),
    });
    const cat = await catRes.json();

    // Missing image on simple physical product -> 400
    const noImgRes = await app.request("/api/inventario/productos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        categoriaId: cat.id,
        nombre: "Funda Sin Foto",
        esServicio: 0,
        codigo: `SKU-NOIMG-${Date.now()}`,
        precioBase: 100,
        stock: 5,
      }),
    });
    expect(noImgRes.status).toBe(400);

    // Multi-variation where second variation lacks image -> 400
    const img1 = await uploadTestImage("v1.webp");
    const partialRes = await app.request("/api/inventario/productos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        categoriaId: cat.id,
        nombre: "Funda Parcial",
        esServicio: 0,
        variaciones: [
          { nombre: "Negra", codigo: `SKU-P1-${Date.now()}`, precioBase: 100, stock: 2, imagenIds: [img1.id] },
          { nombre: "Roja", codigo: `SKU-P2-${Date.now()}`, precioBase: 100, stock: 2, imagenIds: [] },
        ],
      }),
    });
    expect(partialRes.status).toBe(400);

    // > 5 images -> 400
    const sixIds = [1, 2, 3, 4, 5, 6];
    const tooManyRes = await app.request("/api/inventario/productos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        categoriaId: cat.id,
        nombre: "Funda 6 Fotos",
        esServicio: 0,
        codigo: `SKU-6IMG-${Date.now()}`,
        precioBase: 100,
        stock: 2,
        imagenIds: sixIds,
      }),
    });
    expect(tooManyRes.status).toBe(400);
  });

  it("POST /api/inventario/productos rejects non-existent or already-linked imagenIds and preserves orden", async () => {
    const catRes = await app.request("/api/inventario/categorias", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nombre: `Cat ImgLink ${Date.now()}` }),
    });
    const cat = await catRes.json();

    const nonExistentRes = await app.request("/api/inventario/productos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        categoriaId: cat.id,
        nombre: "Foto Inexistente",
        esServicio: 0,
        codigo: `SKU-BADIMG-${Date.now()}`,
        precioBase: 100,
        stock: 1,
        imagenIds: [9999999],
      }),
    });
    expect(nonExistentRes.status).toBe(400);

    const imgA = await uploadTestImage("a.webp");
    const imgB = await uploadTestImage("b.webp");
    const sku = `SKU-ORD-${Date.now()}`;
    const okRes = await app.request("/api/inventario/productos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        categoriaId: cat.id,
        nombre: "Cargador 20W",
        esServicio: 0,
        codigo: sku,
        precioBase: 350,
        stock: 10,
        // imgB is portada (orden 0), imgA is second (orden 1)
        imagenIds: [imgB.id, imgA.id],
      }),
    });
    expect(okRes.status).toBe(201);
    const prod = await okRes.json();
    expect(prod.variaciones[0].imagenes.map((i: { id: number }) => i.id)).toEqual([imgB.id, imgA.id]);
    expect(prod.variaciones[0].imagenes.map((i: { orden: number }) => i.orden)).toEqual([0, 1]);

    // GET /productos/:id, GET /productos, GET /variaciones include ordered imagenes
    const getRes = await app.request(`/api/inventario/productos/${prod.id}`);
    expect(getRes.status).toBe(200);
    const fetched = await getRes.json();
    expect(fetched.variaciones[0].imagenes.map((i: { id: number }) => i.id)).toEqual([imgB.id, imgA.id]);

    const listRes = await app.request(`/api/inventario/productos?q=${sku}`);
    expect(listRes.status).toBe(200);
    const listed = await listRes.json();
    expect(listed[0].variaciones[0].imagenes.map((i: { id: number }) => i.id)).toEqual([imgB.id, imgA.id]);

    const varRes = await app.request(`/api/inventario/variaciones?codigo=${sku}`);
    expect(varRes.status).toBe(200);
    const vars = await varRes.json();
    expect(vars[0].imagenes.map((i: { id: number }) => i.id)).toEqual([imgB.id, imgA.id]);

    // Reusing imgB on another product is rejected
    const reuseRes = await app.request("/api/inventario/productos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        categoriaId: cat.id,
        nombre: "Reuso Foto",
        esServicio: 0,
        codigo: `SKU-REUSE-${Date.now()}`,
        precioBase: 100,
        stock: 1,
        imagenIds: [imgB.id],
      }),
    });
    expect(reuseRes.status).toBe(409);

    // Deleting one of 2 images succeeds; deleting the last remaining image of active physical variation is rejected
    const delOneRes = await app.request(`/api/inventario/imagenes/${imgA.id}`, { method: "DELETE" });
    expect(delOneRes.status).toBe(200);

    const delLastRes = await app.request(`/api/inventario/imagenes/${imgB.id}`, { method: "DELETE" });
    expect(delLastRes.status).toBe(400);
  });
});

describe("Inventario Module - Edición de Fotos, Portada y Ciclo de Vida en Disco (Ticket 02)", () => {
  it("PUT /api/inventario/productos/:id updates portada order, links new images, and deletes removed files from disk", async () => {
    const catRes = await app.request("/api/inventario/categorias", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nombre: `Cat EditImg ${Date.now()}` }),
    });
    const cat = await catRes.json();

    const img1 = await uploadTestImage("orig-1.webp");
    const img2 = await uploadTestImage("orig-2.webp");
    const img1Path = join(tempUploadsDir, "productos", img1.url.replace("/uploads/productos/", ""));
    const img2Path = join(tempUploadsDir, "productos", img2.url.replace("/uploads/productos/", ""));

    const createRes = await app.request("/api/inventario/productos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        categoriaId: cat.id,
        nombre: "Funda MagSafe",
        esServicio: 0,
        codigo: `SKU-EDITIMG-${Date.now()}`,
        precioBase: 250,
        stock: 6,
        imagenIds: [img1.id, img2.id],
      }),
    });
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    const varId = created.variaciones[0].id;

    const img3 = await uploadTestImage("new-portada.webp");
    const img3Path = join(tempUploadsDir, "productos", img3.url.replace("/uploads/productos/", ""));

    // Replace img1 with img3 and make img3 portada (index 0)
    const updateRes = await app.request(`/api/inventario/productos/${created.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        variaciones: [
          {
            id: varId,
            nombre: "Estándar",
            codigo: created.variaciones[0].codigo,
            precioBase: 260,
            stock: 6,
            imagenIds: [img3.id, img2.id],
          },
        ],
      }),
    });
    expect(updateRes.status).toBe(200);
    const updated = await updateRes.json();
    expect(updated.variaciones[0].imagenes.map((i: { id: number }) => i.id)).toEqual([
      img3.id,
      img2.id,
    ]);
    expect(updated.variaciones[0].imagenes.map((i: { orden: number }) => i.orden)).toEqual([0, 1]);

    // img1 removed from DB and disk; img2 and img3 remain on disk
    expect(existsSync(img1Path)).toBe(false);
    expect(existsSync(img2Path)).toBe(true);
    expect(existsSync(img3Path)).toBe(true);

    const checkDeleted = await app.request(`/api/inventario/imagenes/${img1.id}`, {
      method: "DELETE",
    });
    expect(checkDeleted.status).toBe(404);
  });

  it("PUT /api/inventario/productos/:id enforces >= 1 photo on legacy/Servicio->Físico and allows 0..5 on Físico->Servicio", async () => {
    const catRes = await app.request("/api/inventario/categorias", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nombre: `Cat Trans ${Date.now()}` }),
    });
    const cat = await catRes.json();

    // Create a Servicio without photos
    const srvRes = await app.request("/api/inventario/productos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        categoriaId: cat.id,
        nombre: "Instalación Cristal",
        esServicio: 1,
        codigo: `SRV-TRANS-${Date.now()}`,
        precioBase: 100,
      }),
    });
    expect(srvRes.status).toBe(201);
    const srv = await srvRes.json();
    const varId = srv.variaciones[0].id;

    // Convert Servicio -> Físico without photos -> 400
    const failConvert = await app.request(`/api/inventario/productos/${srv.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        esServicio: 0,
        variaciones: [
          {
            id: varId,
            nombre: "Estándar",
            codigo: srv.variaciones[0].codigo,
            precioBase: 100,
            stock: 10,
            imagenIds: [],
          },
        ],
      }),
    });
    expect(failConvert.status).toBe(400);

    // Convert Servicio -> Físico with 1 photo -> 200
    const img = await uploadTestImage("cristal.webp");
    const imgPath = join(tempUploadsDir, "productos", img.url.replace("/uploads/productos/", ""));
    const okConvert = await app.request(`/api/inventario/productos/${srv.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        esServicio: 0,
        variaciones: [
          {
            id: varId,
            nombre: "Estándar",
            codigo: srv.variaciones[0].codigo,
            precioBase: 100,
            stock: 10,
            imagenIds: [img.id],
          },
        ],
      }),
    });
    expect(okConvert.status).toBe(200);
    const asPhysical = await okConvert.json();
    expect(asPhysical.esServicio).toBe(0);
    expect(asPhysical.variaciones[0].imagenes).toHaveLength(1);
    expect(existsSync(imgPath)).toBe(true);

    // Convert back Físico -> Servicio removing photo -> 200 and deletes disk file
    const backToSrv = await app.request(`/api/inventario/productos/${srv.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        esServicio: 1,
        variaciones: [
          {
            id: varId,
            nombre: "Servicio Estándar",
            codigo: srv.variaciones[0].codigo,
            precioBase: 100,
            stock: 0,
            imagenIds: [],
          },
        ],
      }),
    });
    expect(backToSrv.status).toBe(200);
    const asSrvAgain = await backToSrv.json();
    expect(asSrvAgain.esServicio).toBe(1);
    expect(asSrvAgain.variaciones[0].imagenes).toHaveLength(0);
    expect(existsSync(imgPath)).toBe(false);
  });

  it("PUT /api/inventario/productos/:id rejects foreign imagenIds and deletes disk files of removed Variación", async () => {
    const catRes = await app.request("/api/inventario/categorias", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nombre: `Cat Foreign ${Date.now()}` }),
    });
    const cat = await catRes.json();

    const imgOther = await uploadTestImage("other-prod.webp");
    const otherProdRes = await app.request("/api/inventario/productos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        categoriaId: cat.id,
        nombre: "Otro Producto",
        esServicio: 0,
        codigo: `SKU-OTHER-${Date.now()}`,
        precioBase: 50,
        stock: 2,
        imagenIds: [imgOther.id],
      }),
    });
    expect(otherProdRes.status).toBe(201);

    const imgV1 = await uploadTestImage("v1-keep.webp");
    const imgV2 = await uploadTestImage("v2-drop.webp");
    const imgV2Path = join(tempUploadsDir, "productos", imgV2.url.replace("/uploads/productos/", ""));

    const multiRes = await app.request("/api/inventario/productos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        categoriaId: cat.id,
        nombre: "Funda Multi",
        esServicio: 0,
        variaciones: [
          {
            nombre: "Negra",
            codigo: `SKU-MV1-${Date.now()}`,
            precioBase: 100,
            stock: 3,
            imagenIds: [imgV1.id],
          },
          {
            nombre: "Azul",
            codigo: `SKU-MV2-${Date.now()}`,
            precioBase: 100,
            stock: 3,
            imagenIds: [imgV2.id],
          },
        ],
      }),
    });
    expect(multiRes.status).toBe(201);
    const multi = await multiRes.json();
    const v1 = multi.variaciones[0];

    // Reject foreign imagenId (409)
    const foreignRes = await app.request(`/api/inventario/productos/${multi.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        variaciones: [
          {
            id: v1.id,
            nombre: v1.nombre,
            codigo: v1.codigo,
            precioBase: v1.precioBase,
            stock: v1.stock,
            imagenIds: [imgOther.id],
          },
        ],
      }),
    });
    expect(foreignRes.status).toBe(409);
    // imgV2 must NOT have been deleted when validation failed
    expect(existsSync(imgV2Path)).toBe(true);

    // Reject non-existent imagenId (400)
    const missingRes = await app.request(`/api/inventario/productos/${multi.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        variaciones: [
          {
            id: v1.id,
            nombre: v1.nombre,
            codigo: v1.codigo,
            precioBase: v1.precioBase,
            stock: v1.stock,
            imagenIds: [9999998],
          },
        ],
      }),
    });
    expect(missingRes.status).toBe(400);

    // Remove V2 without sales -> deletes V2's image from disk
    const dropV2Res = await app.request(`/api/inventario/productos/${multi.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        variaciones: [
          {
            id: v1.id,
            nombre: v1.nombre,
            codigo: v1.codigo,
            precioBase: v1.precioBase,
            stock: v1.stock,
            imagenIds: [imgV1.id],
          },
        ],
      }),
    });
    expect(dropV2Res.status).toBe(200);
    expect(existsSync(imgV2Path)).toBe(false);
  });

  it("DELETE /api/inventario/productos/:id preserves files on archive (and reactivar returns them) vs removes files on hard-delete", async () => {
    const catRes = await app.request("/api/inventario/categorias", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nombre: `Cat Lifecycle ${Date.now()}` }),
    });
    const cat = await catRes.json();

    // 1. Archive with sales preserves disk file & reactivar returns it
    const imgArch = await uploadTestImage("arch-keep.webp");
    const imgArchPath = join(
      tempUploadsDir,
      "productos",
      imgArch.url.replace("/uploads/productos/", "")
    );
    const prodArchRes = await app.request("/api/inventario/productos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        categoriaId: cat.id,
        nombre: "Producto Con Venta Foto",
        esServicio: 0,
        codigo: `SKU-ARCHF-${Date.now()}`,
        precioBase: 120,
        stock: 5,
        imagenIds: [imgArch.id],
      }),
    });
    const prodArch = await prodArchRes.json();
    const archVarId = prodArch.variaciones[0].id;

    const [venta] = await db
      .insert(Venta)
      .values({ usuarioId: 1, total: 120, metodoPago: "EFECTIVO" })
      .returning();
    await db.insert(VentaDetalle).values({
      ventaId: venta.id,
      variacionId: archVarId,
      cantidad: 1,
      precioUnit: 120,
      subtotal: 120,
    });

    const archDelRes = await app.request(`/api/inventario/productos/${prodArch.id}`, {
      method: "DELETE",
    });
    expect(archDelRes.status).toBe(200);
    const archDel = await archDelRes.json();
    expect(archDel.archivado).toBe(true);
    expect(archDel.eliminado).toBe(false);
    expect(existsSync(imgArchPath)).toBe(true);

    const reactRes = await app.request(`/api/inventario/productos/${prodArch.id}/reactivar`, {
      method: "PATCH",
    });
    expect(reactRes.status).toBe(200);
    const reactivated = await reactRes.json();
    expect(reactivated.activo).toBe(1);
    expect(reactivated.variaciones[0].imagenes.map((i: { id: number }) => i.id)).toEqual([
      imgArch.id,
    ]);

    // 2. Hard-delete without sales removes all VariacionImagen rows and disk files
    const imgHard1 = await uploadTestImage("hard-1.webp");
    const imgHard2 = await uploadTestImage("hard-2.webp");
    const hard1Path = join(
      tempUploadsDir,
      "productos",
      imgHard1.url.replace("/uploads/productos/", "")
    );
    const hard2Path = join(
      tempUploadsDir,
      "productos",
      imgHard2.url.replace("/uploads/productos/", "")
    );
    expect(existsSync(hard1Path)).toBe(true);
    expect(existsSync(hard2Path)).toBe(true);

    const prodHardRes = await app.request("/api/inventario/productos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        categoriaId: cat.id,
        nombre: "Producto Hard Delete Fotos",
        esServicio: 0,
        variaciones: [
          {
            nombre: "V1",
            codigo: `SKU-HD1-${Date.now()}`,
            precioBase: 50,
            stock: 2,
            imagenIds: [imgHard1.id],
          },
          {
            nombre: "V2",
            codigo: `SKU-HD2-${Date.now()}`,
            precioBase: 60,
            stock: 2,
            imagenIds: [imgHard2.id],
          },
        ],
      }),
    });
    const prodHard = await prodHardRes.json();

    const hardDelRes = await app.request(`/api/inventario/productos/${prodHard.id}`, {
      method: "DELETE",
    });
    expect(hardDelRes.status).toBe(200);
    const hardDel = await hardDelRes.json();
    expect(hardDel.eliminado).toBe(true);
    expect(hardDel.archivado).toBe(false);
    expect(existsSync(hard1Path)).toBe(false);
    expect(existsSync(hard2Path)).toBe(false);

    const checkImgGone = await app.request(`/api/inventario/imagenes/${imgHard1.id}`, {
      method: "DELETE",
    });
    expect(checkImgGone.status).toBe(404);
  });
});
