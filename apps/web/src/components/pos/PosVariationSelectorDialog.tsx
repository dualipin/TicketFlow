import React from 'react';
import type { ProductoWithDetails, VariacionWithProducto } from '../../api/types.ts';
import { getSortedImagenes, toVariacionWithProducto } from './pos-engine.ts';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '../ui/dialog.tsx';
import { Badge } from '../ui/badge.tsx';
import { Package, Wrench, Plus } from 'lucide-react';

interface PosVariationSelectorDialogProps {
  producto: ProductoWithDetails | null;
  isOpen: boolean;
  onClose: () => void;
  onSelectVariacion: (v: VariacionWithProducto) => void;
}

export const PosVariationSelectorDialog: React.FC<PosVariationSelectorDialogProps> = ({
  producto,
  isOpen,
  onClose,
  onSelectVariacion,
}) => {
  if (!producto) return null;

  const esServicio = Boolean(producto.esServicio);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg max-h-[85vh] flex flex-col gap-4">
        <DialogHeader>
          <DialogTitle className="text-base font-medium text-foreground">
            {producto.nombre}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Selecciona la variación para agregar al carrito
            {producto.categoria?.nombre ? ` • ${producto.categoria.nombre}` : ''}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-2.5 overflow-y-auto pr-1">
          {producto.variaciones.map((v) => {
            const agotado = !esServicio && v.stock <= 0;
            const imagenes = getSortedImagenes(v.imagenes);
            const portada = imagenes[0]?.url ?? null;

            return (
              <button
                key={v.id}
                type="button"
                disabled={agotado}
                onClick={() => {
                  onSelectVariacion(toVariacionWithProducto(producto, v));
                  onClose();
                }}
                className={`p-3 rounded-xl border text-left flex flex-col gap-2.5 motion-safe:transition-colors ${
                  agotado
                    ? 'opacity-50 cursor-not-allowed bg-muted/40 border-border'
                    : 'bg-card hover:border-foreground/30 cursor-pointer border-border'
                }`}
              >
                <div className="flex items-center gap-3">
                  {portada ? (
                    <img
                      src={portada}
                      alt={`${producto.nombre} - ${v.nombre}`}
                      className="size-14 rounded-lg border border-border object-cover shrink-0 bg-muted"
                    />
                  ) : (
                    <div className="size-14 rounded-lg border border-border bg-muted flex items-center justify-center text-muted-foreground shrink-0">
                      {esServicio ? (
                        <Wrench strokeWidth={1.75} className="size-5" />
                      ) : (
                        <Package strokeWidth={1.75} className="size-5" />
                      )}
                    </div>
                  )}

                  <div className="flex-1 min-w-0 flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-foreground truncate">
                        {v.nombre}
                      </span>
                      {esServicio ? (
                        <Badge variant="secondary" className="text-xs px-2 py-0 h-5 shrink-0">
                          Servicio
                        </Badge>
                      ) : agotado ? (
                        <Badge variant="destructive" className="text-xs px-2 py-0 h-5 shrink-0">
                          Agotado
                        </Badge>
                      ) : (
                        <Badge variant="secondary" className="text-xs px-2 py-0 h-5 shrink-0">
                          {v.stock} disp.
                        </Badge>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono tabular-nums text-muted-foreground truncate">
                        {v.codigo}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-sm font-medium font-mono tabular-nums text-foreground">
                          ${v.precioBase.toFixed(2)}
                        </span>
                        {!agotado && (
                          <div className="size-7 rounded-lg bg-muted text-foreground flex items-center justify-center">
                            <Plus strokeWidth={1.75} className="size-4" />
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {imagenes.length > 1 && (
                  <div className="flex items-center gap-1.5 pl-17">
                    {imagenes.slice(1).map((img) => (
                      <img
                        key={img.id}
                        src={img.url}
                        alt={img.nombreOriginal}
                        className="size-8 rounded-md border border-border object-cover bg-muted shrink-0"
                      />
                    ))}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
};
