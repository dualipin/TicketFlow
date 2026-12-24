import React, { memo, useEffect, useState } from 'react';
import type { Categoria, ProductoWithDetails } from '../../api/types.ts';
import {
  getNextCarouselIndex,
  getProductCarouselSlides,
  getProductCatalogSummary,
  shouldActivateCarouselHover,
} from './pos-engine.ts';
import { Card, CardContent } from '../ui/card.tsx';
import { Button } from '../ui/button.tsx';
import { Badge } from '../ui/badge.tsx';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '../ui/input-group.tsx';
import { Spinner } from '../ui/spinner.tsx';
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  EmptyDescription,
} from '../ui/empty.tsx';
import {
  Barcode,
  Images,
  Store,
  Wrench,
  Plus,
  Layers,
  Package,
  PackageX,
  X,
} from 'lucide-react';

function readHoverCapabilities(): {
  canHover: boolean;
  prefersReducedMotion: boolean;
} {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return { canHover: false, prefersReducedMotion: false };
  }
  return {
    canHover: window.matchMedia('(hover: hover) and (pointer: fine)').matches,
    prefersReducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  };
}

interface CatalogProductCardProps {
  producto: ProductoWithDetails;
  onSelectProducto: (p: ProductoWithDetails) => void;
}

export const CatalogProductCard = memo(function CatalogProductCard({
  producto,
  onSelectProducto,
}: CatalogProductCardProps) {
  const {
    portadaUrl,
    minPrice,
    maxPrice,
    totalStock,
    esServicio,
    variacionesCount,
    agotado,
  } = getProductCatalogSummary(producto);

  const isMulti = variacionesCount > 1;
  const singleVar = variacionesCount === 1 ? producto.variaciones[0] : null;
  const slides = getProductCarouselSlides(producto);
  const [isHovering, setIsHovering] = useState(false);
  const [slideIndex, setSlideIndex] = useState(0);

  useEffect(() => {
    if (!isHovering || slides.length <= 1 || agotado) {
      return;
    }

    const timer = window.setInterval(() => {
      setSlideIndex((prev) => getNextCarouselIndex(prev, slides.length));
    }, 1200);

    return () => window.clearInterval(timer);
  }, [isHovering, slides.length, agotado]);

  const handlePointerEnter = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (agotado) return;
    const { canHover, prefersReducedMotion } = readHoverCapabilities();
    if (
      shouldActivateCarouselHover({
        slideCount: slides.length,
        pointerType: e.pointerType,
        canHover,
        prefersReducedMotion,
      })
    ) {
      setIsHovering(true);
    }
  };

  const handlePointerLeave = () => {
    setIsHovering(false);
    setSlideIndex(0);
  };

  const safeSlideIndex =
    slides.length > 0 ? slideIndex % slides.length : 0;
  const activeSlide = slides[safeSlideIndex] ?? null;

  const priceLabel =
    minPrice === maxPrice
      ? `$${minPrice.toFixed(2)}`
      : `$${minPrice.toFixed(2)} - $${maxPrice.toFixed(2)}`;

  return (
    <button
      type="button"
      onClick={() => onSelectProducto(producto)}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      onPointerCancel={handlePointerLeave}
      disabled={agotado}
      className={`p-3 rounded-xl border text-left flex flex-col justify-between gap-2.5 motion-safe:transition-colors motion-safe:duration-150 group relative ${
        agotado
          ? 'opacity-50 cursor-not-allowed bg-muted/30 border-border'
          : 'bg-card [@media(hover:hover)_and_(pointer:fine)]:hover:border-foreground/30 active:scale-[0.98] cursor-pointer border-border'
      }`}
    >
      <div className="flex flex-col gap-2 w-full">
        {/* Portada de Producto, Carrusel en Hover o Placeholder limpio */}
        <div className="relative aspect-video w-full rounded-lg border border-border bg-muted overflow-hidden flex items-center justify-center text-muted-foreground">
          {slides.length > 1 ? (
            slides.map((slide, idx) => (
              <img
                key={`${slide.url}-${idx}`}
                src={slide.url}
                alt={
                  slide.variacionNombre
                    ? `${producto.nombre} - ${slide.variacionNombre}`
                    : producto.nombre
                }
                loading="lazy"
                className={`absolute inset-0 size-full object-cover motion-safe:transition-opacity motion-safe:duration-150 ${
                  idx === safeSlideIndex
                    ? 'opacity-100'
                    : 'opacity-0 pointer-events-none'
                }`}
              />
            ))
          ) : portadaUrl ? (
            <img
              src={portadaUrl}
              alt={producto.nombre}
              loading="lazy"
              className="size-full object-cover"
            />
          ) : esServicio ? (
            <Wrench strokeWidth={1.75} className="size-6" />
          ) : (
            <Package strokeWidth={1.75} className="size-6" />
          )}

          {isHovering && isMulti && activeSlide?.variacionNombre && (
            <span className="absolute top-1.5 left-1.5 max-w-[70%] truncate rounded-md bg-popover/90 backdrop-blur-xl border border-border px-1.5 py-0.5 text-xs font-medium text-foreground pointer-events-none">
              {activeSlide.variacionNombre}
            </span>
          )}

          {(isMulti || slides.length > 1) && (
            <Badge
              variant="secondary"
              className="absolute top-1.5 right-1.5 text-xs px-1.5 py-0 h-5 gap-1 bg-popover/90 backdrop-blur-xl text-foreground border border-border pointer-events-none"
            >
              {isMulti ? (
                <span>{variacionesCount} opc.</span>
              ) : (
                <>
                  <Images strokeWidth={1.75} className="size-3" />
                  <span>{slides.length}</span>
                </>
              )}
            </Badge>
          )}

          {slides.length > 1 && (
            <div
              aria-hidden="true"
              className="absolute inset-x-2 bottom-1.5 flex items-center gap-1 rounded-full bg-popover/90 backdrop-blur-xl border border-border px-1.5 py-1 pointer-events-none"
            >
              {slides.map((slide, idx) => (
                <span
                  key={`${slide.url}-dot-${idx}`}
                  className={`h-1 flex-1 rounded-full motion-safe:transition-colors motion-safe:duration-150 ${
                    idx === safeSlideIndex
                      ? 'bg-foreground'
                      : 'bg-muted-foreground/35'
                  }`}
                />
              ))}
            </div>
          )}
        </div>

        {/* Metadatos y Estado */}
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-xs font-mono tabular-nums text-muted-foreground truncate">
            {singleVar ? singleVar.codigo : producto.categoria?.nombre ?? 'Catálogo'}
          </span>
          {esServicio ? (
            <Badge
              variant="secondary"
              className="text-xs px-2 py-0 shrink-0 h-5"
            >
              Servicio
            </Badge>
          ) : agotado ? (
            <Badge variant="destructive" className="text-xs px-2 py-0 shrink-0 h-5">
              Agotado
            </Badge>
          ) : (
            <Badge
              variant="secondary"
              className="text-xs px-2 py-0 text-muted-foreground shrink-0 h-5"
            >
              {totalStock} disp.
            </Badge>
          )}
        </div>

        <div className="flex flex-col gap-0.5">
          <div className="font-medium text-sm text-foreground line-clamp-1">
            {producto.nombre}
          </div>
          <div className="text-xs text-muted-foreground line-clamp-1">
            {singleVar
              ? singleVar.nombre
              : `${variacionesCount} variaciones disponibles`}
          </div>
        </div>
      </div>

      <div className="pt-2 border-t border-border flex items-center justify-between gap-2 w-full">
        <span className="text-sm font-medium font-mono tabular-nums text-foreground truncate">
          {priceLabel}
        </span>
        <div className="size-7 rounded-lg bg-muted text-foreground flex items-center justify-center [@media(hover:hover)_and_(pointer:fine)]:group-hover:bg-primary [@media(hover:hover)_and_(pointer:fine)]:group-hover:text-primary-foreground motion-safe:transition-colors motion-safe:duration-150 shrink-0">
          {isMulti ? (
            <Layers strokeWidth={1.75} className="size-3.5" />
          ) : (
            <Plus strokeWidth={1.75} className="size-4" />
          )}
        </div>
      </div>
    </button>
  );
});

interface PosCatalogProps {
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onBarcodeKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  tipoFilter: 'ALL' | 'FISICOS' | 'SERVICIOS';
  onTipoFilterChange: (tipo: 'ALL' | 'FISICOS' | 'SERVICIOS') => void;
  categorias: Categoria[] | undefined;
  selectedCategoriaId: number | 'ALL';
  onSelectCategoria: (id: number | 'ALL') => void;
  isLoading: boolean;
  productos: ProductoWithDetails[];
  onSelectProducto: (p: ProductoWithDetails) => void;
}

export const PosCatalog: React.FC<PosCatalogProps> = ({
  searchInputRef,
  searchQuery,
  onSearchChange,
  onBarcodeKeyDown,
  tipoFilter,
  onTipoFilterChange,
  categorias,
  selectedCategoriaId,
  onSelectCategoria,
  isLoading,
  productos,
  onSelectProducto,
}) => {
  return (
    <div className="flex flex-col gap-4">
      <Card className="p-4 rounded-xl gap-3">
        <CardContent className="p-0 flex flex-col gap-3">
          {/* Buscador con soporte de escáner de código de barras */}
          <div className="flex items-center gap-2">
            <InputGroup className="h-10 flex-1">
              <InputGroupAddon align="inline-start">
                <Barcode className="size-4.5 text-muted-foreground" />
              </InputGroupAddon>
              <InputGroupInput
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                onKeyDown={onBarcodeKeyDown}
                placeholder="Escanear código SKU o buscar por nombre (presiona Enter para agregar)..."
                autoFocus
              />
              {searchQuery ? (
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    size="icon-xs"
                    onClick={() => onSearchChange('')}
                    className="text-muted-foreground hover:text-foreground"
                    title="Limpiar búsqueda"
                    aria-label="Limpiar búsqueda"
                  >
                    <X />
                  </InputGroupButton>
                </InputGroupAddon>
              ) : (
                <InputGroupAddon align="inline-end">
                  <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-xs font-mono font-medium rounded bg-muted text-muted-foreground border border-border/60">
                    F2
                  </kbd>
                </InputGroupAddon>
              )}
            </InputGroup>
          </div>

          {/* Filtro de Tipo: Todos, Físicos, Servicios */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border/50">
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant={tipoFilter === 'ALL' ? 'default' : 'outline'}
                onClick={() => onTipoFilterChange('ALL')}
                className="text-xs px-3"
              >
                Todos
              </Button>
              <Button
                type="button"
                size="sm"
                variant={tipoFilter === 'FISICOS' ? 'default' : 'outline'}
                onClick={() => onTipoFilterChange('FISICOS')}
                className="text-xs px-3 gap-1.5"
              >
                <Store className="size-3.5" data-icon="inline-start" />
                <span>Productos Físicos</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant={tipoFilter === 'SERVICIOS' ? 'default' : 'outline'}
                onClick={() => onTipoFilterChange('SERVICIOS')}
                className="text-xs px-3 gap-1.5"
              >
                <Wrench className="size-3.5" data-icon="inline-start" />
                <span>Servicios de Taller</span>
              </Button>
            </div>

            <span className="text-xs text-muted-foreground">
              {productos.length} {productos.length === 1 ? 'producto' : 'productos'}
            </span>
          </div>

          {/* Categorías Pills */}
          {categorias && categorias.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
              <Button
                type="button"
                size="sm"
                variant={selectedCategoriaId === 'ALL' ? 'secondary' : 'ghost'}
                onClick={() => onSelectCategoria('ALL')}
                className="text-xs px-3 shrink-0"
              >
                Todas las Categorías
              </Button>
              {categorias.map((cat) => (
                <Button
                  key={cat.id}
                  type="button"
                  size="sm"
                  variant={selectedCategoriaId === cat.id ? 'secondary' : 'ghost'}
                  onClick={() => onSelectCategoria(cat.id)}
                  className="text-xs px-3 shrink-0"
                >
                  {cat.nombre}
                </Button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Grid de Productos */}
      {isLoading ? (
        <div className="p-12 flex flex-col items-center justify-center gap-2">
          <Spinner className="size-6 text-primary" />
          <span className="text-xs text-muted-foreground">Cargando catálogo...</span>
        </div>
      ) : productos.length === 0 ? (
        <Empty className="py-12">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <PackageX className="size-5" />
            </EmptyMedia>
            <EmptyTitle>No se encontraron productos</EmptyTitle>
            <EmptyDescription>
              Intenta cambiar los filtros de categoría o buscar con otro término.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {productos.map((p) => (
            <CatalogProductCard
              key={p.id}
              producto={p}
              onSelectProducto={onSelectProducto}
            />
          ))}
        </div>
      )}
    </div>
  );
};
