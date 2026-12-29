import React, { useRef, useState } from 'react';
import {
  Barcode,
  Boxes,
  DollarSign,
  Package,
  Plus,
  Sparkles,
  Trash2,
  Wrench,
} from 'lucide-react';
import { toast } from 'sonner';
import type { ProductoWithDetails, VariacionImagen } from '../../api/types.ts';
import {
  useCreateProducto,
  useDeleteProductoImagen,
  useUpdateProducto,
} from '../../queries/inventario/mutations.ts';
import { Button } from '../ui/button.tsx';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog.tsx';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '../ui/field.tsx';
import { Input } from '../ui/input.tsx';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '../ui/input-group.tsx';
import { Spinner } from '../ui/spinner.tsx';
import { Switch } from '../ui/switch.tsx';
import { Textarea } from '../ui/textarea.tsx';
import { CategorySelect } from './CategorySelect.tsx';
import {
  addVariacionRow,
  buildCreateProductoPayload,
  buildUpdateProductoPayload,
  collectOrphanTempImageIds,
  createInitialProductoDraft,
  generateProductoSku,
  getCommittedImageIds,
  isSimpleMode,
  removeVariacionRow,
  setDraftEsServicio,
  setDraftTieneVariantes,
  updateVariacionField,
  updateVariacionImagenes,
  validateProductoDraft,
  type ProductoEditorDraft,
  type ProductoEditorErrors,
  type ProductoEditorMode,
} from './producto-editor-engine.ts';
import { VariacionImageManager } from './VariacionImageManager.tsx';

export interface ProductoEditorModalProps {
  isOpen: boolean;
  producto?: ProductoWithDetails | null;
  onClose: () => void;
  onSuccess?: (producto: ProductoWithDetails) => void;
}

/**
 * Modal único para crear o editar un `Producto` (físico o `Servicio`)
 * y sus `Variación`es con fotografías.
 */
export const ProductoEditorModal: React.FC<ProductoEditorModalProps> = ({
  isOpen,
  producto,
  onClose,
  onSuccess,
}) => {
  if (!isOpen) return null;

  return (
    <ProductoEditorForm
      key={producto ? `edit-${producto.id}` : 'create'}
      producto={producto ?? null}
      onClose={onClose}
      onSuccess={onSuccess}
    />
  );
};

interface ProductoEditorFormProps {
  producto: ProductoWithDetails | null;
  onClose: () => void;
  onSuccess?: (producto: ProductoWithDetails) => void;
}

const ProductoEditorForm: React.FC<ProductoEditorFormProps> = ({
  producto,
  onClose,
  onSuccess,
}) => {
  const mode: ProductoEditorMode = producto ? 'edit' : 'create';
  const createProducto = useCreateProducto();
  const updateProducto = useUpdateProducto();
  const deleteImagen = useDeleteProductoImagen();
  const tempUploadedIdsRef = useRef<Set<number>>(new Set());

  const [draft, setDraft] = useState<ProductoEditorDraft>(() =>
    createInitialProductoDraft(producto)
  );
  const [errors, setErrors] = useState<ProductoEditorErrors>({});

  const isPending = createProducto.isPending || updateProducto.isPending;
  const simpleMode = isSimpleMode(draft);
  const primaryVariacion = draft.variaciones[0];
  const skuPrefix: 'SKU' | 'SRV' = draft.esServicio === 1 ? 'SRV' : 'SKU';

  const clearErrors = (...keys: string[]) => {
    setErrors((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const key of keys) {
        if (key in next) {
          delete next[key];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  };

  const cleanupTempUploads = (idsToDelete?: number[]) => {
    const ids = idsToDelete ?? Array.from(tempUploadedIdsRef.current);
    for (const id of ids) {
      tempUploadedIdsRef.current.delete(id);
      deleteImagen.mutate(id);
    }
  };

  const handleClose = (skipCleanup = false) => {
    if (!skipCleanup) {
      cleanupTempUploads();
    }
    onClose();
  };

  const handleRemoveVariacion = (localId: string) => {
    const { draft: nextDraft, removedTempImageIds } = removeVariacionRow(
      draft,
      localId,
      tempUploadedIdsRef.current
    );
    setDraft(nextDraft);
    if (removedTempImageIds.length > 0) {
      cleanupTempUploads(removedTempImageIds);
    }
    clearErrors(
      `variant_nombre_${localId}`,
      `variant_sku_${localId}`,
      `variant_precio_${localId}`,
      `variant_stock_${localId}`,
      `variant_imagenes_${localId}`
    );
  };

  const handleVariantImagenesChange = (
    localId: string,
    nextImagenes: VariacionImagen[],
    errorKey: string
  ) => {
    setDraft((prev) => updateVariacionImagenes(prev, localId, nextImagenes));
    if (nextImagenes.length > 0) {
      clearErrors(errorKey);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const validationErrors = validateProductoDraft(draft);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      toast.error('Revisa los campos obligatorios del formulario');
      return;
    }

    setErrors({});

    try {
      if (mode === 'create') {
        const payload = buildCreateProductoPayload(draft);
        const created = await createProducto.mutateAsync(payload);
        const orphans = collectOrphanTempImageIds(
          tempUploadedIdsRef.current,
          getCommittedImageIds(payload)
        );
        tempUploadedIdsRef.current.clear();
        if (orphans.length > 0) {
          cleanupTempUploads(orphans);
        }

        toast.success(
          draft.esServicio === 1
            ? `Servicio "${created.nombre}" registrado exitosamente`
            : `Producto "${created.nombre}" guardado en inventario`
        );
        handleClose(true);
        onSuccess?.(created);
        return;
      }

      if (!producto) return;
      const payload = buildUpdateProductoPayload(draft);
      const updated = await updateProducto.mutateAsync({
        id: producto.id,
        input: payload,
      });
      const orphans = collectOrphanTempImageIds(
        tempUploadedIdsRef.current,
        getCommittedImageIds(payload)
      );
      tempUploadedIdsRef.current.clear();
      if (orphans.length > 0) {
        cleanupTempUploads(orphans);
      }

      toast.success(
        draft.esServicio === 1
          ? `Servicio "${updated.nombre}" actualizado`
          : `Producto "${updated.nombre}" actualizado`
      );
      handleClose(true);
      onSuccess?.(updated);
    } catch (err: unknown) {
      const fallback =
        mode === 'create'
          ? 'Error al crear el producto'
          : 'Error al actualizar el producto';
      const msg = err instanceof Error ? err.message : fallback;
      toast.error(msg);
    }
  };

  const entityLabel =
    draft.esServicio === 1 ? 'Servicio de Taller' : 'Producto de Inventario';
  const titleText =
    mode === 'create' ? `Nuevo ${entityLabel}` : `Editar ${entityLabel}`;
  const descriptionText =
    mode === 'create'
      ? draft.esServicio === 1
        ? 'Registra mano de obra o servicios técnicos para venta rápida o tickets.'
        : 'Registra un artículo físico para control de stock y ventas de mostrador.'
      : `Modifica los datos del catálogo, precios y variaciones de #${producto?.id}.`;

  return (
    <Dialog open onOpenChange={(open) => !open && handleClose(false)}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-primary/10 text-primary">
              {draft.esServicio === 1 ? (
                <Wrench className="size-5" />
              ) : (
                <Package className="size-5" />
              )}
            </div>
            <div>
              <DialogTitle className="text-base font-medium tracking-[-0.026em]">
                {titleText}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                {descriptionText}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4 py-2">
          {/* 1. Selector de Tipo (Físico vs Servicio) */}
          <div className="grid grid-cols-2 gap-2 p-1 bg-muted/50 rounded-lg border border-border">
            <Button
              type="button"
              variant={draft.esServicio === 0 ? 'default' : 'ghost'}
              size="sm"
              onClick={() => {
                setDraft((prev) => setDraftEsServicio(prev, 0));
                clearErrors('stockSimple', 'simpleImagenes');
              }}
              className="flex items-center justify-center gap-2 text-xs font-medium h-8"
            >
              <Package data-icon="inline-start" />
              Producto Físico
            </Button>
            <Button
              type="button"
              variant={draft.esServicio === 1 ? 'default' : 'ghost'}
              size="sm"
              onClick={() => {
                setDraft((prev) => setDraftEsServicio(prev, 1));
                clearErrors('stockSimple', 'simpleImagenes');
              }}
              className="flex items-center justify-center gap-2 text-xs font-medium h-8"
            >
              <Wrench data-icon="inline-start" />
              Servicio de Taller
            </Button>
          </div>

          {/* 2. Información General */}
          <FieldGroup className="flex flex-col gap-3">
            <Field data-invalid={Boolean(errors.nombre)}>
              <FieldLabel
                htmlFor="prod-editor-nombre"
                className="text-xs font-medium"
              >
                Nombre del {draft.esServicio === 1 ? 'Servicio' : 'Producto'}{' '}
                <span className="text-destructive">*</span>
              </FieldLabel>
              <Input
                id="prod-editor-nombre"
                placeholder={
                  draft.esServicio === 1
                    ? 'Ej. Cambio de Pantalla iPhone 11, Mantenimiento...'
                    : 'Ej. Cargador 20W USB-C, Funda uso rudo...'
                }
                value={draft.nombre}
                onChange={(e) => {
                  const value = e.target.value;
                  setDraft((prev) => ({ ...prev, nombre: value }));
                  if (value.trim()) clearErrors('nombre');
                }}
                aria-invalid={Boolean(errors.nombre)}
              />
              {errors.nombre && <FieldError>{errors.nombre}</FieldError>}
            </Field>

            <CategorySelect
              value={draft.categoriaId}
              onChange={(id) => {
                setDraft((prev) => ({ ...prev, categoriaId: id }));
                clearErrors('categoriaId');
              }}
              error={errors.categoriaId}
              required
            />

            <Field>
              <FieldLabel
                htmlFor="prod-editor-descripcion"
                className="text-xs font-medium"
              >
                Descripción (opcional)
              </FieldLabel>
              <Textarea
                id="prod-editor-descripcion"
                rows={2}
                placeholder="Detalles adicionales, especificaciones o notas de uso..."
                value={draft.descripcion}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, descripcion: e.target.value }))
                }
                className="resize-none"
              />
            </Field>
          </FieldGroup>

          {/* 3. Configuración de Precios, Stock y Variaciones */}
          {draft.esServicio === 0 && (
            <div className="flex items-center justify-between gap-3 p-3 rounded-lg border border-border bg-card/60">
              <div className="flex flex-col gap-0.5">
                <span className="text-xs font-medium text-foreground flex items-center gap-1.5">
                  <Boxes className="size-3.5 text-primary" /> Múltiples Variantes
                </span>
                <span className="text-xs text-muted-foreground">
                  Habilita si el producto tiene varios modelos, colores o calidades (OLED, OEM).
                </span>
              </div>
              <Switch
                checked={draft.tieneVariantes}
                onCheckedChange={(checked) => {
                  setDraft((prev) => setDraftTieneVariantes(prev, checked));
                  setErrors((prev) => {
                    const next: ProductoEditorErrors = {};
                    if (prev.nombre) next.nombre = prev.nombre;
                    if (prev.categoriaId) next.categoriaId = prev.categoriaId;
                    return next;
                  });
                }}
              />
            </div>
          )}

          {/* Modo Simple (Físico sin variantes o Servicio) */}
          {simpleMode && primaryVariacion && (
            <div className="flex flex-col gap-3 p-3 bg-muted/30 rounded-lg border border-border">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <Field>
                  <FieldLabel
                    htmlFor="prod-editor-sku"
                    className="text-xs font-medium"
                  >
                    SKU / Código de Barras
                  </FieldLabel>
                  <InputGroup>
                    <InputGroupAddon>
                      <Barcode className="size-3.5 text-muted-foreground" />
                    </InputGroupAddon>
                    <InputGroupInput
                      id="prod-editor-sku"
                      placeholder={
                        draft.esServicio === 1 ? 'SRV-0001' : 'Escanea o escribe'
                      }
                      value={primaryVariacion.codigo}
                      onChange={(e) =>
                        setDraft((prev) =>
                          updateVariacionField(
                            prev,
                            primaryVariacion.localId,
                            'codigo',
                            e.target.value
                          )
                        )
                      }
                      className="font-mono uppercase"
                    />
                    <InputGroupAddon align="inline-end" className="py-0 pr-1">
                      <InputGroupButton
                        size="icon-xs"
                        onClick={() =>
                          setDraft((prev) =>
                            updateVariacionField(
                              prev,
                              primaryVariacion.localId,
                              'codigo',
                              generateProductoSku(skuPrefix)
                            )
                          )
                        }
                        title="Generar SKU automático"
                        aria-label="Generar SKU automático"
                        className="text-muted-foreground hover:text-primary"
                      >
                        <Sparkles className="text-primary" />
                      </InputGroupButton>
                    </InputGroupAddon>
                  </InputGroup>
                  <FieldDescription className="text-xs">
                    Compatible con lector USB o auto-generable.
                  </FieldDescription>
                </Field>

                <Field data-invalid={Boolean(errors.precioSimple)}>
                  <FieldLabel
                    htmlFor="prod-editor-precio"
                    className="text-xs font-medium"
                  >
                    Precio de Venta ($) <span className="text-destructive">*</span>
                  </FieldLabel>
                  <InputGroup>
                    <InputGroupAddon>
                      <DollarSign className="size-3.5 text-muted-foreground" />
                    </InputGroupAddon>
                    <Input
                      id="prod-editor-precio"
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0.00"
                      value={primaryVariacion.precioBase}
                      onChange={(e) => {
                        setDraft((prev) =>
                          updateVariacionField(
                            prev,
                            primaryVariacion.localId,
                            'precioBase',
                            e.target.value
                          )
                        );
                        clearErrors('precioSimple');
                      }}
                      aria-invalid={Boolean(errors.precioSimple)}
                      className="font-mono"
                    />
                  </InputGroup>
                  {errors.precioSimple && (
                    <FieldError>{errors.precioSimple}</FieldError>
                  )}
                </Field>

                {draft.esServicio === 0 && (
                  <Field data-invalid={Boolean(errors.stockSimple)}>
                    <FieldLabel
                      htmlFor="prod-editor-stock"
                      className="text-xs font-medium"
                    >
                      {mode === 'create' ? 'Stock Inicial (uds)' : 'Stock (uds)'}{' '}
                      <span className="text-destructive">*</span>
                    </FieldLabel>
                    <Input
                      id="prod-editor-stock"
                      type="number"
                      step="1"
                      min="0"
                      placeholder="0"
                      value={primaryVariacion.stock}
                      onChange={(e) => {
                        setDraft((prev) =>
                          updateVariacionField(
                            prev,
                            primaryVariacion.localId,
                            'stock',
                            e.target.value
                          )
                        );
                        clearErrors('stockSimple');
                      }}
                      aria-invalid={Boolean(errors.stockSimple)}
                      className="font-mono"
                    />
                    {errors.stockSimple && (
                      <FieldError>{errors.stockSimple}</FieldError>
                    )}
                  </Field>
                )}
              </div>

              <VariacionImageManager
                imagenes={primaryVariacion.imagenes}
                onChange={(next) =>
                  handleVariantImagenesChange(
                    primaryVariacion.localId,
                    next,
                    'simpleImagenes'
                  )
                }
                required={draft.esServicio === 0}
                error={errors.simpleImagenes}
                onTempUploaded={(img) => tempUploadedIdsRef.current.add(img.id)}
                onTempRemoved={(id) => tempUploadedIdsRef.current.delete(id)}
              />
            </div>
          )}

          {/* Modo Múltiples Variantes */}
          {!simpleMode && (
            <div className="flex flex-col gap-2.5 p-3 bg-muted/20 rounded-lg border border-border">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-foreground">
                  Lista de Variantes ({draft.variaciones.length})
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setDraft((prev) => addVariacionRow(prev))}
                  className="text-xs"
                >
                  <Plus data-icon="inline-start" /> Añadir variante
                </Button>
              </div>

              <div className="flex flex-col gap-2.5 max-h-80 overflow-y-auto pr-1">
                {draft.variaciones.map((v) => (
                  <div
                    key={v.localId}
                    className="flex flex-col gap-2 p-2.5 rounded-md bg-card border border-border"
                  >
                    <div className="grid grid-cols-12 gap-2 items-start">
                      <div className="col-span-12 sm:col-span-4">
                        <Input
                          placeholder="Ej. OLED Original, Negro..."
                          value={v.nombre}
                          onChange={(e) => {
                            setDraft((prev) =>
                              updateVariacionField(
                                prev,
                                v.localId,
                                'nombre',
                                e.target.value
                              )
                            );
                            clearErrors(`variant_nombre_${v.localId}`);
                          }}
                          aria-invalid={Boolean(
                            errors[`variant_nombre_${v.localId}`]
                          )}
                          className="h-8"
                        />
                        {errors[`variant_nombre_${v.localId}`] && (
                          <span className="text-xs text-destructive block mt-0.5">
                            {errors[`variant_nombre_${v.localId}`]}
                          </span>
                        )}
                      </div>

                      <div className="col-span-12 sm:col-span-3">
                        <InputGroup className="h-8">
                          <InputGroupInput
                            placeholder="SKU"
                            value={v.codigo}
                            onChange={(e) => {
                              setDraft((prev) =>
                                updateVariacionField(
                                  prev,
                                  v.localId,
                                  'codigo',
                                  e.target.value
                                )
                              );
                              clearErrors(`variant_sku_${v.localId}`);
                            }}
                            aria-invalid={Boolean(
                              errors[`variant_sku_${v.localId}`]
                            )}
                            className="font-mono uppercase"
                          />
                          <InputGroupAddon
                            align="inline-end"
                            className="py-0 pr-1"
                          >
                            <InputGroupButton
                              size="icon-xs"
                              onClick={() => {
                                setDraft((prev) =>
                                  updateVariacionField(
                                    prev,
                                    v.localId,
                                    'codigo',
                                    generateProductoSku('SKU')
                                  )
                                );
                                clearErrors(`variant_sku_${v.localId}`);
                              }}
                              title="Generar SKU"
                              aria-label="Generar SKU"
                              className="text-muted-foreground hover:text-primary"
                            >
                              <Sparkles />
                            </InputGroupButton>
                          </InputGroupAddon>
                        </InputGroup>
                        {errors[`variant_sku_${v.localId}`] && (
                          <span className="text-xs text-destructive block mt-0.5">
                            {errors[`variant_sku_${v.localId}`]}
                          </span>
                        )}
                      </div>

                      <div className="col-span-5 sm:col-span-2">
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="Precio $"
                          value={v.precioBase}
                          onChange={(e) => {
                            setDraft((prev) =>
                              updateVariacionField(
                                prev,
                                v.localId,
                                'precioBase',
                                e.target.value
                              )
                            );
                            clearErrors(`variant_precio_${v.localId}`);
                          }}
                          aria-invalid={Boolean(
                            errors[`variant_precio_${v.localId}`]
                          )}
                          className="h-8 font-mono"
                        />
                        {errors[`variant_precio_${v.localId}`] && (
                          <span className="text-xs text-destructive block mt-0.5">
                            {errors[`variant_precio_${v.localId}`]}
                          </span>
                        )}
                      </div>

                      <div className="col-span-5 sm:col-span-2">
                        <Input
                          type="number"
                          step="1"
                          min="0"
                          placeholder="Stock"
                          value={v.stock}
                          onChange={(e) => {
                            setDraft((prev) =>
                              updateVariacionField(
                                prev,
                                v.localId,
                                'stock',
                                e.target.value
                              )
                            );
                            clearErrors(`variant_stock_${v.localId}`);
                          }}
                          aria-invalid={Boolean(
                            errors[`variant_stock_${v.localId}`]
                          )}
                          className="h-8 font-mono"
                        />
                        {errors[`variant_stock_${v.localId}`] && (
                          <span className="text-xs text-destructive block mt-0.5">
                            {errors[`variant_stock_${v.localId}`]}
                          </span>
                        )}
                      </div>

                      <div className="col-span-2 sm:col-span-1 flex justify-end sm:justify-center">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          disabled={draft.variaciones.length <= 1}
                          onClick={() => handleRemoveVariacion(v.localId)}
                          aria-label="Eliminar variante"
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </div>

                    <VariacionImageManager
                      compact
                      imagenes={v.imagenes}
                      onChange={(next) =>
                        handleVariantImagenesChange(
                          v.localId,
                          next,
                          `variant_imagenes_${v.localId}`
                        )
                      }
                      required
                      error={errors[`variant_imagenes_${v.localId}`]}
                      onTempUploaded={(img) =>
                        tempUploadedIdsRef.current.add(img.id)
                      }
                      onTempRemoved={(id) =>
                        tempUploadedIdsRef.current.delete(id)
                      }
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          <DialogFooter className="mt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleClose(false)}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isPending}
              className="min-w-28"
            >
              {isPending ? (
                <>
                  <Spinner data-icon="inline-start" />
                  {mode === 'create' ? 'Guardando...' : 'Actualizando...'}
                </>
              ) : mode === 'create' ? (
                `Guardar ${draft.esServicio === 1 ? 'Servicio' : 'Producto'}`
              ) : (
                'Guardar Cambios'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
