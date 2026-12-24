import { describe, expect, it } from 'bun:test';
import type {
  CartItem,
  ProductoWithDetails,
  VariacionWithProducto,
} from '../../api/types.ts';
import {
  calculateCartTotals,
  addItemToCart,
  updateItemQuantity,
  updateItemPrice,
  accumulateQuickCash,
  calculateChange,
  validateSplitPayment,
  holdCurrentCart,
  restoreHeldCart,
  deleteHeldCart,
  filterCatalogProducts,
  getProductCatalogSummary,
  findExactSkuVariacion,
  getProductCarouselSlides,
  shouldActivateCarouselHover,
  getNextCarouselIndex,
} from './pos-engine.ts';

const mockPhysicalVariacion: VariacionWithProducto = {
  id: 10,
  productoId: 1,
  codigo: 'DISP-IP12-OLED',
  nombre: 'Pantalla OLED Premium',
  precioBase: 1200,
  stock: 3,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  producto: {
    id: 1,
    categoriaId: 1,
    nombre: 'Pantalla iPhone 12',
    descripcion: null,
    esServicio: 0,
    activo: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
};

const mockOutOfStockVariacion: VariacionWithProducto = {
  ...mockPhysicalVariacion,
  id: 11,
  codigo: 'BATT-IP12-OEM',
  stock: 0,
};

const mockServiceVariacion: VariacionWithProducto = {
  id: 20,
  productoId: 2,
  codigo: 'SRV-DIAG-01',
  nombre: 'Revisión y Limpieza Ultrasónica',
  precioBase: 250,
  stock: 0, // Services can have 0 stock
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  producto: {
    id: 2,
    categoriaId: 2,
    nombre: 'Servicio Técnico Especializado',
    descripcion: null,
    esServicio: 1,
    activo: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
};

describe('POS Engine - Financial & Cart Domain Rules', () => {
  describe('calculateCartTotals', () => {
    it('returns zero totals for an empty cart', () => {
      const result = calculateCartTotals([]);
      expect(result).toEqual({ totalCart: 0, totalItemsCount: 0 });
    });

    it('correctly calculates subtotal and item count for multiple items', () => {
      const items: CartItem[] = [
        {
          variacionId: 1,
          productoId: 1,
          productoNombre: 'Funda',
          variacionNombre: 'Negra',
          codigo: 'FND-01',
          esServicio: false,
          precioBase: 100,
          precioUnit: 100,
          cantidad: 2,
          stockActual: 10,
          isOfferPrice: false,
        },
        {
          variacionId: 2,
          productoId: 2,
          productoNombre: 'Instalación',
          variacionNombre: 'Mano de Obra',
          codigo: 'SRV-01',
          esServicio: true,
          precioBase: 150,
          precioUnit: 120, // Discounted
          cantidad: 1,
          stockActual: 0,
          isOfferPrice: true,
        },
      ];

      const result = calculateCartTotals(items);
      expect(result.totalCart).toBe(320); // 2*100 + 1*120
      expect(result.totalItemsCount).toBe(3);
    });
  });

  describe('addItemToCart', () => {
    it('adds a new physical item when stock is available', () => {
      const initialCart: CartItem[] = [];
      const updated = addItemToCart(initialCart, mockPhysicalVariacion);

      expect(updated).toHaveLength(1);
      expect(updated[0]).toMatchObject({
        variacionId: 10,
        cantidad: 1,
        precioUnit: 1200,
        precioBase: 1200,
        esServicio: false,
        stockActual: 3,
        isOfferPrice: false,
      });
    });

    it('rejects adding physical item with zero stock', () => {
      const initialCart: CartItem[] = [];
      const updated = addItemToCart(initialCart, mockOutOfStockVariacion);
      expect(updated).toHaveLength(0);
    });

    it('increments quantity when existing physical item is under stock limit', () => {
      const initialCart: CartItem[] = [
        {
          variacionId: 10,
          productoId: 1,
          productoNombre: 'Pantalla iPhone 12',
          variacionNombre: 'Pantalla OLED Premium',
          codigo: 'DISP-IP12-OLED',
          esServicio: false,
          precioBase: 1200,
          precioUnit: 1200,
          cantidad: 2,
          stockActual: 3,
          isOfferPrice: false,
        },
      ];

      const updated = addItemToCart(initialCart, mockPhysicalVariacion);
      expect(updated).toHaveLength(1);
      expect(updated[0].cantidad).toBe(3);
    });

    it('prevents adding physical item beyond available stock', () => {
      const initialCart: CartItem[] = [
        {
          variacionId: 10,
          productoId: 1,
          productoNombre: 'Pantalla iPhone 12',
          variacionNombre: 'Pantalla OLED Premium',
          codigo: 'DISP-IP12-OLED',
          esServicio: false,
          precioBase: 1200,
          precioUnit: 1200,
          cantidad: 3,
          stockActual: 3,
          isOfferPrice: false,
        },
      ];

      const updated = addItemToCart(initialCart, mockPhysicalVariacion);
      expect(updated[0].cantidad).toBe(3); // Did not exceed 3
    });

    it('allows service items to be added regardless of stock count', () => {
      const initialCart: CartItem[] = [];
      const updated = addItemToCart(initialCart, mockServiceVariacion);
      expect(updated).toHaveLength(1);
      expect(updated[0].esServicio).toBe(true);
      expect(updated[0].cantidad).toBe(1);

      // Increment service
      const secondAdd = addItemToCart(updated, mockServiceVariacion);
      expect(secondAdd[0].cantidad).toBe(2);
    });

    it('populates imagenUrl from the first variation image ordered by orden, or null when absent', () => {
      const withImages: VariacionWithProducto = {
        ...mockPhysicalVariacion,
        imagenes: [
          {
            id: 2,
            variacionId: 10,
            url: '/uploads/productos/secondary.webp',
            nombreOriginal: 'secondary.webp',
            mimeType: 'image/webp',
            tamanoBytes: 1200,
            orden: 1,
          },
          {
            id: 1,
            variacionId: 10,
            url: '/uploads/productos/portada.webp',
            nombreOriginal: 'portada.webp',
            mimeType: 'image/webp',
            tamanoBytes: 1000,
            orden: 0,
          },
        ],
      };

      const withPhotoCart = addItemToCart([], withImages);
      expect(withPhotoCart[0].imagenUrl).toBe('/uploads/productos/portada.webp');

      const withoutPhotoCart = addItemToCart([], mockServiceVariacion);
      expect(withoutPhotoCart[0].imagenUrl).toBeNull();
    });
  });

  describe('updateItemQuantity', () => {
    const baseCart: CartItem[] = [
      {
        variacionId: 10,
        productoId: 1,
        productoNombre: 'Item 10',
        variacionNombre: 'V10',
        codigo: 'C10',
        esServicio: false,
        precioBase: 100,
        precioUnit: 100,
        cantidad: 2,
        stockActual: 3,
        isOfferPrice: false,
      },
    ];

    it('increments quantity within stock limits', () => {
      const updated = updateItemQuantity(baseCart, 10, 1);
      expect(updated[0].cantidad).toBe(3);
    });

    it('does not exceed stock limit for physical items', () => {
      const updated = updateItemQuantity(baseCart, 10, 5);
      expect(updated[0].cantidad).toBe(2); // Preserves existing because delta would breach stock
    });

    it('decrements quantity', () => {
      const updated = updateItemQuantity(baseCart, 10, -1);
      expect(updated[0].cantidad).toBe(1);
    });

    it('removes item when quantity reaches zero or negative', () => {
      const updated = updateItemQuantity(baseCart, 10, -2);
      expect(updated).toHaveLength(0);
    });
  });

  describe('updateItemPrice', () => {
    const baseCart: CartItem[] = [
      {
        variacionId: 10,
        productoId: 1,
        productoNombre: 'Item 10',
        variacionNombre: 'V10',
        codigo: 'C10',
        esServicio: false,
        precioBase: 100,
        precioUnit: 100,
        cantidad: 1,
        stockActual: 5,
        isOfferPrice: false,
      },
    ];

    it('updates price and marks isOfferPrice true when different from precioBase', () => {
      const updated = updateItemPrice(baseCart, 10, 80);
      expect(updated[0].precioUnit).toBe(80);
      expect(updated[0].isOfferPrice).toBe(true);
    });

    it('restores isOfferPrice false when price equals precioBase', () => {
      const updated = updateItemPrice(baseCart, 10, 100);
      expect(updated[0].precioUnit).toBe(100);
      expect(updated[0].isOfferPrice).toBe(false);
    });

    it('clamps negative prices to zero', () => {
      const updated = updateItemPrice(baseCart, 10, -50);
      expect(updated[0].precioUnit).toBe(0);
    });
  });

  describe('accumulateQuickCash', () => {
    it('adds physical bill denomination to current received amount', () => {
      expect(accumulateQuickCash(0, 100)).toBe(100);
      expect(accumulateQuickCash(100, 200)).toBe(300);
      expect(accumulateQuickCash(300, 500)).toBe(800);
      expect(accumulateQuickCash(800, 1000)).toBe(1800);
    });

    it('handles floating point or NaN inputs gracefully', () => {
      expect(accumulateQuickCash(Number.NaN, 100)).toBe(100);
    });
  });

  describe('calculateChange', () => {
    it('calculates positive change when cash received exceeds total', () => {
      expect(calculateChange(450, 500)).toBe(50);
    });

    it('calculates zero change on exact cash', () => {
      expect(calculateChange(500, 500)).toBe(0);
    });

    it('calculates negative difference (shortfall) when received cash is insufficient', () => {
      expect(calculateChange(500, 300)).toBe(-200);
    });
  });

  describe('validateSplitPayment (MIXTO)', () => {
    it('validates true when cash + card equals total', () => {
      const res = validateSplitPayment(1000, 400, 600);
      expect(res.isValid).toBe(true);
      expect(res.diff).toBe(0);
    });

    it('validates false when combined payment is less than total', () => {
      const res = validateSplitPayment(1000, 400, 500);
      expect(res.isValid).toBe(false);
      expect(res.diff).toBe(100); // 100 missing
    });

    it('handles surplus cash while matching required split', () => {
      // Customer pays 600 card, but gives 500 in cash for a 400 cash obligation
      const res = validateSplitPayment(1000, 500, 600);
      expect(res.isValid).toBe(true);
      expect(res.changeOwed).toBe(100);
    });

    it('rejects negative or NaN amounts', () => {
      expect(validateSplitPayment(1000, -100, 1100).isValid).toBe(false);
      expect(validateSplitPayment(1000, Number.NaN, 500).isValid).toBe(false);
    });
  });

  describe('Hold Cart (Carritos en Espera)', () => {
    const sampleItem: CartItem = {
      variacionId: 10,
      productoId: 1,
      productoNombre: 'Item 10',
      variacionNombre: 'V10',
      codigo: 'C10',
      esServicio: false,
      precioBase: 100,
      precioUnit: 100,
      cantidad: 2,
      stockActual: 5,
      isOfferPrice: false,
    };

    it('parks active cart and limits maximum held carts to 5', () => {
      let heldList: any[] = [];
      for (let i = 1; i <= 6; i++) {
        const { newHeldCarts } = holdCurrentCart(
          heldList,
          [sampleItem],
          { id: i, nombre: `Cliente ${i}`, telefono: '123', notas: null, createdAt: '', updatedAt: '' },
          'EFECTIVO',
          `Nota ${i}`
        );
        heldList = newHeldCarts;
      }

      // Max 5 items capped
      expect(heldList).toHaveLength(5);
      expect(heldList[0].label).toContain('Cliente 6');
    });

    it('restores held cart by id and removes it from held list', () => {
      const { newHeldCarts, newHeldItem } = holdCurrentCart(
        [],
        [sampleItem],
        null,
        'TARJETA',
        'Notas'
      );

      const { remainingCarts, restored } = restoreHeldCart(newHeldCarts, newHeldItem.id);
      expect(remainingCarts).toHaveLength(0);
      expect(restored).not.toBeNull();
      expect(restored?.items).toHaveLength(1);
      expect(restored?.items[0].variacionId).toBe(10);
      expect(restored?.metodoPago).toBe('TARJETA');
    });

    it('deletes held cart without restoring', () => {
      const { newHeldCarts, newHeldItem } = holdCurrentCart(
        [],
        [sampleItem],
        null,
        'EFECTIVO',
        ''
      );

      const remaining = deleteHeldCart(newHeldCarts, newHeldItem.id);
      expect(remaining).toHaveLength(0);
    });
  });

  describe('Grouped Catalog & Barcode Lookup', () => {
    const mockCatalog: ProductoWithDetails[] = [
      {
        id: 1,
        categoriaId: 10,
        nombre: 'Funda Silicona iPhone 15',
        descripcion: 'Protección suave interior microfibra',
        esServicio: 0,
        activo: 1,
        categoria: { id: 10, nombre: 'Accesorios', descripcion: null },
        variaciones: [
          {
            id: 101,
            productoId: 1,
            codigo: 'FND-IP15-NEG',
            nombre: 'Negro Mate',
            precioBase: 250,
            stock: 4,
            imagenes: [
              {
                id: 1,
                variacionId: 101,
                url: '/uploads/productos/funda-negra-2.webp',
                nombreOriginal: '2.webp',
                mimeType: 'image/webp',
                tamanoBytes: 1000,
                orden: 1,
              },
              {
                id: 2,
                variacionId: 101,
                url: '/uploads/productos/funda-negra-1.webp',
                nombreOriginal: '1.webp',
                mimeType: 'image/webp',
                tamanoBytes: 1000,
                orden: 0,
              },
            ],
          },
          {
            id: 102,
            productoId: 1,
            codigo: 'FND-IP15-AZL',
            nombre: 'Azul Marino',
            precioBase: 280,
            stock: 0,
            imagenes: [],
          },
        ],
      },
      {
        id: 2,
        categoriaId: 20,
        nombre: 'Cambio de Batería',
        descripcion: 'Instalación de batería nueva en laboratorio',
        esServicio: 1,
        activo: 1,
        categoria: { id: 20, nombre: 'Reparaciones', descripcion: null },
        variaciones: [
          {
            id: 201,
            productoId: 2,
            codigo: 'SRV-BAT-01',
            nombre: 'Mano de obra',
            precioBase: 450,
            stock: 0,
            imagenes: [],
          },
        ],
      },
      {
        id: 3,
        categoriaId: 10,
        nombre: 'Cable USB-C Archivado',
        descripcion: 'Descontinuado',
        esServicio: 0,
        activo: 0,
        categoria: { id: 10, nombre: 'Accesorios', descripcion: null },
        variaciones: [
          {
            id: 301,
            productoId: 3,
            codigo: 'CBL-OLD',
            nombre: 'Estándar',
            precioBase: 120,
            stock: 5,
            imagenes: [],
          },
        ],
      },
    ];

    describe('filterCatalogProducts', () => {
      it('excludes archived products and filters by tipoFilter and categoriaId', () => {
        const allActive = filterCatalogProducts(mockCatalog, {
          tipoFilter: 'ALL',
          categoriaId: 'ALL',
          searchQuery: '',
        });
        expect(allActive.map((p) => p.id)).toEqual([1, 2]);

        const fisicos = filterCatalogProducts(mockCatalog, {
          tipoFilter: 'FISICOS',
          categoriaId: 'ALL',
          searchQuery: '',
        });
        expect(fisicos.map((p) => p.id)).toEqual([1]);

        const servicios = filterCatalogProducts(mockCatalog, {
          tipoFilter: 'SERVICIOS',
          categoriaId: 'ALL',
          searchQuery: '',
        });
        expect(servicios.map((p) => p.id)).toEqual([2]);

        const byCategory = filterCatalogProducts(mockCatalog, {
          tipoFilter: 'ALL',
          categoriaId: 20,
          searchQuery: '',
        });
        expect(byCategory.map((p) => p.id)).toEqual([2]);
      });

      it('matches searchQuery against producto nombre, descripcion, and variation codigo/nombre', () => {
        expect(
          filterCatalogProducts(mockCatalog, {
            tipoFilter: 'ALL',
            categoriaId: 'ALL',
            searchQuery: '  microfibra ',
          }).map((p) => p.id)
        ).toEqual([1]);

        expect(
          filterCatalogProducts(mockCatalog, {
            tipoFilter: 'ALL',
            categoriaId: 'ALL',
            searchQuery: 'fnd-ip15-azl',
          }).map((p) => p.id)
        ).toEqual([1]);

        expect(
          filterCatalogProducts(mockCatalog, {
            tipoFilter: 'ALL',
            categoriaId: 'ALL',
            searchQuery: 'azul marino',
          }).map((p) => p.id)
        ).toEqual([1]);

        expect(
          filterCatalogProducts(mockCatalog, {
            tipoFilter: 'ALL',
            categoriaId: 'ALL',
            searchQuery: 'batería',
          }).map((p) => p.id)
        ).toEqual([2]);
      });
    });

    describe('getProductCatalogSummary', () => {
      it('computes portadaUrl, price range, totalStock, and agotado=false when at least one variation has stock', () => {
        const summary = getProductCatalogSummary(mockCatalog[0]);
        expect(summary).toEqual({
          portadaUrl: '/uploads/productos/funda-negra-1.webp',
          minPrice: 250,
          maxPrice: 280,
          totalStock: 4,
          esServicio: false,
          variacionesCount: 2,
          agotado: false,
        });
      });

      it('falls back to another variation image when the first variation has no images and marks agotado=true only when all physical variations have 0 stock', () => {
        const allOutOfStock: ProductoWithDetails = {
          ...mockCatalog[0],
          variaciones: [
            { ...mockCatalog[0].variaciones[1], stock: 0, imagenes: [] },
            {
              ...mockCatalog[0].variaciones[0],
              stock: 0,
              imagenes: [
                {
                  id: 9,
                  variacionId: 101,
                  url: '/uploads/productos/fallback.webp',
                  nombreOriginal: 'fallback.webp',
                  mimeType: 'image/webp',
                  tamanoBytes: 900,
                  orden: 0,
                },
              ],
            },
          ],
        };

        const summary = getProductCatalogSummary(allOutOfStock);
        expect(summary.portadaUrl).toBe('/uploads/productos/fallback.webp');
        expect(summary.totalStock).toBe(0);
        expect(summary.agotado).toBe(true);
      });

      it('never marks a service as agotado and returns null portadaUrl when no images exist', () => {
        const summary = getProductCatalogSummary(mockCatalog[1]);
        expect(summary).toEqual({
          portadaUrl: null,
          minPrice: 450,
          maxPrice: 450,
          totalStock: 0,
          esServicio: true,
          variacionesCount: 1,
          agotado: false,
        });
      });
    });

    describe('findExactSkuVariacion', () => {
      it('finds exact case-insensitive SKU match across active products and returns VariacionWithProducto', () => {
        const match = findExactSkuVariacion(mockCatalog, '  fnd-ip15-azl ');
        expect(match).not.toBeNull();
        expect(match?.id).toBe(102);
        expect(match?.producto.id).toBe(1);
        expect(match?.producto.nombre).toBe('Funda Silicona iPhone 15');
      });

      it('ignores archived products and returns null for empty or partial codes', () => {
        expect(findExactSkuVariacion(mockCatalog, 'CBL-OLD')).toBeNull();
        expect(findExactSkuVariacion(mockCatalog, 'FND-IP15')).toBeNull();
        expect(findExactSkuVariacion(mockCatalog, '   ')).toBeNull();
      });
    });

    describe('Carousel Slides & Hover Gating', () => {
      it('returns all photos ordered by orden ASC, id ASC with variacionNombre=null for a simple product (1 variacion)', () => {
        const simpleMultiPhoto: ProductoWithDetails = {
          id: 10,
          categoriaId: 10,
          nombre: 'Mica Cristal Templado',
          descripcion: null,
          esServicio: 0,
          activo: 1,
          variaciones: [
            {
              id: 501,
              productoId: 10,
              codigo: 'MICA-15',
              nombre: 'Estándar',
              precioBase: 150,
              stock: 10,
              imagenes: [
                {
                  id: 30,
                  variacionId: 501,
                  url: '/uploads/productos/mica-3.webp',
                  nombreOriginal: '3.webp',
                  mimeType: 'image/webp',
                  tamanoBytes: 500,
                  orden: 1,
                },
                {
                  id: 20,
                  variacionId: 501,
                  url: '/uploads/productos/mica-2.webp',
                  nombreOriginal: '2.webp',
                  mimeType: 'image/webp',
                  tamanoBytes: 500,
                  orden: 1,
                },
                {
                  id: 10,
                  variacionId: 501,
                  url: '/uploads/productos/mica-1.webp',
                  nombreOriginal: '1.webp',
                  mimeType: 'image/webp',
                  tamanoBytes: 500,
                  orden: 0,
                },
              ],
            },
          ],
        };

        const slides = getProductCarouselSlides(simpleMultiPhoto);
        expect(slides).toEqual([
          { url: '/uploads/productos/mica-1.webp', variacionNombre: null },
          { url: '/uploads/productos/mica-2.webp', variacionNombre: null },
          { url: '/uploads/productos/mica-3.webp', variacionNombre: null },
        ]);
      });

      it('returns one portada slide per variacion that has photos with variacionNombre for products with >= 2 variaciones', () => {
        const multiVarProduct: ProductoWithDetails = {
          id: 11,
          categoriaId: 10,
          nombre: 'Funda MagSafe',
          descripcion: null,
          esServicio: 0,
          activo: 1,
          variaciones: [
            {
              id: 601,
              productoId: 11,
              codigo: 'FND-MAG-NEG',
              nombre: 'Negro',
              precioBase: 300,
              stock: 5,
              imagenes: [
                {
                  id: 2,
                  variacionId: 601,
                  url: '/uploads/productos/negro-2.webp',
                  nombreOriginal: 'n2.webp',
                  mimeType: 'image/webp',
                  tamanoBytes: 500,
                  orden: 1,
                },
                {
                  id: 1,
                  variacionId: 601,
                  url: '/uploads/productos/negro-portada.webp',
                  nombreOriginal: 'n1.webp',
                  mimeType: 'image/webp',
                  tamanoBytes: 500,
                  orden: 0,
                },
              ],
            },
            {
              id: 602,
              productoId: 11,
              codigo: 'FND-MAG-SIN',
              nombre: 'Sin Foto',
              precioBase: 300,
              stock: 2,
              imagenes: [],
            },
            {
              id: 603,
              productoId: 11,
              codigo: 'FND-MAG-ROJ',
              nombre: 'Rojo',
              precioBase: 320,
              stock: 3,
              imagenes: [
                {
                  id: 3,
                  variacionId: 603,
                  url: '/uploads/productos/rojo-portada.webp',
                  nombreOriginal: 'r1.webp',
                  mimeType: 'image/webp',
                  tamanoBytes: 500,
                  orden: 0,
                },
              ],
            },
          ],
        };

        const slides = getProductCarouselSlides(multiVarProduct);
        expect(slides).toEqual([
          { url: '/uploads/productos/negro-portada.webp', variacionNombre: 'Negro' },
          { url: '/uploads/productos/rojo-portada.webp', variacionNombre: 'Rojo' },
        ]);
      });

      it('returns empty array for legacy or service products with 0 photos', () => {
        expect(getProductCarouselSlides(mockCatalog[1])).toEqual([]);
        const noVariaciones: ProductoWithDetails = {
          ...mockCatalog[1],
          variaciones: [],
        };
        expect(getProductCarouselSlides(noVariaciones)).toEqual([]);
      });

      it('gates carousel hover strictly to mouse pointers with hover support, >1 slide, and no reduced motion', () => {
        expect(
          shouldActivateCarouselHover({
            slideCount: 3,
            pointerType: 'mouse',
            canHover: true,
            prefersReducedMotion: false,
          })
        ).toBe(true);

        // Touch / pen pointers must not activate hover carousel (iOS sticky hover protection)
        expect(
          shouldActivateCarouselHover({
            slideCount: 3,
            pointerType: 'touch',
            canHover: true,
            prefersReducedMotion: false,
          })
        ).toBe(false);
        expect(
          shouldActivateCarouselHover({
            slideCount: 3,
            pointerType: 'pen',
            canHover: true,
            prefersReducedMotion: false,
          })
        ).toBe(false);

        // Non-hoverable devices
        expect(
          shouldActivateCarouselHover({
            slideCount: 3,
            pointerType: 'mouse',
            canHover: false,
            prefersReducedMotion: false,
          })
        ).toBe(false);

        // prefers-reduced-motion: reduce
        expect(
          shouldActivateCarouselHover({
            slideCount: 3,
            pointerType: 'mouse',
            canHover: true,
            prefersReducedMotion: true,
          })
        ).toBe(false);

        // Single or zero slides
        expect(
          shouldActivateCarouselHover({
            slideCount: 1,
            pointerType: 'mouse',
            canHover: true,
            prefersReducedMotion: false,
          })
        ).toBe(false);
        expect(
          shouldActivateCarouselHover({
            slideCount: 0,
            pointerType: 'mouse',
            canHover: true,
            prefersReducedMotion: false,
          })
        ).toBe(false);
      });

      it('wraps carousel index cyclically and returns 0 when slideCount <= 1', () => {
        expect(getNextCarouselIndex(0, 3)).toBe(1);
        expect(getNextCarouselIndex(1, 3)).toBe(2);
        expect(getNextCarouselIndex(2, 3)).toBe(0);
        expect(getNextCarouselIndex(0, 1)).toBe(0);
        expect(getNextCarouselIndex(2, 0)).toBe(0);
      });
    });
  });
});
