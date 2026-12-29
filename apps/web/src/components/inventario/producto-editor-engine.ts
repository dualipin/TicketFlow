import type {
  CreateProductoInput,
  ProductoWithDetails,
  UpdateProductoInput,
  VariacionImagen,
} from '../../api/types.ts';

export type ProductoEditorMode = 'create' | 'edit';

export interface VariacionDraft {
  localId: string;
  id?: number;
  nombre: string;
  codigo: string;
  precioBase: string;
  stock: string;
  imagenes: VariacionImagen[];
}

export interface ProductoEditorDraft {
  esServicio: 0 | 1;
  nombre: string;
  descripcion: string;
  categoriaId: number | undefined;
  tieneVariantes: boolean;
  variaciones: VariacionDraft[];
}

export type ProductoEditorErrors = Record<string, string>;

export type SkuGenerator = (prefix: 'SKU' | 'SRV') => string;

/**
 * Genera un código SKU aleatorio con prefijo SKU o SRV.
 */
export function generateProductoSku(prefix: 'SKU' | 'SRV' = 'SKU'): string {
  const random = Math.floor(100000 + Math.random() * 900000);
  return `${prefix}-${random}`;
}

/**
 * Ordena fotografías por `orden` ascendente y luego por `id` sin mutar el arreglo original.
 */
export function sortVariacionImagenes(
  imagenes?: VariacionImagen[]
): VariacionImagen[] {
  if (!imagenes || imagenes.length === 0) return [];
  return [...imagenes].sort((a, b) => a.orden - b.orden || a.id - b.id);
}

function createEmptyVariacionDraft(
  nombre = 'Estándar',
  codigo = '',
  precioBase = ''
): VariacionDraft {
  return {
    localId: 'initial-1',
    nombre,
    codigo,
    precioBase,
    stock: '0',
    imagenes: [],
  };
}

/**
 * Construye el estado inicial del editor a partir de un producto existente (editar)
 * o en blanco (crear). Garantiza siempre al menos una fila en `variaciones`.
 */
export function createInitialProductoDraft(
  producto?: ProductoWithDetails | null
): ProductoEditorDraft {
  if (!producto) {
    return {
      esServicio: 0,
      nombre: '',
      descripcion: '',
      categoriaId: undefined,
      tieneVariantes: false,
      variaciones: [createEmptyVariacionDraft('Estándar')],
    };
  }

  const esServicio: 0 | 1 = producto.esServicio ? 1 : 0;
  const rawVariaciones = producto.variaciones ?? [];
  const variaciones: VariacionDraft[] =
    rawVariaciones.length > 0
      ? rawVariaciones.map((v) => ({
          localId: String(v.id),
          id: v.id,
          nombre: v.nombre,
          codigo: v.codigo,
          precioBase: String(v.precioBase),
          stock: String(v.stock),
          imagenes: sortVariacionImagenes(v.imagenes),
        }))
      : [
          createEmptyVariacionDraft(
            esServicio === 1 ? 'Servicio Estándar' : 'Estándar'
          ),
        ];

  return {
    esServicio,
    nombre: producto.nombre,
    descripcion: producto.descripcion ?? '',
    categoriaId: producto.categoriaId,
    tieneVariantes: esServicio === 0 && variaciones.length > 1,
    variaciones,
  };
}

/**
 * Indica si el editor opera en modo simple (una sola variación o servicio).
 */
export function isSimpleMode(draft: ProductoEditorDraft): boolean {
  return draft.esServicio === 1 || !draft.tieneVariantes;
}

/**
 * Cambia entre Producto físico (0) y Servicio (1) preservando las variaciones capturadas en memoria.
 */
export function setDraftEsServicio(
  draft: ProductoEditorDraft,
  esServicio: 0 | 1
): ProductoEditorDraft {
  return {
    ...draft,
    esServicio,
  };
}

/**
 * Activa o desactiva el modo de múltiples variaciones preservando `variaciones[0]`
 * y conservando las filas adicionales en memoria ante cambios accidentales del switch.
 */
export function setDraftTieneVariantes(
  draft: ProductoEditorDraft,
  enabled: boolean,
  generateSku: SkuGenerator = generateProductoSku
): ProductoEditorDraft {
  if (!enabled) {
    return {
      ...draft,
      tieneVariantes: false,
    };
  }

  const baseVariaciones =
    draft.variaciones.length > 0
      ? draft.variaciones
      : [createEmptyVariacionDraft('Estándar')];

  const updatedVariaciones = baseVariaciones.map((v, index) => {
    if (index !== 0) return v;
    return {
      ...v,
      nombre: v.nombre.trim() ? v.nombre : 'Estándar',
      codigo: v.codigo.trim() ? v.codigo : generateSku('SKU'),
    };
  });

  return {
    ...draft,
    tieneVariantes: true,
    variaciones: updatedVariaciones,
  };
}

/**
 * Añade una nueva fila de variación heredando el precio base de la primera fila.
 */
export function addVariacionRow(
  draft: ProductoEditorDraft,
  generateSku: SkuGenerator = generateProductoSku,
  createLocalId: () => string = () =>
    `var-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
): ProductoEditorDraft {
  const firstPrice = draft.variaciones[0]?.precioBase ?? '';
  return {
    ...draft,
    variaciones: [
      ...draft.variaciones,
      {
        localId: createLocalId(),
        nombre: '',
        codigo: generateSku('SKU'),
        precioBase: firstPrice,
        stock: '0',
        imagenes: [],
      },
    ],
  };
}

/**
 * Elimina una fila de variación (si hay más de una) y reporta los IDs de imágenes
 * temporales no vinculadas que deben eliminarse del servidor.
 */
export function removeVariacionRow(
  draft: ProductoEditorDraft,
  localId: string,
  tempUploadedIds: ReadonlySet<number>
): { draft: ProductoEditorDraft; removedTempImageIds: number[] } {
  if (draft.variaciones.length <= 1) {
    return { draft, removedTempImageIds: [] };
  }

  const target = draft.variaciones.find((v) => v.localId === localId);
  const removedTempImageIds = target
    ? target.imagenes
        .filter(
          (img) => img.variacionId === null && tempUploadedIds.has(img.id)
        )
        .map((img) => img.id)
    : [];

  return {
    draft: {
      ...draft,
      variaciones: draft.variaciones.filter((v) => v.localId !== localId),
    },
    removedTempImageIds,
  };
}

/**
 * Actualiza un campo textual/numérico de una fila de variación específica.
 */
export function updateVariacionField(
  draft: ProductoEditorDraft,
  localId: string,
  field: 'nombre' | 'codigo' | 'precioBase' | 'stock',
  value: string
): ProductoEditorDraft {
  return {
    ...draft,
    variaciones: draft.variaciones.map((v) =>
      v.localId === localId ? { ...v, [field]: value } : v
    ),
  };
}

/**
 * Actualiza la lista de fotografías de una fila de variación específica.
 */
export function updateVariacionImagenes(
  draft: ProductoEditorDraft,
  localId: string,
  imagenes: VariacionImagen[]
): ProductoEditorDraft {
  return {
    ...draft,
    variaciones: draft.variaciones.map((v) =>
      v.localId === localId ? { ...v, imagenes } : v
    ),
  };
}

/**
 * Valida las reglas de negocio e invariantes de catálogo (incluyendo ADR-0004:
 * al menos 1 fotografía por variación en productos físicos; opcional en servicios).
 */
export function validateProductoDraft(
  draft: ProductoEditorDraft
): ProductoEditorErrors {
  const errors: ProductoEditorErrors = {};

  if (!draft.nombre.trim()) {
    errors.nombre = 'El nombre es obligatorio';
  }

  if (!draft.categoriaId) {
    errors.categoriaId = 'Selecciona o crea una categoría';
  }

  if (isSimpleMode(draft)) {
    const primary = draft.variaciones[0];
    const precioNum = primary ? Number(primary.precioBase) : Number.NaN;
    if (!primary || Number.isNaN(precioNum) || precioNum < 0) {
      errors.precioSimple = 'Ingresa un precio válido';
    }

    if (draft.esServicio === 0) {
      const stockNum = primary ? Number(primary.stock) : Number.NaN;
      if (
        !primary ||
        Number.isNaN(stockNum) ||
        stockNum < 0 ||
        !Number.isInteger(stockNum)
      ) {
        errors.stockSimple = 'Ingresa una cantidad de stock válida';
      }

      if (!primary || primary.imagenes.length < 1) {
        errors.simpleImagenes =
          'Sube al menos 1 fotografía para el producto físico';
      }
    }

    return errors;
  }

  if (draft.variaciones.length === 0) {
    errors.variantes = 'Debes mantener al menos una variante';
    return errors;
  }

  const seenSkus = new Set<string>();
  for (const [index, v] of draft.variaciones.entries()) {
    if (!v.nombre.trim()) {
      errors[`variant_nombre_${v.localId}`] =
        `Falta el nombre en la variante #${index + 1}`;
    }

    const skuTrimmed = v.codigo.trim().toUpperCase();
    if (!skuTrimmed) {
      errors[`variant_sku_${v.localId}`] =
        `Falta el SKU en la variante #${index + 1}`;
    } else if (seenSkus.has(skuTrimmed)) {
      errors[`variant_sku_${v.localId}`] = `SKU duplicado '${skuTrimmed}'`;
    } else {
      seenSkus.add(skuTrimmed);
    }

    const precioNum = Number(v.precioBase);
    if (Number.isNaN(precioNum) || precioNum < 0) {
      errors[`variant_precio_${v.localId}`] =
        `Precio inválido en la variante #${index + 1}`;
    }

    const stockNum = Number(v.stock);
    if (
      Number.isNaN(stockNum) ||
      stockNum < 0 ||
      !Number.isInteger(stockNum)
    ) {
      errors[`variant_stock_${v.localId}`] =
        `Stock inválido en la variante #${index + 1}`;
    }

    if (v.imagenes.length < 1) {
      errors[`variant_imagenes_${v.localId}`] =
        `Sube al menos 1 fotografía en la variante #${index + 1}`;
    }
  }

  return errors;
}

function buildVariacionesPayload(
  draft: ProductoEditorDraft,
  generateSku: SkuGenerator
) {
  if (isSimpleMode(draft)) {
    const primary = draft.variaciones[0] ?? createEmptyVariacionDraft();
    const prefix: 'SKU' | 'SRV' = draft.esServicio === 1 ? 'SRV' : 'SKU';
    return [
      {
        id: primary.id,
        codigo: primary.codigo.trim().toUpperCase() || generateSku(prefix),
        nombre:
          draft.esServicio === 1
            ? 'Servicio Estándar'
            : primary.nombre.trim() || 'Estándar',
        precioBase: Number(primary.precioBase || 0),
        stock:
          draft.esServicio === 1
            ? 0
            : Math.max(0, Math.floor(Number(primary.stock || 0))),
        imagenIds: primary.imagenes.map((img) => img.id),
      },
    ];
  }

  return draft.variaciones.map((v) => ({
    id: v.id,
    nombre: v.nombre.trim(),
    codigo: v.codigo.trim().toUpperCase(),
    precioBase: Number(v.precioBase || 0),
    stock: Math.max(0, Math.floor(Number(v.stock || 0))),
    imagenIds: v.imagenes.map((img) => img.id),
  }));
}

/**
 * Construye el payload normalizado para `POST /api/inventario/productos`.
 */
export function buildCreateProductoPayload(
  draft: ProductoEditorDraft,
  generateSku: SkuGenerator = generateProductoSku
): CreateProductoInput {
  const variaciones = buildVariacionesPayload(draft, generateSku).map((v) => ({
    nombre: v.nombre,
    codigo: v.codigo,
    precioBase: v.precioBase,
    stock: v.stock,
    imagenIds: v.imagenIds,
  }));

  return {
    nombre: draft.nombre.trim(),
    categoriaId: draft.categoriaId!,
    descripcion: draft.descripcion.trim() || null,
    esServicio: draft.esServicio,
    variaciones,
  };
}

/**
 * Construye el payload normalizado para `PUT /api/inventario/productos/:id`,
 * preservando el `id` de las variaciones existentes.
 */
export function buildUpdateProductoPayload(
  draft: ProductoEditorDraft,
  generateSku: SkuGenerator = generateProductoSku
): UpdateProductoInput {
  const variaciones = buildVariacionesPayload(draft, generateSku);

  return {
    nombre: draft.nombre.trim(),
    categoriaId: draft.categoriaId!,
    descripcion: draft.descripcion.trim() || null,
    esServicio: draft.esServicio,
    variaciones,
  };
}

/**
 * Extrae todos los IDs de imágenes comprometidos en el payload final de guardado.
 */
export function getCommittedImageIds(
  payload: CreateProductoInput | UpdateProductoInput
): number[] {
  const ids: number[] = [];
  if (Array.isArray(payload.imagenIds)) {
    ids.push(...payload.imagenIds);
  }
  if (Array.isArray(payload.variaciones)) {
    for (const v of payload.variaciones) {
      if (Array.isArray(v.imagenIds)) {
        ids.push(...v.imagenIds);
      }
    }
  }
  return ids;
}

/**
 * Identifica fotografías temporales subidas en esta sesión que no quedaron
 * incluidas en el payload guardado (ej. por descartar una variante antes de guardar).
 */
export function collectOrphanTempImageIds(
  tempUploadedIds: Iterable<number>,
  committedImageIds: Iterable<number>
): number[] {
  const committedSet = new Set(committedImageIds);
  const orphans: number[] = [];
  for (const id of tempUploadedIds) {
    if (!committedSet.has(id)) {
      orphans.push(id);
    }
  }
  return orphans;
}
