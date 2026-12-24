import { z } from "zod";

// --- Imágenes de Catálogo ---
export const PRODUCTO_IMAGEN_LIMITS = {
  MAX_IMAGES_PER_VARIACION: 5,
  MAX_IMAGE_BYTES: 10 * 1024 * 1024, // 10 MB
} as const;

export const ALLOWED_PRODUCTO_IMAGE_MIME_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
};

export const imagenIdParamSchema = z.object({
  id: z.string().regex(/^\d+$/, "El ID de la imagen debe ser numérico").transform(Number),
});

const variacionImagenIdsSchema = z
  .array(z.number().int().positive("El ID de imagen debe ser positivo"))
  .max(
    PRODUCTO_IMAGEN_LIMITS.MAX_IMAGES_PER_VARIACION,
    `Máximo ${PRODUCTO_IMAGEN_LIMITS.MAX_IMAGES_PER_VARIACION} fotografías por variación`
  )
  .optional();

// --- Categorías ---
export const createCategoriaSchema = z.object({
  nombre: z.string().trim().min(1, "El nombre de la categoría es obligatorio"),
});

export const searchCategoriasQuerySchema = z.object({
  q: z.string().trim().optional(),
});

// --- Variaciones ---
export const createProductoVariacionSchema = z.object({
  codigo: z.string().trim().min(1, "El código SKU es obligatorio"),
  nombre: z.string().trim().min(1, "El nombre de la variante es obligatorio").default("Estándar"),
  precioBase: z.number().min(0, "El precio no puede ser negativo").default(0),
  stock: z.number().int().min(0, "El stock no puede ser negativo").default(0),
  imagenIds: variacionImagenIdsSchema,
});

export const addVariacionSchema = z.object({
  codigo: z.string().trim().min(1, "El código SKU es obligatorio"),
  nombre: z.string().trim().min(1, "El nombre de la variación es obligatorio"),
  precioBase: z.number().min(0, "El precio no puede ser negativo").default(0),
  stock: z.number().int().min(0, "El stock no puede ser negativo").default(0),
  imagenIds: variacionImagenIdsSchema,
});

export const updateStockSchema = z.object({
  stock: z.number().int().min(0, "El stock no puede ser negativo"),
});

export const variacionIdParamSchema = z.object({
  id: z.string().regex(/^\d+$/, "El ID de la variación debe ser numérico").transform(Number),
});

export const searchVariacionesQuerySchema = z.object({
  codigo: z.string().trim().optional(),
  q: z.string().trim().optional(),
});

// --- Productos ---
export const productoIdParamSchema = z.object({
  id: z.string().regex(/^\d+$/, "El ID del producto debe ser numérico").transform(Number),
});

export const searchProductosQuerySchema = z.object({
  esServicio: z
    .string()
    .regex(/^[01]$/, "esServicio debe ser 0 o 1")
    .transform(Number)
    .optional(),
  categoriaId: z
    .string()
    .regex(/^\d+$/, "categoriaId debe ser numérico")
    .transform(Number)
    .optional(),
  activo: z.union([z.literal("ALL"), z.literal("0"), z.literal("1")]).optional(),
  q: z.string().trim().optional(),
});

export const createProductoSchema = z.object({
  nombre: z.string().trim().min(1, "El nombre del producto es obligatorio"),
  categoriaId: z.number().int().positive("La categoría es obligatoria"),
  descripcion: z.string().trim().optional().nullable(),
  esServicio: z
    .union([z.boolean(), z.number().int().min(0).max(1)])
    .transform((val) => (val ? 1 : 0))
    .default(0),
  // Campos para producto simple (cuando no se envían múltiples variaciones explícitas)
  codigo: z.string().trim().optional(),
  nombreVariacion: z.string().trim().optional(),
  precioBase: z.number().min(0, "El precio no puede ser negativo").optional(),
  stock: z.number().int().min(0, "El stock no puede ser negativo").optional(),
  imagenIds: variacionImagenIdsSchema,
  // O lista explícita de variaciones
  variaciones: z.array(createProductoVariacionSchema).optional(),
});

export const updateProductoVariacionSchema = z.object({
  id: z.number().int().optional(),
  codigo: z.string().trim().min(1, "El código SKU es obligatorio"),
  nombre: z.string().trim().min(1, "El nombre de la variante es obligatorio").default("Estándar"),
  precioBase: z.number().min(0, "El precio no puede ser negativo").default(0),
  stock: z.number().int().min(0, "El stock no puede ser negativo").default(0),
  imagenIds: variacionImagenIdsSchema,
});

export const updateProductoSchema = z.object({
  nombre: z.string().trim().min(1, "El nombre no puede estar vacío").optional(),
  categoriaId: z.number().int().positive("La categoría es inválida").optional(),
  descripcion: z.string().trim().optional().nullable(),
  esServicio: z
    .union([z.boolean(), z.number().int().min(0).max(1)])
    .transform((val) => (val ? 1 : 0))
    .optional(),
  codigo: z.string().trim().optional(),
  nombreVariacion: z.string().trim().optional(),
  precioBase: z.number().min(0, "El precio no puede ser negativo").optional(),
  stock: z.number().int().min(0, "El stock no puede ser negativo").optional(),
  imagenIds: variacionImagenIdsSchema,
  variaciones: z.array(updateProductoVariacionSchema).optional(),
});

// Input types (frontend payloads)
export type CreateCategoriaInput = z.input<typeof createCategoriaSchema>;
export type CreateProductoVariacionInput = z.input<typeof createProductoVariacionSchema>;
export type CreateProductoInput = z.input<typeof createProductoSchema>;
export type UpdateProductoVariacionInput = z.input<typeof updateProductoVariacionSchema>;
export type UpdateProductoInput = z.input<typeof updateProductoSchema>;
export type AddVariacionInput = z.input<typeof addVariacionSchema>;
export type UpdateStockInput = z.input<typeof updateStockSchema>;

// Parsed types (backend services)
export type CreateCategoriaParsed = z.infer<typeof createCategoriaSchema>;
export type SearchCategoriasQuery = z.infer<typeof searchCategoriasQuerySchema>;
export type CreateProductoVariacionParsed = z.infer<typeof createProductoVariacionSchema>;
export type CreateProductoParsed = z.infer<typeof createProductoSchema>;
export type UpdateProductoVariacionParsed = z.infer<typeof updateProductoVariacionSchema>;
export type UpdateProductoParsed = z.infer<typeof updateProductoSchema>;
export type SearchProductosQuery = z.infer<typeof searchProductosQuerySchema>;
export type SearchVariacionesQuery = z.infer<typeof searchVariacionesQuerySchema>;
export type AddVariacionParsed = z.infer<typeof addVariacionSchema>;
export type UpdateStockParsed = z.infer<typeof updateStockSchema>;

export interface Categoria {
  id: number;
  nombre: string;
  createdAt?: string;
  updatedAt?: string;
  productos?: Producto[];
}

export interface Producto {
  id: number;
  categoriaId: number;
  nombre: string;
  descripcion: string | null;
  esServicio: number; // 0 = Físico con inventario, 1 = Servicio/Mano de obra
  activo?: number; // 1 = Activo, 0 = Archivado/Inactivo
  createdAt?: string;
  updatedAt?: string;
  categoria?: Categoria;
  variaciones?: Variacion[];
}

export interface VariacionImagen {
  id: number;
  variacionId: number | null;
  url: string;
  nombreOriginal: string;
  mimeType: string;
  tamanoBytes: number;
  orden: number;
  createdAt?: string;
}

export interface Variacion {
  id: number;
  productoId: number;
  codigo: string;
  nombre: string;
  precioBase: number;
  stock: number;
  createdAt?: string;
  updatedAt?: string;
  imagenes?: VariacionImagen[];
}

export interface VariacionWithProducto extends Variacion {
  producto: Producto;
}

export interface ProductoWithDetails extends Producto {
  categoria: Categoria;
  variaciones: Variacion[];
}

export interface DeleteProductoResult {
  id: number;
  eliminado: boolean;
  archivado: boolean;
  mensaje: string;
}
