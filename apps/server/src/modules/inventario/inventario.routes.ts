import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import {
  addVariacionSchema,
  createCategoriaSchema,
  createProductoSchema,
  imagenIdParamSchema,
  productoIdParamSchema,
  searchCategoriasQuerySchema,
  searchProductosQuerySchema,
  searchVariacionesQuerySchema,
  updateProductoSchema,
  updateStockSchema,
  variacionIdParamSchema,
} from "@ticketflow/shared";
import { BadRequestError } from "../../lib/errors.ts";
import { throwOnValidationError } from "../../lib/validate.ts";
import { inventarioService } from "./inventario.service.ts";

export const inventarioRoutes = new Hono();

// --- Categorías ---
inventarioRoutes.get(
  "/categorias",
  zValidator("query", searchCategoriasQuerySchema, throwOnValidationError),
  async (c) => {
    const query = c.req.valid("query");
    const categorias = await inventarioService.listCategorias(query);
    return c.json(categorias);
  }
);

inventarioRoutes.post(
  "/categorias",
  zValidator("json", createCategoriaSchema, throwOnValidationError),
  async (c) => {
    const body = c.req.valid("json");
    const categoria = await inventarioService.createCategoria(body);
    return c.json(categoria, 201);
  }
);

// --- Productos ---
inventarioRoutes.get(
  "/productos",
  zValidator("query", searchProductosQuerySchema, throwOnValidationError),
  async (c) => {
    const query = c.req.valid("query");
    const productos = await inventarioService.listProductos(query);
    return c.json(productos);
  }
);

inventarioRoutes.get(
  "/productos/:id",
  zValidator("param", productoIdParamSchema, throwOnValidationError),
  async (c) => {
    const { id } = c.req.valid("param");
    const producto = await inventarioService.getProductoById(id);
    return c.json(producto);
  }
);

inventarioRoutes.post(
  "/productos",
  zValidator("json", createProductoSchema, throwOnValidationError),
  async (c) => {
    const body = c.req.valid("json");
    const producto = await inventarioService.createProducto(body);
    return c.json(producto, 201);
  }
);

inventarioRoutes.put(
  "/productos/:id",
  zValidator("param", productoIdParamSchema, throwOnValidationError),
  zValidator("json", updateProductoSchema, throwOnValidationError),
  async (c) => {
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const updated = await inventarioService.updateProducto(id, body);
    return c.json(updated);
  }
);

inventarioRoutes.delete(
  "/productos/:id",
  zValidator("param", productoIdParamSchema, throwOnValidationError),
  async (c) => {
    const { id } = c.req.valid("param");
    const result = await inventarioService.deleteProducto(id);
    return c.json(result);
  }
);

inventarioRoutes.patch(
  "/productos/:id/reactivar",
  zValidator("param", productoIdParamSchema, throwOnValidationError),
  async (c) => {
    const { id } = c.req.valid("param");
    const reactivado = await inventarioService.reactivarProducto(id);
    return c.json(reactivado);
  }
);

// --- Variaciones ---
inventarioRoutes.get(
  "/variaciones",
  zValidator("query", searchVariacionesQuerySchema, throwOnValidationError),
  async (c) => {
    const query = c.req.valid("query");
    const variaciones = await inventarioService.listVariaciones(query);
    return c.json(variaciones);
  }
);

inventarioRoutes.post(
  "/productos/:id/variaciones",
  zValidator("param", productoIdParamSchema, throwOnValidationError),
  zValidator("json", addVariacionSchema, throwOnValidationError),
  async (c) => {
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const variacion = await inventarioService.addVariacion(id, body);
    return c.json(variacion, 201);
  }
);

inventarioRoutes.patch(
  "/variaciones/:id/stock",
  zValidator("param", variacionIdParamSchema, throwOnValidationError),
  zValidator("json", updateStockSchema, throwOnValidationError),
  async (c) => {
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const updated = await inventarioService.updateStock(id, body.stock);
    return c.json(updated);
  }
);

// --- Imágenes de Catálogo ---
inventarioRoutes.post("/imagenes", async (c) => {
  const body = await c.req.parseBody().catch(() => null);
  const rawFile = body?.archivo ?? body?.file ?? body?.foto;

  if (!rawFile || !(rawFile instanceof File)) {
    throw new BadRequestError("No se proporcionó un archivo válido en el campo 'archivo'");
  }

  const imagen = await inventarioService.uploadImagen(rawFile);
  return c.json(imagen, 201);
});

inventarioRoutes.delete(
  "/imagenes/:id",
  zValidator("param", imagenIdParamSchema, throwOnValidationError),
  async (c) => {
    const { id } = c.req.valid("param");
    const result = await inventarioService.deleteImagen(id);
    return c.json(result);
  }
);
