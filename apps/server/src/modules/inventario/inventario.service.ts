import { eq, inArray } from "drizzle-orm";
import {
  Categoria,
  Producto,
  Variacion,
  VariacionImagen,
  VentaDetalle,
  db as defaultDb,
  type TicketFlowDb,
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
import { createLocalUploadsStorage, type UploadsStorage } from "../../lib/uploads-storage.ts";

type TxDb = Parameters<Parameters<TicketFlowDb["transaction"]>[0]>[0];

function normalizeMimeType(rawMime: string): string {
  return rawMime.split(";")[0]?.trim().toLowerCase() ?? "";
}

function sortImagenes<T extends { orden: number; id: number }>(imagenes: T[] | undefined): T[] {
  if (!imagenes || imagenes.length === 0) return [];
  return [...imagenes].sort((a, b) => a.orden - b.orden || a.id - b.id);
}

function withSortedVariacionImagenes<
  TImagen extends { orden: number; id: number },
  TVariacion extends { imagenes?: TImagen[] },
  TProducto extends { variaciones: TVariacion[] },
>(producto: TProducto): Omit<TProducto, "variaciones"> & {
  variaciones: Array<Omit<TVariacion, "imagenes"> & { imagenes: TImagen[] }>;
} {
  return {
    ...producto,
    variaciones: producto.variaciones.map((v) => ({
      ...v,
      imagenes: sortImagenes(v.imagenes),
    })),
  };
}

function syncVariacionImagenesTx(
  tx: TxDb,
  variacionId: number,
  imagenIds: number[]
) {
  const imagenesVinculadas = [];
  for (const [orden, imagenId] of imagenIds.entries()) {
    const updatedImg = tx
      .update(VariacionImagen)
      .set({ variacionId, orden })
      .where(eq(VariacionImagen.id, imagenId))
      .returning()
      .get();
    if (updatedImg) {
      imagenesVinculadas.push(updatedImg);
    }
  }
  return sortImagenes(imagenesVinculadas);
}

export interface InventarioServiceOptions {
  db?: TicketFlowDb;
  uploadsStorage?: UploadsStorage;
}

export function createInventarioService(options: InventarioServiceOptions = {}) {
  const database = options.db ?? defaultDb;
  const storage = options.uploadsStorage ?? createLocalUploadsStorage();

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

    const rows = await database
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

  async function getProductoById(id: number) {
    const producto = await database.query.Producto.findFirst({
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

    return withSortedVariacionImagenes(producto);
  }

  return {
    // --- Categorías ---
    async listCategorias(query: SearchCategoriasQuery = {}) {
      const categorias = await database.query.Categoria.findMany({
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
      const [existing] = await database
        .select()
        .from(Categoria)
        .where(eq(Categoria.nombre, nombre))
        .limit(1);
      if (existing) {
        throw new ConflictError("La categoría ya existe", { categoriaId: existing.id });
      }

      const [created] = await database
        .insert(Categoria)
        .values({ nombre })
        .returning();

      return created;
    },

    // --- Productos ---
    async listProductos(query: SearchProductosQuery = {}) {
      const { esServicio, categoriaId, q } = query;

      const productos = await database.query.Producto.findMany({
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

      return filtered.map(withSortedVariacionImagenes);
    },

    getProductoById,

    async createProducto(input: CreateProductoParsed) {
      const [cat] = await database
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
          const [existing] = await database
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
        const [existing] = await database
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

      return database.transaction((tx) => {
        const producto = tx
          .insert(Producto)
          .values({
            categoriaId: input.categoriaId,
            nombre: input.nombre.trim(),
            descripcion: input.descripcion ? input.descripcion.trim() : null,
            esServicio,
          })
          .returning()
          .get();

        const variacionesCreadas = [];
        for (const v of variacionesInput) {
          const varCreada = tx
            .insert(Variacion)
            .values({
              productoId: producto.id,
              codigo: v.codigo,
              nombre: v.nombre,
              precioBase: v.precioBase,
              stock: v.stock,
            })
            .returning()
            .get();

          const imagenes = syncVariacionImagenesTx(tx, varCreada.id, v.imagenIds);

          variacionesCreadas.push({
            ...varCreada,
            imagenes,
          });
        }

        return {
          ...producto,
          categoria: cat,
          variaciones: variacionesCreadas,
        };
      });
    },

    async updateProducto(id: number, input: UpdateProductoParsed) {
      const existing = await database.query.Producto.findFirst({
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
        const [cat] = await database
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

      let removedImgs: Array<{ id: number; url: string }> = [];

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
          const [existingCode] = await database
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
            const ventas = await database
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

        const finalImgIds = new Set(resolvedVariaciones.flatMap((v) => v.imagenIds));
        removedImgs = existing.variaciones
          .flatMap((v) => v.imagenes ?? [])
          .filter((img) => !finalImgIds.has(img.id));

        database.transaction((tx) => {
          const updateData: Partial<typeof Producto.$inferInsert> = {};
          if (input.nombre !== undefined) updateData.nombre = input.nombre.trim();
          if (input.descripcion !== undefined) {
            updateData.descripcion = input.descripcion ? input.descripcion.trim() : null;
          }
          if (input.categoriaId !== undefined) updateData.categoriaId = input.categoriaId;
          if (input.esServicio !== undefined) updateData.esServicio = esServicio;

          if (Object.keys(updateData).length > 0) {
            tx.update(Producto).set(updateData).where(eq(Producto.id, id)).run();
          }

          for (const v of resolvedVariaciones) {
            const codigo = v.codigo.trim().toUpperCase();
            const nombre = v.nombre.trim() || (esServicio ? "Servicio Estándar" : "Estándar");
            const precioBase = Number(v.precioBase ?? 0);
            const stock = esServicio ? 0 : Math.max(0, Math.floor(v.stock ?? 0));

            let targetVarId: number;
            if (v.id) {
              tx.update(Variacion)
                .set({ codigo, nombre, precioBase, stock })
                .where(eq(Variacion.id, v.id))
                .run();
              targetVarId = v.id;
            } else {
              const createdVar = tx
                .insert(Variacion)
                .values({ productoId: id, codigo, nombre, precioBase, stock })
                .returning()
                .get();
              targetVarId = createdVar.id;
            }

            syncVariacionImagenesTx(tx, targetVarId, v.imagenIds);
          }

          for (const currentVar of existing.variaciones) {
            if (!inputVarIds.has(currentVar.id)) {
              tx.delete(Variacion).where(eq(Variacion.id, currentVar.id)).run();
            }
          }

          if (removedImgs.length > 0) {
            tx.delete(VariacionImagen)
              .where(inArray(VariacionImagen.id, removedImgs.map((img) => img.id)))
              .run();
          }
        });
      } else {
        const singleVar = existing.variaciones.length === 1 ? existing.variaciones[0] : undefined;
        if (singleVar && input.codigo) {
          const codigo = input.codigo.trim().toUpperCase();
          const [existingCode] = await database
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

        if (singleVar && input.imagenIds !== undefined) {
          const finalSet = new Set(input.imagenIds);
          removedImgs = (singleVar.imagenes ?? []).filter((img) => !finalSet.has(img.id));
        }

        database.transaction((tx) => {
          const updateData: Partial<typeof Producto.$inferInsert> = {};
          if (input.nombre !== undefined) updateData.nombre = input.nombre.trim();
          if (input.descripcion !== undefined) {
            updateData.descripcion = input.descripcion ? input.descripcion.trim() : null;
          }
          if (input.categoriaId !== undefined) updateData.categoriaId = input.categoriaId;
          if (input.esServicio !== undefined) updateData.esServicio = esServicio;

          if (Object.keys(updateData).length > 0) {
            tx.update(Producto).set(updateData).where(eq(Producto.id, id)).run();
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
              tx.update(Variacion).set(updateVar).where(eq(Variacion.id, singleVar.id)).run();
            }

            if (input.imagenIds !== undefined) {
              syncVariacionImagenesTx(tx, singleVar.id, input.imagenIds);
              if (removedImgs.length > 0) {
                tx.delete(VariacionImagen)
                  .where(inArray(VariacionImagen.id, removedImgs.map((img) => img.id)))
                  .run();
              }
            }
          }
        });
      }

      if (removedImgs.length > 0) {
        await Promise.all(removedImgs.map((img) => storage.removeByUrl(img.url)));
      }

      return await getProductoById(id);
    },

    async deleteProducto(id: number) {
      const existing = await database.query.Producto.findFirst({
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

      const outcome = database.transaction((tx) => {
        let tieneVentas = false;
        for (const v of existing.variaciones) {
          const venta = tx
            .select({ id: VentaDetalle.id })
            .from(VentaDetalle)
            .where(eq(VentaDetalle.variacionId, v.id))
            .limit(1)
            .get();
          if (venta) {
            tieneVentas = true;
            break;
          }
        }

        if (tieneVentas) {
          tx.update(Producto).set({ activo: 0 }).where(eq(Producto.id, id)).run();
          return { archivado: true as const, imagenesABorrar: [] as Array<{ url: string }> };
        }

        const allImagenes = existing.variaciones.flatMap((v) => v.imagenes ?? []);
        if (allImagenes.length > 0) {
          tx.delete(VariacionImagen)
            .where(inArray(VariacionImagen.id, allImagenes.map((img) => img.id)))
            .run();
        }
        for (const v of existing.variaciones) {
          tx.delete(Variacion).where(eq(Variacion.id, v.id)).run();
        }
        tx.delete(Producto).where(eq(Producto.id, id)).run();

        return { archivado: false as const, imagenesABorrar: allImagenes };
      });

      if (outcome.archivado) {
        return {
          id,
          eliminado: false,
          archivado: true,
          mensaje: `El producto "${existing.nombre}" ha sido archivado para preservar su historial de ventas.`,
        };
      }

      if (outcome.imagenesABorrar.length > 0) {
        await Promise.all(
          outcome.imagenesABorrar.map((img) => storage.removeByUrl(img.url))
        );
      }

      return {
        id,
        eliminado: true,
        archivado: false,
        mensaje: `El producto "${existing.nombre}" ha sido eliminado definitivamente.`,
      };
    },

    async reactivarProducto(id: number) {
      const [existing] = await database
        .select({ id: Producto.id })
        .from(Producto)
        .where(eq(Producto.id, id))
        .limit(1);
      if (!existing) {
        throw new NotFoundError(`Producto con ID ${id} no encontrado`);
      }

      await database.update(Producto).set({ activo: 1 }).where(eq(Producto.id, id));
      return await getProductoById(id);
    },

    // --- Variaciones ---
    async listVariaciones(query: { codigo?: string; q?: string } = {}) {
      const { codigo, q } = query;

      if (codigo) {
        const variacion = await database.query.Variacion.findFirst({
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

      const variaciones = await database.query.Variacion.findMany({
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
      const [producto] = await database
        .select()
        .from(Producto)
        .where(eq(Producto.id, productoId))
        .limit(1);
      if (!producto) {
        throw new NotFoundError(`Producto con ID ${productoId} no encontrado`);
      }

      const codigo = input.codigo.trim().toUpperCase();
      const [existing] = await database
        .select({ id: Variacion.id })
        .from(Variacion)
        .where(eq(Variacion.codigo, codigo))
        .limit(1);
      if (existing) {
        throw new ConflictError(`El código SKU '${codigo}' ya existe`);
      }

      const [created] = await database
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
      const variacion = await database.query.Variacion.findFirst({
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
      const [updated] = await database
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

      const saved = await storage.save({
        namespace: "productos",
        prefix: "prod",
        extension: defaultExt,
        file,
      });

      try {
        const [created] = await database
          .insert(VariacionImagen)
          .values({
            variacionId: null,
            url: saved.relativeUrl,
            nombreOriginal: file.name || saved.filename,
            mimeType: cleanMime,
            tamanoBytes: file.size,
            orden: 0,
          })
          .returning();

        return created;
      } catch (err) {
        await storage.removeByUrl(saved.relativeUrl);
        throw err;
      }
    },

    async deleteImagen(id: number) {
      const [existing] = await database
        .select()
        .from(VariacionImagen)
        .where(eq(VariacionImagen.id, id))
        .limit(1);

      if (!existing) {
        throw new NotFoundError(`Imagen con ID ${id} no encontrada`);
      }

      if (existing.variacionId !== null) {
        const variacion = await database.query.Variacion.findFirst({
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

      await database.delete(VariacionImagen).where(eq(VariacionImagen.id, id));
      await storage.removeByUrl(existing.url);

      return { eliminado: true, id };
    },
  };
}

export const inventarioService = createInventarioService();
