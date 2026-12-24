import type {
  CartItem,
  Cliente,
  MetodoPagoVenta,
  ProductoWithDetails,
  Variacion,
  VariacionImagen,
  VariacionWithProducto,
} from '../../api/types.ts';

export function getSortedImagenes(imagenes?: VariacionImagen[]): VariacionImagen[] {
  if (!imagenes || imagenes.length === 0) return [];
  return [...imagenes].sort((a, b) => a.orden - b.orden || a.id - b.id);
}

export function getVariationPortadaUrl(v: Pick<Variacion, 'imagenes'>): string | null {
  const sorted = getSortedImagenes(v.imagenes);
  return sorted[0]?.url ?? null;
}

/**
 * Calcula los totales globales del carrito de compra de manera determinista.
 */
export function calculateCartTotals(cart: CartItem[]): {
  totalCart: number;
  totalItemsCount: number;
} {
  const totalCart = cart.reduce(
    (acc, item) => acc + item.precioUnit * item.cantidad,
    0
  );
  const totalItemsCount = cart.reduce((acc, item) => acc + item.cantidad, 0);

  return {
    totalCart: Math.round(totalCart * 100) / 100,
    totalItemsCount,
  };
}

/**
 * Agrega una variación al carrito validando stock para productos físicos.
 * Los servicios de taller (esServicio) no restringen existencias.
 */
export function addItemToCart(
  cart: CartItem[],
  v: VariacionWithProducto
): CartItem[] {
  const esServicio = Boolean(v.producto.esServicio);

  // Si es producto físico y no tiene inventario, rechazar adición
  if (!esServicio && v.stock <= 0) {
    return cart;
  }

  const existingIndex = cart.findIndex((item) => item.variacionId === v.id);

  if (existingIndex >= 0) {
    const item = cart[existingIndex];
    // No superar existencias para productos físicos
    if (!esServicio && item.cantidad >= v.stock) {
      return cart;
    }

    const updated = [...cart];
    updated[existingIndex] = {
      ...item,
      cantidad: item.cantidad + 1,
    };
    return updated;
  }

  // Nueva partida
  const newItem: CartItem = {
    variacionId: v.id,
    productoId: v.productoId,
    productoNombre: v.producto.nombre,
    variacionNombre: v.nombre,
    codigo: v.codigo,
    esServicio,
    precioBase: v.precioBase,
    precioUnit: v.precioBase,
    cantidad: 1,
    stockActual: v.stock,
    isOfferPrice: false,
    imagenUrl: getVariationPortadaUrl(v),
  };

  return [...cart, newItem];
}

/**
 * Modifica la cantidad de una partida existente.
 * Si la cantidad llega a 0 o menor, se remueve la partida.
 * No permite exceder el inventario físico disponible.
 */
export function updateItemQuantity(
  cart: CartItem[],
  variacionId: number,
  delta: number
): CartItem[] {
  return cart
    .map((item) => {
      if (item.variacionId === variacionId) {
        const newQty = item.cantidad + delta;
        if (newQty <= 0) return null;
        if (!item.esServicio && newQty > item.stockActual) return item;
        return { ...item, cantidad: newQty };
      }
      return item;
    })
    .filter(Boolean) as CartItem[];
}

/**
 * Actualiza el precio unitario pactado para una partida.
 * Clampa a 0 y activa la bandera isOfferPrice si difiere del precio base.
 */
export function updateItemPrice(
  cart: CartItem[],
  variacionId: number,
  newPrice: number
): CartItem[] {
  const clamped = Number.isNaN(newPrice) ? 0 : Math.max(0, newPrice);

  return cart.map((item) => {
    if (item.variacionId === variacionId) {
      return {
        ...item,
        precioUnit: clamped,
        isOfferPrice: clamped !== item.precioBase,
      };
    }
    return item;
  });
}

/**
 * Acumula denominaciones de billetes físicos de forma aditiva.
 */
export function accumulateQuickCash(current: number, bill: number): number {
  const validCurrent = Number.isNaN(current) ? 0 : Math.max(0, current);
  const validBill = Number.isNaN(bill) ? 0 : Math.max(0, bill);
  return validCurrent + validBill;
}

/**
 * Calcula el cambio a entregar o faltante en efectivo.
 */
export function calculateChange(total: number, received: number): number {
  const validTotal = Number.isNaN(total) ? 0 : total;
  const validReceived = Number.isNaN(received) ? 0 : received;
  return Math.round((validReceived - validTotal) * 100) / 100;
}

/**
 * Valida un desglose de pago mixto (Efectivo + Tarjeta/Transferencia).
 */
export function validateSplitPayment(
  total: number,
  cashPart: number,
  cardPart: number
): {
  isValid: boolean;
  diff: number;
  changeOwed: number;
} {
  if (
    Number.isNaN(total) ||
    Number.isNaN(cashPart) ||
    Number.isNaN(cardPart) ||
    cashPart < 0 ||
    cardPart < 0 ||
    total <= 0
  ) {
    return { isValid: false, diff: total, changeOwed: 0 };
  }

  const combined = cashPart + cardPart;
  const diff = Math.round((total - combined) * 100) / 100;

  if (diff > 0) {
    // Falta dinero para cubrir el total
    return { isValid: false, diff, changeOwed: 0 };
  }

  // Si el efectivo entregado supera la porción requerida
  const changeOwed = Math.max(0, Math.round((combined - total) * 100) / 100);
  return { isValid: true, diff: 0, changeOwed };
}


export interface HeldCart {
  id: string;
  timestamp: string;
  label: string;
  items: CartItem[];
  selectedCliente: Cliente | null;
  metodoPago: MetodoPagoVenta;
  notasVenta: string;
  total: number;
}

/**
 * Pone en espera el carrito actual y limita el historial de espera a un máximo de 5 carritos.
 */
export function holdCurrentCart(
  heldCarts: HeldCart[],
  currentCart: CartItem[],
  cliente: Cliente | null,
  metodoPago: MetodoPagoVenta,
  notasVenta: string
): {
  newHeldCarts: HeldCart[];
  newHeldItem: HeldCart;
} {
  const { totalCart, totalItemsCount } = calculateCartTotals(currentCart);
  const clienteName = cliente ? cliente.nombre : 'Público en General';
  const id = `hold_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const now = new Date();
  const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const newHeldItem: HeldCart = {
    id,
    timestamp: now.toISOString(),
    label: `${clienteName} (${totalItemsCount} arts • $${totalCart.toFixed(2)}) - ${timeStr}`,
    items: [...currentCart],
    selectedCliente: cliente ? { ...cliente } : null,
    metodoPago,
    notasVenta,
    total: totalCart,
  };

  const newHeldCarts = [newHeldItem, ...heldCarts].slice(0, 5);
  return { newHeldCarts, newHeldItem };
}

/**
 * Recupera un carrito en espera por ID y lo remueve de la lista de espera.
 */
export function restoreHeldCart(
  heldCarts: HeldCart[],
  holdId: string
): {
  remainingCarts: HeldCart[];
  restored: HeldCart | null;
} {
  const found = heldCarts.find((c) => c.id === holdId) || null;
  const remainingCarts = heldCarts.filter((c) => c.id !== holdId);
  return { remainingCarts, restored: found };
}

/**
 * Elimina un carrito en espera sin restaurarlo.
 */
export function deleteHeldCart(
  heldCarts: HeldCart[],
  holdId: string
): HeldCart[] {
  return heldCarts.filter((c) => c.id !== holdId);
}

export interface CatalogFilterOptions {
  tipoFilter: 'ALL' | 'FISICOS' | 'SERVICIOS';
  categoriaId: number | 'ALL';
  searchQuery: string;
}

/**
 * Filtra productos activos del catálogo por tipo (físico/servicio), categoría y búsqueda
 * en nombre, descripción o código/nombre de cualquiera de sus variaciones.
 */
export function filterCatalogProducts(
  productos: ProductoWithDetails[],
  { tipoFilter, categoriaId, searchQuery }: CatalogFilterOptions
): ProductoWithDetails[] {
  const q = searchQuery.trim().toLowerCase();

  return productos.filter((p) => {
    if (p.activo === 0) return false;

    if (tipoFilter === 'FISICOS' && Boolean(p.esServicio)) return false;
    if (tipoFilter === 'SERVICIOS' && !p.esServicio) return false;

    if (categoriaId !== 'ALL' && p.categoriaId !== categoriaId) return false;

    if (!q) return true;

    if (p.nombre.toLowerCase().includes(q)) return true;
    if (p.descripcion && p.descripcion.toLowerCase().includes(q)) return true;

    return p.variaciones.some(
      (v) =>
        v.codigo.toLowerCase().includes(q) ||
        v.nombre.toLowerCase().includes(q)
    );
  });
}

export interface ProductCatalogSummary {
  portadaUrl: string | null;
  minPrice: number;
  maxPrice: number;
  totalStock: number;
  esServicio: boolean;
  variacionesCount: number;
  agotado: boolean;
}

/**
 * Resume la información de un Producto agrupado para su tarjeta en el catálogo del POS.
 */
export function getProductCatalogSummary(
  producto: ProductoWithDetails
): ProductCatalogSummary {
  const esServicio = Boolean(producto.esServicio);
  const variaciones = producto.variaciones ?? [];
  const variacionesCount = variaciones.length;

  let portadaUrl: string | null = null;
  for (const v of variaciones) {
    const candidate = getVariationPortadaUrl(v);
    if (candidate) {
      portadaUrl = candidate;
      break;
    }
  }

  let minPrice = 0;
  let maxPrice = 0;
  let totalStock = 0;

  if (variacionesCount > 0) {
    minPrice = variaciones[0].precioBase;
    maxPrice = variaciones[0].precioBase;
    for (const v of variaciones) {
      if (v.precioBase < minPrice) minPrice = v.precioBase;
      if (v.precioBase > maxPrice) maxPrice = v.precioBase;
      totalStock += v.stock;
    }
  }

  const agotado =
    !esServicio &&
    (variacionesCount === 0 || variaciones.every((v) => v.stock <= 0));

  return {
    portadaUrl,
    minPrice,
    maxPrice,
    totalStock,
    esServicio,
    variacionesCount,
    agotado,
  };
}

/**
 * Convierte una Variación perteneciente a un ProductoWithDetails en VariacionWithProducto.
 */
export function toVariacionWithProducto(
  producto: ProductoWithDetails,
  variacion: Variacion
): VariacionWithProducto {
  return {
    ...variacion,
    producto: {
      id: producto.id,
      categoriaId: producto.categoriaId,
      nombre: producto.nombre,
      descripcion: producto.descripcion,
      esServicio: producto.esServicio,
      activo: producto.activo,
      createdAt: producto.createdAt,
      updatedAt: producto.updatedAt,
    },
  };
}

/**
 * Busca coincidencia exacta (insensible a mayúsculas) de SKU en productos activos.
 */
export function findExactSkuVariacion(
  productos: ProductoWithDetails[],
  rawCode: string
): VariacionWithProducto | null {
  const code = rawCode.trim().toUpperCase();
  if (!code) return null;

  for (const p of productos) {
    if (p.activo === 0) continue;
    const matched = p.variaciones.find(
      (v) => v.codigo.toUpperCase() === code
    );
    if (matched) {
      return toVariacionWithProducto(p, matched);
    }
  }

  return null;
}

export interface ProductCarouselSlide {
  url: string;
  variacionNombre: string | null;
}

/**
 * Construye los slides del carrusel para una tarjeta de Producto en el POS:
 * - Producto con >= 2 variaciones: una portada por cada variación que tenga al menos 1 foto.
 * - Producto con 1 variación (simple o servicio): todas sus fotos ordenadas por orden ASC, id ASC.
 * - Producto legado o servicio sin fotos: arreglo vacío.
 */
export function getProductCarouselSlides(
  producto: ProductoWithDetails
): ProductCarouselSlide[] {
  const variaciones = producto.variaciones ?? [];
  if (variaciones.length === 0) return [];

  if (variaciones.length >= 2) {
    const slides: ProductCarouselSlide[] = [];
    for (const v of variaciones) {
      const portada = getVariationPortadaUrl(v);
      if (portada) {
        slides.push({ url: portada, variacionNombre: v.nombre });
      }
    }
    return slides;
  }

  return getSortedImagenes(variaciones[0].imagenes).map((img) => ({
    url: img.url,
    variacionNombre: null,
  }));
}

export interface CarouselHoverGateInput {
  slideCount: number;
  pointerType: string;
  canHover: boolean;
  prefersReducedMotion: boolean;
}

/**
 * Habilita el carrusel automático en hover únicamente para mouse real en dispositivos
 * con capacidad de hover fino, más de 1 slide y sin preferencia de movimiento reducido.
 */
export function shouldActivateCarouselHover({
  slideCount,
  pointerType,
  canHover,
  prefersReducedMotion,
}: CarouselHoverGateInput): boolean {
  return (
    slideCount > 1 &&
    pointerType === 'mouse' &&
    canHover &&
    !prefersReducedMotion
  );
}

/**
 * Calcula el siguiente índice cíclico del carrusel, devolviendo 0 cuando hay <= 1 slide.
 */
export function getNextCarouselIndex(
  currentIndex: number,
  slideCount: number
): number {
  if (slideCount <= 1) return 0;
  const safeIndex = currentIndex < 0 ? 0 : currentIndex;
  return (safeIndex + 1) % slideCount;
}
