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
import { createInventarioService, type InventarioServiceOptions } from "./inventario.service.ts";

export function createInventarioRoutes(options: InventarioServiceOptions = {}) {
  const routes = new Hono();
  const service = createInventarioService(options);

  // --- Categorías ---
  routes.get(
    "/categorias",
    zValidator("query", searchCategoriasQuerySchema, throwOnValidationError),
    async (c) => {
      const query = c.req.valid("query");
      const categorias = await service.listCategorias(query);
      return c.json(categorias);
    }
  );

  routes.post(
    "/categorias",
    zValidator("json", createCategoriaSchema, throwOnValidationError),
    async (c) => {
      const body = c.req.valid("json");
      const categoria = await service.createCategoria(body);
      return c.json(categoria, 201);
    }
  );

  // --- Productos ---
  routes.get(
    "/productos",
    zValidator("query", searchProductosQuerySchema, throwOnValidationError),
    async (c) => {
      const query = c.req.valid("query");
      const productos = await service.listProductos(query);
      return c.json(productos);
    }
  );

  routes.get(
    "/productos/:id",
    zValidator("param", productoIdParamSchema, throwOnValidationError),
    async (c) => {
      const { id } = c.req.valid("param");
      const producto = await service.getProductoById(id);
      return c.json(producto);
    }
  );

  routes.post(
    "/productos",
    zValidator("json", createProductoSchema, throwOnValidationError),
    async (c) => {
      const body = c.req.valid("json");
      const producto = await service.createProducto(body);
      return c.json(producto, 201);
    }
  );

  routes.put(
    "/productos/:id",
    zValidator("param", productoIdParamSchema, throwOnValidationError),
    zValidator("json", updateProductoSchema, throwOnValidationError),
    async (c) => {
      const { id } = c.req.valid("param");
      const body = c.req.valid("json");
      const updated = await service.updateProducto(id, body);
      return c.json(updated);
    }
  );

  routes.delete(
    "/productos/:id",
    zValidator("param", productoIdParamSchema, throwOnValidationError),
    async (c) => {
      const { id } = c.req.valid("param");
      const result = await service.deleteProducto(id);
      return c.json(result);
    }
  );

  routes.patch(
    "/productos/:id/reactivar",
    zValidator("param", productoIdParamSchema, throwOnValidationError),
    async (c) => {
      const { id } = c.req.valid("param");
      const reactivado = await service.reactivarProducto(id);
      return c.json(reactivado);
    }
  );

  // --- Variaciones ---
  routes.get(
    "/variaciones",
    zValidator("query", searchVariacionesQuerySchema, throwOnValidationError),
    async (c) => {
      const query = c.req.valid("query");
      const variaciones = await service.listVariaciones(query);
      return c.json(variaciones);
    }
  );

  routes.post(
    "/productos/:id/variaciones",
    zValidator("param", productoIdParamSchema, throwOnValidationError),
    zValidator("json", addVariacionSchema, throwOnValidationError),
    async (c) => {
      const { id } = c.req.valid("param");
      const body = c.req.valid("json");
      const variacion = await service.addVariacion(id, body);
      return c.json(variacion, 201);
    }
  );

  routes.patch(
    "/variaciones/:id/stock",
    zValidator("param", variacionIdParamSchema, throwOnValidationError),
    zValidator("json", updateStockSchema, throwOnValidationError),
    async (c) => {
      const { id } = c.req.valid("param");
      const body = c.req.valid("json");
      const updated = await service.updateStock(id, body.stock);
      return c.json(updated);
    }
  );

  // --- Imágenes de Catálogo ---
  routes.post("/imagenes", async (c) => {
    const body = await c.req.parseBody().catch(() => null);
    const rawFile = body?.archivo ?? body?.file ?? body?.foto;

    if (!rawFile || !(rawFile instanceof File)) {
      throw new BadRequestError("No se proporcionó un archivo válido en el campo 'archivo'");
    }

    const imagen = await service.uploadImagen(rawFile);
    return c.json(imagen, 201);
  });

  routes.delete(
    "/imagenes/:id",
    zValidator("param", imagenIdParamSchema, throwOnValidationError),
    async (c) => {
      const { id } = c.req.valid("param");
      const result = await service.deleteImagen(id);
      return c.json(result);
    }
  );

  return routes;
}

export const inventarioRoutes = createInventarioRoutes();
