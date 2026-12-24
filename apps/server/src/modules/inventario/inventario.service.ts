import { mkdir, unlink, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { eq, inArray } from "drizzle-orm";
import {
  Categoria,
  Producto,
  Variacion,
  VariacionImagen,
  VentaDetalle,
  db,
  resolveUploadsDir,
} from "@ticketflow/db";
import {
  ALLOWED_PRODUCTO_IMAGE_MIME_TYPES,
  PRODUCTO_IMAGEN_LIMITS,
  type AddVariacionParsed,
  type CreateCategoriaParsed,
  type CreateProductoParsed,
  type SearchCategoriasQuery,
  type SearchProductosQuery,
  type UpdateProductoParsed,
} from "@ticketflow/shared";
import { BadRequestError, ConflictError, NotFoundError } from "../../lib/errors.ts";

function getProductosUploadsDir(): string {
  return join(resolveUploadsDir(process.env.UPLOADS_DIR), "productos");
}

function normalizeMimeType(rawMime: string): string {
  return rawMime.split(";")[0]?.trim().toLowerCase() ?? "";
}

function sortImagenes<T extends { orden: number; id: number }>(imagenes: T[] | undefined): T[] {
  if (!imagenes || imagenes.length === 0) return [];
  return [...imagenes].sort((a, b) => a.orden - b.orden || a.id - b.id);
}

async function validateVariacionesImagenes(
  variaciones: Array<{ imagenIds: number[] }>,
  esServicio: number,
  allowedExistingVarIds: Set<number> = new Set()
): Promise<void> {
  const allIds: number[] = [];
  for (const v of variaciones) {
    if (esServicio === 0 && v.imagenIds.length < 1) {
      throw new BadRequestError(
        "Cada variación de un producto físico requiere al menos 1 fotografía."
      );
    }
    if (v.imagenIds.length > PRODUCTO_IMAGEN_LIMITS.MAX_IMAGES_PER_VARIACION) {
      throw new BadRequestError(
        `Máximo ${PRODUCTO_IMAGEN_LIMITS.MAX_IMAGES_PER_VARIACION} fotografías por variación.`
      );
    }
    if (new Set(v.imagenIds).size !== v.imagenIds.length) {
      throw new BadRequestError("No se permiten fotografías duplicadas en la misma variación.");
    }
    allIds.push(...v.imagenIds);
  }

  if (allIds.length === 0) return;

  if (new Set(allIds).size !== allIds.length) {
    throw new BadRequestError(
      "Una misma fotografía no puede asignarse a múltiples variaciones a la vez."
    );
  }

  const rows = await db
    .select()
    .from(VariacionImagen)
    .where(inArray(VariacionImagen.id, allIds));

  if (rows.length !== allIds.length) {
    throw new BadRequestError("Una o más fotografías seleccionadas no existen.");
  }

  const alreadyLinked = rows.find(
    (r) => r.variacionId !== null && !allowedExistingVarIds.has(r.variacionId)
  );
  if (alreadyLinked) {
    throw new ConflictError(
      `La fotografía ${alreadyLinked.id} ya pertenece a otra variación.`
    );
  }
}

async function syncVariacionImagenes(
  variacionId: number,
  imagenIds: number[]
): Promise<void> {
  for (const [orden, imagenId] of imagenIds.entries()) {
    await db
      .update(VariacionImagen)
      .set({ variacionId, orden })
      .where(eq(VariacionImagen.id, imagenId));
  }
}

async function removeDiskFileIfPresent(url: string): Promise<void> {
  const filename = basename(url);
  if (!filename) return;
  const filePath = join(getProductosUploadsDir(), filename);
  await unlink(filePath).catch(() => undefined);
}

export const inventarioService = {
  // --- Categorías ---
  async listCategorias(query: SearchCategoriasQuery = {}) {
    const categorias = await db.query.Categoria.findMany({
      with: { productos: true },
    });
    if (!query.q) {
      return categorias;
    }
    const lowerQ = query.q.toLowerCase();
    return categorias.filter((c) => c.nombre.toLowerCase().includes(lowerQ));
  },

  async createCategoria(input: CreateCategoriaParsed) {
    const nombre = input.nombre.trim();
    const [existing] = await db
      .select()
      .from(Categoria)
      .where(eq(Categoria.nombre, nombre))
      .limit(1);
    if (existing) {
      throw new ConflictError("La categoría ya existe", { categoriaId: existing.id });
    }

    const [created] = await db
      .insert(Categoria)
      .values({ nombre })
      .returning();

    return created;
  },

  // --- Productos ---
  async listProductos(query: SearchProductosQuery = {}) {
    const { esServicio, categoriaId, q } = query;

    const productos = await db.query.Producto.findMany({
      with: {
        categoria: true,
        variaciones: {
          with: {
            imagenes: true,
          },
        },
      },
    });

    let filtered = productos;

    if (esServicio !== undefined) {
      filtered = filtered.filter((p) => p.esServicio === esServicio);
    }

    if (categoriaId !== undefined) {
      filtered = filtered.filter((p) => p.categoriaId === categoriaId);
    }

    if (query.activo === "0") {
      filtered = filtered.filter((p) => p.activo === 0);
    } else if (query.activo === "ALL") {
      // incluir todos sin filtrar
    } else {
      // default: activo === 1
      filtered = filtered.filter((p) => p.activo === 1);
    }

    if (q) {
      const lowerQ = q.toLowerCase();
      filtered = filtered.filter(
        (p) =>
          p.nombre.toLowerCase().includes(lowerQ) ||
          (p.descripcion && p.descripcion.toLowerCase().includes(lowerQ)) ||
          p.variaciones.some(
            (v) =>
              v.codigo.toLowerCase().includes(lowerQ) ||
              v.nombre.toLowerCase().includes(lowerQ)
          )
      );
    }

    return filtered.map((p) => ({
      ...p,
      variaciones: p.variaciones.map((v) => ({
        ...v,
        imagenes: sortImagenes(v.imagenes),
      })),
    }));
  },

  async getProductoById(id: number) {
    const producto = await db.query.Producto.findFirst({
      where: { id },
      with: {
        categoria: true,
        variaciones: {
          with: {
            imagenes: true,
          },
        },
      },
    });

    if (!producto) {
      throw new NotFoundError(`Producto con ID ${id} no encontrado`);
    }

    return {
      ...producto,
      variaciones: producto.variaciones.map((v) => ({
        ...v,
        imagenes: sortImagenes(v.imagenes),
      })),
    };
  },

  async createProducto(input: CreateProductoParsed) {
    const [cat] = await db
      .select()
      .from(Categoria)
      .where(eq(Categoria.id, input.categoriaId))
      .limit(1);
    if (!cat) {
      throw new NotFoundError("Categoría no encontrada");
    }

    const esServicio = input.esServicio ? 1 : 0;

    // Normalizar lista de variaciones
    let variacionesInput: Array<{
      codigo: string;
      nombre: string;
      precioBase: number;
      stock: number;
      imagenIds: number[];
    }>;

    if (Array.isArray(input.variaciones) && input.variaciones.length > 0) {
      const codes = input.variaciones.map((v) => v.codigo.trim().toUpperCase());
      const uniqueCodes = new Set(codes);
      if (uniqueCodes.size !== codes.length) {
        throw new ConflictError("No se permiten códigos SKU duplicados en las variaciones");
      }

      for (const codigo of codes) {
        const [existing] = await db
          .select({ id: Variacion.id })
          .from(Variacion)
          .where(eq(Variacion.codigo, codigo))
          .limit(1);
        if (existing) {
          throw new ConflictError(`El código SKU '${codigo}' ya está registrado`);
        }
      }

      variacionesInput = input.variaciones.map((v) => ({
        codigo: v.codigo.trim().toUpperCase(),
        nombre: v.nombre.trim() || (esServicio ? "Servicio Estándar" : "Estándar"),
        precioBase: Number(v.precioBase ?? 0),
        stock: esServicio ? 0 : Math.max(0, Math.floor(v.stock ?? 0)),
        imagenIds: v.imagenIds ?? [],
      }));
    } else {
      const codigo = (input.codigo?.trim() || `SKU-${Date.now()}`).toUpperCase();
      const [existing] = await db
        .select({ id: Variacion.id })
        .from(Variacion)
        .where(eq(Variacion.codigo, codigo))
        .limit(1);
      if (existing) {
        throw new ConflictError(`El código SKU '${codigo}' ya está registrado`);
      }

      variacionesInput = [
        {
          codigo,
          nombre: input.nombreVariacion?.trim() || (esServicio ? "Servicio Estándar" : "Estándar"),
          precioBase: Number(input.precioBase ?? 0),
          stock: esServicio ? 0 : Math.max(0, Math.floor(input.stock ?? 0)),
          imagenIds: input.imagenIds ?? [],
        },
      ];
    }

    await validateVariacionesImagenes(variacionesInput, esServicio);

    const [producto] = await db
      .insert(Producto)
      .values({
        categoriaId: input.categoriaId,
        nombre: input.nombre.trim(),
        descripcion: input.descripcion ? input.descripcion.trim() : null,
        esServicio,
      })
      .returning();

    const variacionesCreadas = [];
    for (const v of variacionesInput) {
      const [varCreada] = await db
        .insert(Variacion)
        .values({
          productoId: producto.id,
          codigo: v.codigo,
          nombre: v.nombre,
          precioBase: v.precioBase,
          stock: v.stock,
        })
        .returning();

      const imagenesVinculadas = [];
      for (const [orden, imagenId] of v.imagenIds.entries()) {
        const [updatedImg] = await db
          .update(VariacionImagen)
          .set({ variacionId: varCreada.id, orden })
          .where(eq(VariacionImagen.id, imagenId))
          .returning();
        if (updatedImg) {
          imagenesVinculadas.push(updatedImg);
        }
      }

      variacionesCreadas.push({
        ...varCreada,
        imagenes: sortImagenes(imagenesVinculadas),
      });
    }

    return {
      ...producto,
      categoria: cat,
      variaciones: variacionesCreadas,
    };
  },

  async updateProducto(id: number, input: UpdateProductoParsed) {
    const existing = await db.query.Producto.findFirst({
      where: { id },
      with: {
        categoria: true,
        variaciones: {
          with: {
            imagenes: true,
          },
        },
      },
    });

    if (!existing) {
      throw new NotFoundError(`Producto con ID ${id} no encontrado`);
    }

    if (input.categoriaId !== undefined && input.categoriaId !== existing.categoriaId) {
      const [cat] = await db
        .select({ id: Categoria.id })
        .from(Categoria)
        .where(eq(Categoria.id, input.categoriaId))
        .limit(1);
      if (!cat) {
        throw new NotFoundError("Categoría no encontrada");
      }
    }

    const esServicio = input.esServicio !== undefined ? input.esServicio : existing.esServicio;
    const existingVarMap = new Map(existing.variaciones.map((v) => [v.id, v]));
    const existingVarIds = new Set(existing.variaciones.map((v) => v.id));

    // Preparar y validar variaciones e imágenes antes de mutar BD o disco
    if (Array.isArray(input.variaciones) && input.variaciones.length > 0) {
      const inputCodes = input.variaciones.map((v) => v.codigo.trim().toUpperCase());
      if (new Set(inputCodes).size !== inputCodes.length) {
        throw new ConflictError("No se permiten códigos SKU duplicados en las variaciones");
      }

      for (const v of input.variaciones) {
        if (v.id !== undefined && !existingVarIds.has(v.id)) {
          throw new BadRequestError(`La variación ${v.id} no pertenece al producto ${id}`);
        }
        const codigo = v.codigo.trim().toUpperCase();
        const [existingCode] = await db
          .select()
          .from(Variacion)
          .where(eq(Variacion.codigo, codigo))
          .limit(1);
        if (existingCode && existingCode.productoId !== id) {
          throw new ConflictError(`El código SKU '${codigo}' ya pertenece a otro producto`);
        }
      }

      const inputVarIds = new Set(
        input.variaciones.map((v) => v.id).filter((vid): vid is number => vid !== undefined)
      );

      for (const currentVar of existing.variaciones) {
        if (!inputVarIds.has(currentVar.id)) {
          const ventas = await db
            .select({ id: VentaDetalle.id })
            .from(VentaDetalle)
            .where(eq(VentaDetalle.variacionId, currentVar.id))
            .limit(1);
          if (ventas.length > 0) {
            throw new ConflictError(
              `No se puede eliminar la variante '${currentVar.nombre}' (${currentVar.codigo}) porque ya tiene ventas registradas en el Punto de Venta.`
            );
          }
        }
      }

      const resolvedVariaciones = input.variaciones.map((v) => {
        const existingVar = v.id ? existingVarMap.get(v.id) : undefined;
        const imagenIds =
          v.imagenIds !== undefined
            ? v.imagenIds
            : sortImagenes(existingVar?.imagenes).map((img) => img.id);
        return {
          ...v,
          imagenIds,
        };
      });

      await validateVariacionesImagenes(resolvedVariaciones, esServicio, existingVarIds);

      // Mutaciones en BD
      const updateData: Partial<typeof Producto.$inferInsert> = {};
      if (input.nombre !== undefined) updateData.nombre = input.nombre.trim();
      if (input.descripcion !== undefined) {
        updateData.descripcion = input.descripcion ? input.descripcion.trim() : null;
      }
      if (input.categoriaId !== undefined) updateData.categoriaId = input.categoriaId;
      if (input.esServicio !== undefined) updateData.esServicio = esServicio;

      if (Object.keys(updateData).length > 0) {
        await db.update(Producto).set(updateData).where(eq(Producto.id, id));
      }

      // Primero desvinculamos/eliminamos variaciones removidas después de reasignar imágenes
      const finalImgIds = new Set(resolvedVariaciones.flatMap((v) => v.imagenIds));

      for (const v of resolvedVariaciones) {
        const codigo = v.codigo.trim().toUpperCase();
        const nombre = v.nombre.trim() || (esServicio ? "Servicio Estándar" : "Estándar");
        const precioBase = Number(v.precioBase ?? 0);
        const stock = esServicio ? 0 : Math.max(0, Math.floor(v.stock ?? 0));

        let targetVarId: number;
        if (v.id) {
          await db
            .update(Variacion)
            .set({ codigo, nombre, precioBase, stock })
            .where(eq(Variacion.id, v.id));
          targetVarId = v.id;
        } else {
          const [createdVar] = await db
            .insert(Variacion)
            .values({ productoId: id, codigo, nombre, precioBase, stock })
            .returning();
          targetVarId = createdVar.id;
        }

        await syncVariacionImagenes(targetVarId, v.imagenIds);
      }

      for (const currentVar of existing.variaciones) {
        if (!inputVarIds.has(currentVar.id)) {
          await db.delete(Variacion).where(eq(Variacion.id, currentVar.id));
        }
      }

      const removedImgs = existing.variaciones
        .flatMap((v) => v.imagenes ?? [])
        .filter((img) => !finalImgIds.has(img.id));

      if (removedImgs.length > 0) {
        await db
          .delete(VariacionImagen)
          .where(inArray(VariacionImagen.id, removedImgs.map((img) => img.id)));
        await Promise.all(removedImgs.map((img) => removeDiskFileIfPresent(img.url)));
      }
    } else {
      // Modo simple / actualización parcial sin arreglo variaciones
      const singleVar = existing.variaciones.length === 1 ? existing.variaciones[0] : undefined;
      if (singleVar && input.codigo) {
        const codigo = input.codigo.trim().toUpperCase();
        const [existingCode] = await db
          .select()
          .from(Variacion)
          .where(eq(Variacion.codigo, codigo))
          .limit(1);
        if (existingCode && existingCode.id !== singleVar.id) {
          throw new ConflictError(`El código SKU '${codigo}' ya está registrado`);
        }
      }

      const targetImageLists =
        singleVar && input.imagenIds !== undefined
          ? [{ imagenIds: input.imagenIds }]
          : existing.variaciones.map((v) => ({
              imagenIds: sortImagenes(v.imagenes).map((img) => img.id),
            }));

      await validateVariacionesImagenes(targetImageLists, esServicio, existingVarIds);

      const updateData: Partial<typeof Producto.$inferInsert> = {};
      if (input.nombre !== undefined) updateData.nombre = input.nombre.trim();
      if (input.descripcion !== undefined) {
        updateData.descripcion = input.descripcion ? input.descripcion.trim() : null;
      }
      if (input.categoriaId !== undefined) updateData.categoriaId = input.categoriaId;
      if (input.esServicio !== undefined) updateData.esServicio = esServicio;

      if (Object.keys(updateData).length > 0) {
        await db.update(Producto).set(updateData).where(eq(Producto.id, id));
      }

      if (singleVar) {
        const updateVar: Partial<typeof Variacion.$inferInsert> = {};
        if (input.codigo) updateVar.codigo = input.codigo.trim().toUpperCase();
        if (input.nombreVariacion) updateVar.nombre = input.nombreVariacion.trim();
        if (input.precioBase !== undefined) updateVar.precioBase = Number(input.precioBase);
        if (input.stock !== undefined) {
          updateVar.stock = esServicio ? 0 : Math.max(0, Math.floor(input.stock));
        }

        if (Object.keys(updateVar).length > 0) {
          await db.update(Variacion).set(updateVar).where(eq(Variacion.id, singleVar.id));
        }

        if (input.imagenIds !== undefined) {
          await syncVariacionImagenes(singleVar.id, input.imagenIds);
          const finalSet = new Set(input.imagenIds);
          const removedImgs = (singleVar.imagenes ?? []).filter((img) => !finalSet.has(img.id));
          if (removedImgs.length > 0) {
            await db
              .delete(VariacionImagen)
              .where(inArray(VariacionImagen.id, removedImgs.map((img) => img.id)));
            await Promise.all(removedImgs.map((img) => removeDiskFileIfPresent(img.url)));
          }
        }
      }
    }

    return await this.getProductoById(id);
  },

  async deleteProducto(id: number) {
    const existing = await db.query.Producto.findFirst({
      where: { id },
      with: {
        variaciones: {
          with: {
            imagenes: true,
          },
        },
      },
    });

    if (!existing) {
      throw new NotFoundError(`Producto con ID ${id} no encontrado`);
    }

    // Verificar si alguna variante tiene ventas registradas
    let tieneVentas = false;
    for (const v of existing.variaciones) {
      const ventas = await db
        .select({ id: VentaDetalle.id })
        .from(VentaDetalle)
        .where(eq(VentaDetalle.variacionId, v.id))
        .limit(1);
      if (ventas.length > 0) {
        tieneVentas = true;
        break;
      }
    }

    if (tieneVentas) {
      // Soft delete: archivo suave para preservar histórico contable y fotografías
      await db.update(Producto).set({ activo: 0 }).where(eq(Producto.id, id));
      return {
        id,
        eliminado: false,
        archivado: true,
        mensaje: `El producto "${existing.nombre}" ha sido archivado para preservar su historial de ventas.`,
      };
    }

    // Hard delete: eliminación completa de imágenes en BD/disco, variaciones y producto
    const allImagenes = existing.variaciones.flatMap((v) => v.imagenes ?? []);
    if (allImagenes.length > 0) {
      await db
        .delete(VariacionImagen)
        .where(inArray(VariacionImagen.id, allImagenes.map((img) => img.id)));
    }
    for (const v of existing.variaciones) {
      await db.delete(Variacion).where(eq(Variacion.id, v.id));
    }
    await db.delete(Producto).where(eq(Producto.id, id));
    await Promise.all(allImagenes.map((img) => removeDiskFileIfPresent(img.url)));

    return {
      id,
      eliminado: true,
      archivado: false,
      mensaje: `El producto "${existing.nombre}" ha sido eliminado definitivamente.`,
    };
  },

  async reactivarProducto(id: number) {
    const [existing] = await db
      .select({ id: Producto.id })
      .from(Producto)
      .where(eq(Producto.id, id))
      .limit(1);
    if (!existing) {
      throw new NotFoundError(`Producto con ID ${id} no encontrado`);
    }

    await db.update(Producto).set({ activo: 1 }).where(eq(Producto.id, id));
    return await this.getProductoById(id);
  },

  // --- Variaciones ---
  async listVariaciones(query: { codigo?: string; q?: string } = {}) {
    const { codigo, q } = query;

    if (codigo) {
      const variacion = await db.query.Variacion.findFirst({
        where: { codigo: codigo.toUpperCase() },
        with: { producto: true, imagenes: true },
      });
      if (!variacion || variacion.producto?.activo !== 1) return [];
      return [
        {
          ...variacion,
          imagenes: sortImagenes(variacion.imagenes),
        },
      ];
    }

    const variaciones = await db.query.Variacion.findMany({
      with: { producto: true, imagenes: true },
    });
    const activas = variaciones
      .filter((v) => !v.producto || v.producto.activo === 1)
      .map((v) => ({
        ...v,
        imagenes: sortImagenes(v.imagenes),
      }));

    if (!q) {
      return activas;
    }

    const lowerQ = q.toLowerCase();
    return activas.filter(
      (v) =>
        v.codigo.toLowerCase().includes(lowerQ) ||
        v.nombre.toLowerCase().includes(lowerQ) ||
        v.producto.nombre.toLowerCase().includes(lowerQ)
    );
  },

  async addVariacion(productoId: number, input: AddVariacionParsed) {
    const [producto] = await db
      .select()
      .from(Producto)
      .where(eq(Producto.id, productoId))
      .limit(1);
    if (!producto) {
      throw new NotFoundError(`Producto con ID ${productoId} no encontrado`);
    }

    const codigo = input.codigo.trim().toUpperCase();
    const [existing] = await db
      .select({ id: Variacion.id })
      .from(Variacion)
      .where(eq(Variacion.codigo, codigo))
      .limit(1);
    if (existing) {
      throw new ConflictError(`El código SKU '${codigo}' ya existe`);
    }

    const [created] = await db
      .insert(Variacion)
      .values({
        productoId,
        codigo,
        nombre: input.nombre.trim(),
        precioBase: Number(input.precioBase ?? 0),
        stock: producto.esServicio ? 0 : Math.max(0, Math.floor(input.stock ?? 0)),
      })
      .returning();

    return created;
  },

  async updateStock(variacionId: number, stock: number) {
    const variacion = await db.query.Variacion.findFirst({
      where: { id: variacionId },
      with: { producto: true },
    });

    if (!variacion) {
      throw new NotFoundError(`Variación con ID ${variacionId} no encontrada`);
    }

    if (variacion.producto.esServicio) {
      throw new BadRequestError("No se puede asignar stock a un servicio");
    }

    const nuevoStock = Math.max(0, Math.floor(stock));
    const [updated] = await db
      .update(Variacion)
      .set({ stock: nuevoStock })
      .where(eq(Variacion.id, variacionId))
      .returning();

    return updated;
  },

  // --- Imágenes de Catálogo ---
  async uploadImagen(file: File) {
    const cleanMime = normalizeMimeType(file.type);
    const defaultExt = ALLOWED_PRODUCTO_IMAGE_MIME_TYPES[cleanMime];

    if (!defaultExt) {
      throw new BadRequestError(
        `Formato de imagen no soportado (${file.type || "desconocido"}). Use JPG, PNG, WEBP, HEIC o HEIF.`
      );
    }

    if (file.size > PRODUCTO_IMAGEN_LIMITS.MAX_IMAGE_BYTES) {
      throw new BadRequestError("La imagen excede el límite máximo de 10 MB.");
    }

    const uploadsDir = getProductosUploadsDir();
    await mkdir(uploadsDir, { recursive: true });

    const uniqueName = `prod_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.${defaultExt}`;
    const filePath = join(uploadsDir, uniqueName);

    const arrayBuffer = await file.arrayBuffer();
    await writeFile(filePath, Buffer.from(arrayBuffer));

    const relativeUrl = `/uploads/productos/${uniqueName}`;

    const [created] = await db
      .insert(VariacionImagen)
      .values({
        variacionId: null,
        url: relativeUrl,
        nombreOriginal: file.name || uniqueName,
        mimeType: cleanMime,
        tamanoBytes: file.size,
        orden: 0,
      })
      .returning();

    return created;
  },

  async deleteImagen(id: number) {
    const [existing] = await db
      .select()
      .from(VariacionImagen)
      .where(eq(VariacionImagen.id, id))
      .limit(1);

    if (!existing) {
      throw new NotFoundError(`Imagen con ID ${id} no encontrada`);
    }

    if (existing.variacionId !== null) {
      const variacion = await db.query.Variacion.findFirst({
        where: { id: existing.variacionId },
        with: { producto: true, imagenes: true },
      });

      if (
        variacion &&
        variacion.producto?.esServicio === 0 &&
        variacion.producto?.activo === 1 &&
        (variacion.imagenes?.length ?? 0) <= 1
      ) {
        throw new BadRequestError(
          "Un producto físico activo debe conservar al menos una fotografía por variación."
        );
      }
    }

    await db.delete(VariacionImagen).where(eq(VariacionImagen.id, id));
    await removeDiskFileIfPresent(existing.url);

    return { eliminado: true, id };
  },
};
