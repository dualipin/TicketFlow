import React, { useRef, useState } from 'react';
import {
  useDeleteProductoImagen,
  useUpdateProducto,
} from '../../queries/inventario/mutations.ts';
import { CategorySelect } from './CategorySelect.tsx';
import { VariacionImageManager } from './VariacionImageManager.tsx';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '../ui/dialog.tsx';
import { Button } from '../ui/button.tsx';
import { Input } from '../ui/input.tsx';
import { Textarea } from '../ui/textarea.tsx';
import { FieldGroup, Field, FieldLabel, FieldDescription, FieldError } from '../ui/field.tsx';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '../ui/input-group.tsx';
import { Switch } from '../ui/switch.tsx';
import { Spinner } from '../ui/spinner.tsx';
import { toast } from 'sonner';
import {
  Package,
  Wrench,
  Sparkles,
  Barcode,
  DollarSign,
  Boxes,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  ProductoWithDetails,
  UpdateProductoInput,
  VariacionImagen,
} from '../../api/types.ts';

interface EditProductoModalProps {
  isOpen: boolean;
  onClose: () => void;
  producto: ProductoWithDetails | null;
  onSuccess?: () => void;
}

interface EditVariantRow {
  localId: string;
  id?: number;
  nombre: string;
  codigo: string;
  precioBase: string;
  stock: string;
  imagenes: VariacionImagen[];
}

function sortImagenesByOrden(imagenes: VariacionImagen[] | undefined): VariacionImagen[] {
  if (!imagenes || imagenes.length === 0) return [];
  return [...imagenes].sort((a, b) => a.orden - b.orden || a.id - b.id);
}

function buildInitialRows(producto: ProductoWithDetails): EditVariantRow[] {
  if (!producto.variaciones || producto.variaciones.length === 0) return [];
  return producto.variaciones.map((v) => ({
    localId: String(v.id),
    id: v.id,
    nombre: v.nombre,
    codigo: v.codigo,
    precioBase: String(v.precioBase),
    stock: String(v.stock),
    imagenes: sortImagenesByOrden(v.imagenes),
  }));
}

export const EditProductoModal: React.FC<EditProductoModalProps> = ({
  isOpen,
  onClose,
  producto,
  onSuccess,
}) => {
  if (!producto || !isOpen) return null;

  return (
    <EditProductoForm
      key={producto.id}
      isOpen={isOpen}
      onClose={onClose}
      producto={producto}
      onSuccess={onSuccess}
    />
  );
};

interface EditProductoFormProps {
  isOpen: boolean;
  onClose: () => void;
  producto: ProductoWithDetails;
  onSuccess?: () => void;
}

const EditProductoForm: React.FC<EditProductoFormProps> = ({
  isOpen,
  onClose,
  producto,
  onSuccess,
}) => {
  const updateProducto = useUpdateProducto();
  const deleteImagen = useDeleteProductoImagen();
  const tempUploadedIdsRef = useRef<Set<number>>(new Set());

  const initialRows = buildInitialRows(producto);
  const firstRow = initialRows[0];

  // Campos principales
  const [nombre, setNombre] = useState(producto.nombre);
  const [descripcion, setDescripcion] = useState(producto.descripcion || '');
  const [categoriaId, setCategoriaId] = useState<number | undefined>(producto.categoriaId);
  const [esServicio, setEsServicio] = useState<0 | 1>((producto.esServicio ? 1 : 0) as 0 | 1);

  // Modo Simple
  const [skuSimple, setSkuSimple] = useState(firstRow?.codigo ?? '');
  const [precioSimple, setPrecioSimple] = useState(firstRow?.precioBase ?? '');
  const [stockSimple, setStockSimple] = useState(firstRow?.stock ?? '0');
  const [simpleImagenes, setSimpleImagenes] = useState<VariacionImagen[]>(
    firstRow?.imagenes ?? []
  );

  // Modo Múltiples Variantes
  const [tieneVariantes, setTieneVariantes] = useState(
    (producto.variaciones?.length ?? 0) > 1
  );
  const [variantes, setVariantes] = useState<EditVariantRow[]>(initialRows);

  // Errores
  const [errors, setErrors] = useState<Record<string, string>>({});

  const cleanupTempUploads = () => {
    const ids = Array.from(tempUploadedIdsRef.current);
    tempUploadedIdsRef.current.clear();
    for (const id of ids) {
      deleteImagen.mutate(id);
    }
  };

  const handleClose = (skipCleanup = false) => {
    if (!skipCleanup) {
      cleanupTempUploads();
    }
    onClose();
  };

  const generateSku = (prefix = esServicio ? 'SRV' : 'SKU') => {
    const random = Math.floor(100000 + Math.random() * 900000);
    return `${prefix}-${random}`;
  };

  const handleToggleMultiVariantes = (checked: boolean) => {
    if (checked) {
      setVariantes((prev) => {
        if (prev.length === 0) {
          return [
            {
              localId: String(producto?.variaciones?.[0]?.id ?? Date.now()),
              id: producto?.variaciones?.[0]?.id,
              nombre: 'Estándar',
              codigo: skuSimple || generateSku('SKU'),
              precioBase: precioSimple,
              stock: stockSimple,
              imagenes: simpleImagenes,
            },
          ];
        }
        return prev.map((row, idx) =>
          idx === 0
            ? {
                ...row,
                codigo: skuSimple || row.codigo,
                precioBase: precioSimple || row.precioBase,
                stock: stockSimple || row.stock,
                imagenes: simpleImagenes,
              }
            : row
        );
      });
    } else if (variantes.length > 0) {
      const first = variantes[0];
      setSkuSimple(first.codigo);
      setPrecioSimple(first.precioBase);
      setStockSimple(first.stock);
      setSimpleImagenes(first.imagenes);
    }
    setTieneVariantes(checked);
  };

  const handleAddVariantRow = () => {
    setVariantes((prev) => [
      ...prev,
      {
        localId: String(Date.now()),
        nombre: '',
        codigo: generateSku('SKU'),
        precioBase: precioSimple || '',
        stock: '0',
        imagenes: [],
      },
    ]);
  };

  const handleRemoveVariantRow = (localId: string) => {
    if (variantes.length <= 1) return;
    const target = variantes.find((v) => v.localId === localId);
    if (target) {
      for (const img of target.imagenes) {
        if (img.variacionId === null && tempUploadedIdsRef.current.has(img.id)) {
          tempUploadedIdsRef.current.delete(img.id);
          deleteImagen.mutate(img.id);
        }
      }
    }
    setVariantes((prev) => prev.filter((v) => v.localId !== localId));
  };

  const handleVariantChange = (
    localId: string,
    field: 'nombre' | 'codigo' | 'precioBase' | 'stock',
    val: string
  ) => {
    setVariantes((prev) =>
      prev.map((v) => (v.localId === localId ? { ...v, [field]: val } : v))
    );
  };

  const handleVariantImagenesChange = (localId: string, nextImagenes: VariacionImagen[]) => {
    setVariantes((prev) =>
      prev.map((v) => (v.localId === localId ? { ...v, imagenes: nextImagenes } : v))
    );
    if (nextImagenes.length > 0 && errors[`variant_imagenes_${localId}`]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[`variant_imagenes_${localId}`];
        return next;
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!producto) return;

    const newErrors: Record<string, string> = {};

    if (!nombre.trim()) {
      newErrors.nombre = 'El nombre es obligatorio';
    }

    if (!categoriaId) {
      newErrors.categoriaId = 'Selecciona o crea una categoría';
    }

    if (esServicio === 1 || !tieneVariantes) {
      const precioNum = Number(precioSimple);
      if (Number.isNaN(precioNum) || precioNum < 0) {
        newErrors.precioSimple = 'Ingresa un precio válido';
      }
      if (esServicio === 0) {
        const stockNum = Number(stockSimple);
        if (Number.isNaN(stockNum) || stockNum < 0) {
          newErrors.stockSimple = 'Ingresa una cantidad de stock válida';
        }
        if (simpleImagenes.length < 1) {
          newErrors.simpleImagenes = 'Sube al menos 1 fotografía para el producto físico';
        }
      }
    } else {
      if (variantes.length === 0) {
        newErrors.variantes = 'Debes mantener al menos una variante';
      }
      const seenSkus = new Set<string>();
      for (const [index, v] of variantes.entries()) {
        if (!v.nombre.trim()) {
          newErrors[`variant_nombre_${v.localId}`] = `Falta el nombre en la variante #${index + 1}`;
        }
        const skuTrimmed = v.codigo.trim().toUpperCase();
        if (!skuTrimmed) {
          newErrors[`variant_sku_${v.localId}`] = `Falta el SKU en la variante #${index + 1}`;
        } else if (seenSkus.has(skuTrimmed)) {
          newErrors[`variant_sku_${v.localId}`] = `SKU duplicado '${skuTrimmed}'`;
        } else {
          seenSkus.add(skuTrimmed);
        }
        const p = Number(v.precioBase);
        if (Number.isNaN(p) || p < 0) {
          newErrors[`variant_precio_${v.localId}`] = `Precio inválido en la variante #${index + 1}`;
        }
        if (v.imagenes.length < 1) {
          newErrors[`variant_imagenes_${v.localId}`] = `Sube al menos 1 fotografía en la variante #${index + 1}`;
        }
      }
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      toast.error('Revisa los campos obligatorios del formulario');
      return;
    }

    setErrors({});

    try {
      const payload: UpdateProductoInput = {
        nombre: nombre.trim(),
        categoriaId: categoriaId!,
        descripcion: descripcion.trim() || null,
        esServicio,
      };

      if (esServicio === 1 || !tieneVariantes) {
        // En modo simple, si había 1 variante la preservamos con su id
        const singleVarId = producto.variaciones?.[0]?.id;
        payload.variaciones = [
          {
            id: singleVarId,
            codigo: skuSimple.trim().toUpperCase() || generateSku(esServicio ? 'SRV' : 'SKU'),
            nombre: esServicio ? 'Servicio Estándar' : 'Estándar',
            precioBase: Number(precioSimple || 0),
            stock: esServicio ? 0 : Math.max(0, Math.floor(Number(stockSimple || 0))),
            imagenIds: simpleImagenes.map((img) => img.id),
          },
        ];
      } else {
        payload.variaciones = variantes.map((v) => ({
          id: v.id,
          nombre: v.nombre.trim(),
          codigo: v.codigo.trim().toUpperCase(),
          precioBase: Number(v.precioBase || 0),
          stock: Math.max(0, Math.floor(Number(v.stock || 0))),
          imagenIds: v.imagenes.map((img) => img.id),
        }));
      }

      const res = await updateProducto.mutateAsync({
        id: producto.id,
        input: payload,
      });

      tempUploadedIdsRef.current.clear();
      toast.success(`Producto "${res.nombre}" actualizado`);
      handleClose(true);
      onSuccess?.();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al actualizar el producto';
      toast.error(msg);
    }
  };

  if (!producto) return null;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose(false)}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-primary/10 text-primary">
              {esServicio ? <Wrench className="size-5" /> : <Package className="size-5" />}
            </div>
            <div>
              <DialogTitle className="text-base font-medium tracking-[-0.026em]">
                Editar {esServicio ? 'Servicio de Taller' : 'Producto de Inventario'}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Modifica los datos del catálogo, precios y variaciones de #{producto.id}.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4 py-2">
          {/* 1. Selector de Tipo */}
          <div className="grid grid-cols-2 gap-2 p-1 bg-muted/50 rounded-lg border border-border">
            <Button
              type="button"
              variant={esServicio === 0 ? 'default' : 'ghost'}
              size="sm"
              onClick={() => {
                setEsServicio(0);
              }}
              className="flex items-center justify-center gap-2 text-xs font-medium h-8"
            >
              <Package data-icon="inline-start" />
              Producto Físico
            </Button>
            <Button
              type="button"
              variant={esServicio === 1 ? 'default' : 'ghost'}
              size="sm"
              onClick={() => {
                if (tieneVariantes) {
                  handleToggleMultiVariantes(false);
                }
                setEsServicio(1);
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
              <FieldLabel htmlFor="edit-prod-nombre" className="text-xs font-medium">
                Nombre del {esServicio ? 'Servicio' : 'Producto'}{' '}
                <span className="text-destructive">*</span>
              </FieldLabel>
              <Input
                id="edit-prod-nombre"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                aria-invalid={Boolean(errors.nombre)}
              />
              {errors.nombre && <FieldError>{errors.nombre}</FieldError>}
            </Field>

            <CategorySelect
              value={categoriaId}
              onChange={(id) => {
                setCategoriaId(id);
                if (errors.categoriaId) {
                  setErrors((prev) => {
                    const next = { ...prev };
                    delete next.categoriaId;
                    return next;
                  });
                }
              }}
              error={errors.categoriaId}
              required
            />

            <Field>
              <FieldLabel htmlFor="edit-prod-descripcion" className="text-xs font-medium">
                Descripción (opcional)
              </FieldLabel>
              <Textarea
                id="edit-prod-descripcion"
                rows={2}
                value={descripcion}
                onChange={(e) => setDescripcion(e.target.value)}
                className="resize-none"
              />
            </Field>
          </FieldGroup>

          {/* 3. Variaciones & Precios */}
          {esServicio === 0 && (
            <div className="flex items-center justify-between gap-3 p-3 rounded-lg border border-border bg-card/60">
              <div className="flex flex-col gap-0.5">
                <span className="text-xs font-medium text-foreground flex items-center gap-1.5">
                  <Boxes className="size-3.5 text-primary" /> Múltiples Variantes
                </span>
                <span className="text-xs text-muted-foreground">
                  Habilita si el producto tiene varios modelos, colores o calidades.
                </span>
              </div>
              <Switch
                checked={tieneVariantes}
                onCheckedChange={handleToggleMultiVariantes}
              />
            </div>
          )}

          {/* Modo Simple */}
          {(esServicio === 1 || !tieneVariantes) && (
            <div className="flex flex-col gap-3 p-3 bg-muted/30 rounded-lg border border-border">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <Field data-invalid={Boolean(errors.skuSimple)}>
                  <FieldLabel htmlFor="edit-prod-sku" className="text-xs font-medium">
                    SKU / Código de Barras
                  </FieldLabel>
                  <InputGroup>
                    <InputGroupAddon>
                      <Barcode className="size-3.5 text-muted-foreground" />
                    </InputGroupAddon>
                    <InputGroupInput
                      id="edit-prod-sku"
                      value={skuSimple}
                      onChange={(e) => setSkuSimple(e.target.value)}
                      aria-invalid={Boolean(errors.skuSimple)}
                      className="font-mono uppercase"
                    />
                    <InputGroupAddon align="inline-end" className="py-0 pr-1">
                      <InputGroupButton
                        size="icon-xs"
                        onClick={() => setSkuSimple(generateSku(esServicio ? 'SRV' : 'SKU'))}
                        title="Generar SKU"
                        aria-label="Generar SKU"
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
                  <FieldLabel htmlFor="edit-prod-precio" className="text-xs font-medium">
                    Precio de Venta ($) <span className="text-destructive">*</span>
                  </FieldLabel>
                  <InputGroup>
                    <InputGroupAddon>
                      <DollarSign className="size-3.5 text-muted-foreground" />
                    </InputGroupAddon>
                    <Input
                      id="edit-prod-precio"
                      type="number"
                      step="0.01"
                      min="0"
                      value={precioSimple}
                      onChange={(e) => setPrecioSimple(e.target.value)}
                      aria-invalid={Boolean(errors.precioSimple)}
                      className="font-mono"
                    />
                  </InputGroup>
                  {errors.precioSimple && <FieldError>{errors.precioSimple}</FieldError>}
                </Field>

                {esServicio === 0 && (
                  <Field data-invalid={Boolean(errors.stockSimple)}>
                    <FieldLabel htmlFor="edit-prod-stock" className="text-xs font-medium">
                      Stock (uds) <span className="text-destructive">*</span>
                    </FieldLabel>
                    <Input
                      id="edit-prod-stock"
                      type="number"
                      step="1"
                      min="0"
                      value={stockSimple}
                      onChange={(e) => setStockSimple(e.target.value)}
                      aria-invalid={Boolean(errors.stockSimple)}
                      className="font-mono"
                    />
                    {errors.stockSimple && <FieldError>{errors.stockSimple}</FieldError>}
                  </Field>
                )}
              </div>

              <VariacionImageManager
                imagenes={simpleImagenes}
                onChange={(next) => {
                  setSimpleImagenes(next);
                  if (next.length > 0 && errors.simpleImagenes) {
                    setErrors((prev) => {
                      const copy = { ...prev };
                      delete copy.simpleImagenes;
                      return copy;
                    });
                  }
                }}
                required={esServicio === 0}
                error={errors.simpleImagenes}
                onTempUploaded={(img) => tempUploadedIdsRef.current.add(img.id)}
                onTempRemoved={(id) => tempUploadedIdsRef.current.delete(id)}
              />
            </div>
          )}

          {/* Modo Múltiples Variantes */}
          {esServicio === 0 && tieneVariantes && (
            <div className="flex flex-col gap-2.5 p-3 bg-muted/20 rounded-lg border border-border">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-foreground">
                  Lista de Variantes ({variantes.length})
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAddVariantRow}
                  className="text-xs"
                >
                  <Plus data-icon="inline-start" /> Añadir variante
                </Button>
              </div>

              <div className="flex flex-col gap-2.5 max-h-80 overflow-y-auto pr-1">
                {variantes.map((v) => (
                  <div
                    key={v.localId}
                    className="flex flex-col gap-2 p-2.5 rounded-md bg-card border border-border"
                  >
                    <div className="grid grid-cols-12 gap-2 items-center">
                      <div className="col-span-12 sm:col-span-4">
                        <Input
                          placeholder="Nombre de variante"
                          value={v.nombre}
                          onChange={(e) => handleVariantChange(v.localId, 'nombre', e.target.value)}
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
                            onChange={(e) => handleVariantChange(v.localId, 'codigo', e.target.value)}
                            className="font-mono uppercase"
                          />
                          <InputGroupAddon align="inline-end" className="py-0 pr-1">
                            <InputGroupButton
                              size="icon-xs"
                              onClick={() => handleVariantChange(v.localId, 'codigo', generateSku('SKU'))}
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
                          onChange={(e) => handleVariantChange(v.localId, 'precioBase', e.target.value)}
                          className="h-8 font-mono"
                        />
                      </div>

                      <div className="col-span-5 sm:col-span-2">
                        <Input
                          type="number"
                          step="1"
                          min="0"
                          placeholder="Stock"
                          value={v.stock}
                          onChange={(e) => handleVariantChange(v.localId, 'stock', e.target.value)}
                          className="h-8 font-mono"
                        />
                      </div>

                      <div className="col-span-2 sm:col-span-1 flex justify-end sm:justify-center">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          disabled={variantes.length <= 1}
                          onClick={() => handleRemoveVariantRow(v.localId)}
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
                      onChange={(next) => handleVariantImagenesChange(v.localId, next)}
                      required
                      error={errors[`variant_imagenes_${v.localId}`]}
                      onTempUploaded={(img) => tempUploadedIdsRef.current.add(img.id)}
                      onTempRemoved={(id) => tempUploadedIdsRef.current.delete(id)}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          <DialogFooter className="mt-2">
            <Button type="button" variant="outline" size="sm" onClick={() => handleClose(false)}>
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={updateProducto.isPending}
              className="min-w-28"
            >
              {updateProducto.isPending ? (
                <>
                  <Spinner data-icon="inline-start" />
                  Actualizando...
                </>
              ) : (
                <>Guardar Cambios</>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
