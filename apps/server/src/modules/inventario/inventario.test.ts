import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { Producto, Venta, VentaDetalle, db } from "@ticketflow/db";
import { registerErrorHandler } from "../../app.ts";
import { inventarioRoutes } from "./inventario.routes.ts";

const app = registerErrorHandler(new Hono());
app.route("/api/inventario", inventarioRoutes);

let tempUploadsDir = "";
let prevUploadsDir: string | undefined;

beforeAll(() => {
  prevUploadsDir = process.env.UPLOADS_DIR;
  tempUploadsDir = mkdtempSync(join(tmpdir(), "ticketflow-inv-test-"));
  process.env.UPLOADS_DIR = tempUploadsDir;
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
