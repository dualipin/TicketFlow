import { describe, expect, it } from 'bun:test';
import type { ProductoWithDetails, VariacionImagen } from '../../api/types.ts';
import {
  addVariacionRow,
  buildCreateProductoPayload,
  buildUpdateProductoPayload,
  collectOrphanTempImageIds,
  createInitialProductoDraft,
  getCommittedImageIds,
  isSimpleMode,
  removeVariacionRow,
  setDraftEsServicio,
  setDraftTieneVariantes,
  sortVariacionImagenes,
  updateVariacionField,
  updateVariacionImagenes,
  validateProductoDraft,
} from './producto-editor-engine.ts';

function makeImg(
  id: number,
  variacionId: number | null = null,
  orden = 0
): VariacionImagen {
  return {
    id,
    variacionId,
    url: `/uploads/productos/img-${id}.webp`,
    nombreOriginal: `img-${id}.webp`,
    mimeType: 'image/webp',
    tamanoBytes: 12000,
    orden,
  };
}

function makeProducto(
  overrides: Partial<ProductoWithDetails> = {}
): ProductoWithDetails {
  return {
    id: 10,
    categoriaId: 2,
    nombre: 'Pantalla iPhone 13',
    descripcion: 'Repuesto de alta calidad',
    esServicio: 0,
    activo: 1,
    categoria: { id: 2, nombre: 'Refacciones' },
    variaciones: [
      {
        id: 101,
        productoId: 10,
        codigo: 'IP13-OLED',
        nombre: 'OLED',
        precioBase: 1850,
        stock: 4,
        imagenes: [makeImg(5, 101, 2), makeImg(3, 101, 0), makeImg(4, 101, 1)],
      },
    ],
    ...overrides,
  };
}

describe('producto-editor-engine', () => {
  describe('createInitialProductoDraft', () => {
    it('initializes blank create draft with 1 simple physical row', () => {
      const draft = createInitialProductoDraft();
      expect(draft.esServicio).toBe(0);
      expect(draft.nombre).toBe('');
      expect(draft.categoriaId).toBeUndefined();
      expect(draft.tieneVariantes).toBe(false);
      expect(draft.variaciones).toHaveLength(1);
      expect(draft.variaciones[0]?.nombre).toBe('Estándar');
      expect(isSimpleMode(draft)).toBe(true);
    });

    it('initializes edit draft with sorted images and simple mode for 1 variation', () => {
      const draft = createInitialProductoDraft(makeProducto());
      expect(draft.tieneVariantes).toBe(false);
      expect(draft.variaciones).toHaveLength(1);
      expect(draft.variaciones[0]?.id).toBe(101);
      expect(draft.variaciones[0]?.imagenes.map((img) => img.id)).toEqual([
        3, 4, 5,
      ]);
    });

    it('initializes edit draft in multi-variation mode when >= 2 variations exist', () => {
      const prod = makeProducto({
        variaciones: [
          {
            id: 101,
            productoId: 10,
            codigo: 'IP13-OLED',
            nombre: 'OLED',
            precioBase: 1850,
            stock: 4,
            imagenes: [makeImg(3, 101, 0)],
          },
          {
            id: 102,
            productoId: 10,
            codigo: 'IP13-INCELL',
            nombre: 'Incell',
            precioBase: 950,
            stock: 8,
            imagenes: [makeImg(6, 102, 0)],
          },
        ],
      });
      const draft = createInitialProductoDraft(prod);
      expect(draft.tieneVariantes).toBe(true);
      expect(isSimpleMode(draft)).toBe(false);
      expect(draft.variaciones).toHaveLength(2);
    });

    it('handles legacy product without photos and services without turning on multi-variants', () => {
      const servicio = makeProducto({
        esServicio: 1,
        variaciones: [
          {
            id: 201,
            productoId: 10,
            codigo: 'SRV-001',
            nombre: 'Servicio Estándar',
            precioBase: 400,
            stock: 0,
            imagenes: [],
          },
        ],
      });
      const draft = createInitialProductoDraft(servicio);
      expect(draft.esServicio).toBe(1);
      expect(draft.tieneVariantes).toBe(false);
      expect(isSimpleMode(draft)).toBe(true);
    });

    it('creates a fallback variation row if producto.variaciones is empty', () => {
      const emptyVars = makeProducto({ variaciones: [] });
      const draft = createInitialProductoDraft(emptyVars);
      expect(draft.variaciones).toHaveLength(1);
      expect(draft.variaciones[0]?.id).toBeUndefined();
    });
  });

  describe('mode transitions', () => {
    it('preserves SKU, price, stock, and photos when toggling simple -> multi-variations', () => {
      let draft = createInitialProductoDraft();
      const rowId = draft.variaciones[0]!.localId;
      draft = updateVariacionField(draft, rowId, 'codigo', 'CAB-USBC');
      draft = updateVariacionField(draft, rowId, 'precioBase', '250');
      draft = updateVariacionField(draft, rowId, 'stock', '12');
      draft = updateVariacionImagenes(draft, rowId, [makeImg(99, null, 0)]);

      const multi = setDraftTieneVariantes(draft, true, () => 'SKU-111111');
      expect(multi.tieneVariantes).toBe(true);
      expect(multi.variaciones[0]?.codigo).toBe('CAB-USBC');
      expect(multi.variaciones[0]?.precioBase).toBe('250');
      expect(multi.variaciones[0]?.stock).toBe('12');
      expect(multi.variaciones[0]?.imagenes.map((i) => i.id)).toEqual([99]);
    });

    it('auto-populates blank SKU when enabling multi-variations', () => {
      const draft = createInitialProductoDraft();
      const multi = setDraftTieneVariantes(draft, true, (p) => `${p}-999999`);
      expect(multi.variaciones[0]?.codigo).toBe('SKU-999999');
    });

    it('keeps extra rows in memory when toggling multi -> simple and servicio <-> fisico', () => {
      let draft = createInitialProductoDraft();
      draft = setDraftTieneVariantes(draft, true, () => 'SKU-100001');
      draft = addVariacionRow(draft, () => 'SKU-100002', () => 'var-2');
      expect(draft.variaciones).toHaveLength(2);

      const asService = setDraftEsServicio(draft, 1);
      expect(isSimpleMode(asService)).toBe(true);
      expect(asService.variaciones).toHaveLength(2);

      const backToPhysical = setDraftEsServicio(asService, 0);
      expect(isSimpleMode(backToPhysical)).toBe(false);
      expect(backToPhysical.variaciones).toHaveLength(2);
    });
  });

  describe('addVariacionRow & removeVariacionRow', () => {
    it('inherits first row price and blocks removing the last row', () => {
      let draft = createInitialProductoDraft();
      draft = updateVariacionField(draft, 'initial-1', 'precioBase', '350');
      draft = addVariacionRow(draft, () => 'SKU-222222', () => 'row-2');

      expect(draft.variaciones).toHaveLength(2);
      expect(draft.variaciones[1]?.precioBase).toBe('350');
      expect(draft.variaciones[1]?.codigo).toBe('SKU-222222');

      const singleTry = removeVariacionRow(
        createInitialProductoDraft(),
        'initial-1',
        new Set()
      );
      expect(singleTry.draft.variaciones).toHaveLength(1);
      expect(singleTry.removedTempImageIds).toEqual([]);
    });

    it('returns only unlinked temp image IDs when removing a variation row', () => {
      let draft = createInitialProductoDraft(makeProducto());
      draft = addVariacionRow(draft, () => 'SKU-333333', () => 'row-temp');
      draft = updateVariacionImagenes(draft, 'row-temp', [
        makeImg(50, null, 0),
        makeImg(51, 999, 1), // already linked elsewhere -> never marked temp
      ]);

      const { draft: next, removedTempImageIds } = removeVariacionRow(
        draft,
        'row-temp',
        new Set([50, 51, 60])
      );
      expect(next.variaciones).toHaveLength(1);
      expect(removedTempImageIds).toEqual([50]);
    });
  });

  describe('validateProductoDraft', () => {
    it('requires name, category, and >= 1 photo for physical products (ADR-0004)', () => {
      const draft = createInitialProductoDraft();
      const errors = validateProductoDraft(draft);
      expect(errors.nombre).toBeDefined();
      expect(errors.categoriaId).toBeDefined();
      expect(errors.simpleImagenes).toBeDefined();
    });

    it('allows service without photos', () => {
      let draft = createInitialProductoDraft();
      draft = setDraftEsServicio(draft, 1);
      draft.nombre = 'Diagnóstico';
      draft.categoriaId = 1;
      draft = updateVariacionField(draft, 'initial-1', 'precioBase', '150');

      expect(validateProductoDraft(draft)).toEqual({});
    });

    it('rejects duplicate SKUs (case-insensitive) and invalid price/stock per variation row', () => {
      let draft = createInitialProductoDraft();
      draft.nombre = 'Funda';
      draft.categoriaId = 1;
      draft = setDraftTieneVariantes(draft, true, () => 'sku-dup');
      draft = addVariacionRow(draft, () => ' SKU-DUP ', () => 'row-2');
      draft = updateVariacionField(draft, 'row-2', 'nombre', 'Roja');
      draft = updateVariacionField(draft, 'row-2', 'precioBase', '-5');
      draft = updateVariacionField(draft, 'row-2', 'stock', '1.5');

      const errors = validateProductoDraft(draft);
      expect(errors.variant_sku_row_2 ?? errors['variant_sku_row-2']).toContain(
        'SKU duplicado'
      );
      expect(errors['variant_precio_row-2']).toBeDefined();
      expect(errors['variant_stock_row-2']).toBeDefined();
      expect(errors['variant_imagenes_row-2']).toBeDefined();
      expect(errors['variant_imagenes_initial-1']).toBeDefined();
    });
  });

  describe('payload builders & orphan temp image detection', () => {
    it('builds create payload with auto-SKU, uppercased codes, and zero stock for services', () => {
      let draft = createInitialProductoDraft();
      draft = setDraftEsServicio(draft, 1);
      draft.nombre = ' Limpieza ';
      draft.categoriaId = 3;
      draft = updateVariacionField(draft, 'initial-1', 'precioBase', '300');
      draft = updateVariacionField(draft, 'initial-1', 'stock', '99');

      const payload = buildCreateProductoPayload(
        draft,
        (prefix) => `${prefix}-777777`
      );
      expect(payload.esServicio).toBe(1);
      expect(payload.nombre).toBe('Limpieza');
      expect(payload.variaciones).toEqual([
        {
          codigo: 'SRV-777777',
          nombre: 'Servicio Estándar',
          precioBase: 300,
          stock: 0,
          imagenIds: [],
        },
      ]);
    });

    it('builds update payload preserving existing variation IDs and ignoring discarded rows', () => {
      let draft = createInitialProductoDraft(makeProducto());
      draft = addVariacionRow(draft, () => 'SKU-EXTRA', () => 'row-extra');
      draft = updateVariacionImagenes(draft, 'row-extra', [makeImg(88, null, 0)]);
      // User turns off multi-variants before saving -> row-extra is excluded from payload
      draft = setDraftTieneVariantes(draft, false);

      const payload = buildUpdateProductoPayload(draft);
      expect(payload.variaciones).toHaveLength(1);
      expect(payload.variaciones?.[0]?.id).toBe(101);
      expect(payload.variaciones?.[0]?.imagenIds).toEqual([3, 4, 5]);

      const committed = getCommittedImageIds(payload);
      const orphans = collectOrphanTempImageIds([88, 3], committed);
      expect(orphans).toEqual([88]);
    });

    it('sortVariacionImagenes does not mutate source array', () => {
      const source = [makeImg(2, 1, 2), makeImg(1, 1, 0)];
      const sorted = sortVariacionImagenes(source);
      expect(sorted.map((i) => i.id)).toEqual([1, 2]);
      expect(source.map((i) => i.id)).toEqual([2, 1]);
    });
  });
});
