import React, { useRef, useState } from 'react';
import {
  useCreateProducto,
  useDeleteProductoImagen,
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
import type { CreateProductoInput, VariacionImagen } from '../../api/types.ts';

interface CreateProductoModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

interface VariantRow {
  id: string;
  nombre: string;
  codigo: string;
  precioBase: string;
  stock: string;
  imagenes: VariacionImagen[];
}

export const CreateProductoModal: React.FC<CreateProductoModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const createProducto = useCreateProducto();
  const deleteImagen = useDeleteProductoImagen();
  const tempUploadedIdsRef = useRef<Set<number>>(new Set());

  // Tipo: 0 = Físico, 1 = Servicio
  const [esServicio, setEsServicio] = useState<0 | 1>(0);

  // Campos principales
  const [nombre, setNombre] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [categoriaId, setCategoriaId] = useState<number | undefined>();

  // Modo Simple
  const [skuSimple, setSkuSimple] = useState('');
  const [precioSimple, setPrecioSimple] = useState('');
  const [stockSimple, setStockSimple] = useState('0');
  const [simpleImagenes, setSimpleImagenes] = useState<VariacionImagen[]>([]);

  // Modo Múltiples Variantes
  const [tieneVariantes, setTieneVariantes] = useState(false);
  const [variantes, setVariantes] = useState<VariantRow[]>(() => [
    {
      id: '1',
      nombre: 'Estándar',
      codigo: 'SKU-' + Math.floor(100000 + Math.random() * 900000),
      precioBase: '',
      stock: '0',
      imagenes: [],
    },
  ]);

  // Validaciones
  const [errors, setErrors] = useState<Record<string, string>>({});

  const generateSku = (prefix = esServicio ? 'SRV' : 'SKU') => {
    const random = Math.floor(100000 + Math.random() * 900000);
    return `${prefix}-${random}`;
  };

  const cleanupTempUploads = () => {
    const ids = Array.from(tempUploadedIdsRef.current);
    tempUploadedIdsRef.current.clear();
    for (const id of ids) {
      deleteImagen.mutate(id);
    }
  };

  const resetForm = () => {
    setEsServicio(0);
    setNombre('');
    setDescripcion('');
    setCategoriaId(undefined);
    setSkuSimple('');
    setPrecioSimple('');
    setStockSimple('0');
    setSimpleImagenes([]);
    setTieneVariantes(false);
    setVariantes([
      {
        id: '1',
        nombre: 'Estándar',
        codigo: generateSku('SKU'),
        precioBase: '',
        stock: '0',
        imagenes: [],
      },
    ]);
    setErrors({});
  };

  const handleClose = (skipCleanup = false) => {
    if (!skipCleanup) {
      cleanupTempUploads();
    }
    resetForm();
    onClose();
  };

  const handleAddVariantRow = () => {
    setVariantes((prev) => [
      ...prev,
      {
        id: String(Date.now()),
        nombre: '',
        codigo: generateSku('SKU'),
        precioBase: precioSimple || '',
        stock: '0',
        imagenes: [],
      },
    ]);
  };

  const handleRemoveVariantRow = (id: string) => {
    if (variantes.length <= 1) return;
    const target = variantes.find((v) => v.id === id);
    if (target) {
      for (const img of target.imagenes) {
        if (img.variacionId === null && tempUploadedIdsRef.current.has(img.id)) {
          tempUploadedIdsRef.current.delete(img.id);
          deleteImagen.mutate(img.id);
        }
      }
    }
    setVariantes((prev) => prev.filter((v) => v.id !== id));
  };

  const handleVariantChange = (
    id: string,
    field: 'nombre' | 'codigo' | 'precioBase' | 'stock',
    val: string
  ) => {
    setVariantes((prev) =>
      prev.map((v) => (v.id === id ? { ...v, [field]: val } : v))
    );
  };

  const handleVariantImagenesChange = (id: string, nextImagenes: VariacionImagen[]) => {
    setVariantes((prev) =>
      prev.map((v) => (v.id === id ? { ...v, imagenes: nextImagenes } : v))
    );
    if (nextImagenes.length > 0 && errors[`variant_imagenes_${id}`]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[`variant_imagenes_${id}`];
        return next;
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const newErrors: Record<string, string> = {};

    if (!nombre.trim()) {
      newErrors.nombre = 'El nombre es obligatorio';
    }

    if (!categoriaId) {
      newErrors.categoriaId = 'Selecciona o crea una categoría';
    }

    // Validar según modo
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
      // Modo variantes múltiples
      if (variantes.length === 0) {
        newErrors.variantes = 'Debes agregar al menos una variante';
      }
      const seenSkus = new Set<string>();
      for (const [index, v] of variantes.entries()) {
        if (!v.nombre.trim()) {
          newErrors[`variant_nombre_${v.id}`] = `Falta el nombre en la variante #${index + 1}`;
        }
        const skuTrimmed = v.codigo.trim().toUpperCase();
        if (!skuTrimmed) {
          newErrors[`variant_sku_${v.id}`] = `Falta el SKU en la variante #${index + 1}`;
        } else if (seenSkus.has(skuTrimmed)) {
          newErrors[`variant_sku_${v.id}`] = `SKU duplicado '${skuTrimmed}'`;
        } else {
          seenSkus.add(skuTrimmed);
        }
        const p = Number(v.precioBase);
        if (Number.isNaN(p) || p < 0) {
          newErrors[`variant_precio_${v.id}`] = `Precio inválido en la variante #${index + 1}`;
        }
        if (v.imagenes.length < 1) {
          newErrors[`variant_imagenes_${v.id}`] = `Sube al menos 1 fotografía en la variante #${index + 1}`;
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
      const payload: CreateProductoInput = {
        nombre: nombre.trim(),
        categoriaId: categoriaId!,
        descripcion: descripcion.trim() || null,
        esServicio,
      };

      if (esServicio === 1 || !tieneVariantes) {
        payload.codigo = skuSimple.trim() || generateSku(esServicio ? 'SRV' : 'SKU');
        payload.nombreVariacion = esServicio ? 'Servicio Estándar' : 'Estándar';
        payload.precioBase = Number(precioSimple || 0);
        payload.stock = esServicio ? 0 : Math.max(0, Math.floor(Number(stockSimple || 0)));
        payload.imagenIds = simpleImagenes.map((img) => img.id);
      } else {
        payload.variaciones = variantes.map((v) => ({
          nombre: v.nombre.trim(),
          codigo: v.codigo.trim().toUpperCase(),
          precioBase: Number(v.precioBase || 0),
          stock: Math.max(0, Math.floor(Number(v.stock || 0))),
          imagenIds: v.imagenes.map((img) => img.id),
        }));
      }

      const res = await createProducto.mutateAsync(payload);
      tempUploadedIdsRef.current.clear();
      toast.success(
        esServicio
          ? `Servicio "${res.nombre}" registrado exitosamente`
          : `Producto "${res.nombre}" guardado en inventario`
      );
      handleClose(true);
      onSuccess?.();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al crear el producto';
      toast.error(msg);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-primary/10 text-primary">
              {esServicio ? <Wrench className="size-5" /> : <Package className="size-5" />}
            </div>
            <div>
              <DialogTitle className="text-base font-medium tracking-[-0.026em]">
                {esServicio ? 'Nuevo Servicio de Taller' : 'Nuevo Producto de Inventario'}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                {esServicio
                  ? 'Registra mano de obra o servicios técnicos para venta rápida o tickets.'
                  : 'Registra un artículo físico para control de stock y ventas de mostrador.'}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4 py-2">
          {/* 1. Selector de Tipo (Físico vs Servicio) */}
          <div className="grid grid-cols-2 gap-2 p-1 bg-muted/50 rounded-lg border border-border">
            <Button
              type="button"
              variant={esServicio === 0 ? 'default' : 'ghost'}
              size="sm"
              onClick={() => {
                setEsServicio(0);
                setTieneVariantes(false);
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
                setEsServicio(1);
                setTieneVariantes(false);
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
              <FieldLabel htmlFor="prod-nombre" className="text-xs font-medium">
                Nombre del {esServicio ? 'Servicio' : 'Producto'}{' '}
                <span className="text-destructive">*</span>
              </FieldLabel>
              <Input
                id="prod-nombre"
                placeholder={
                  esServicio
                    ? 'Ej. Cambio de Pantalla iPhone 11, Mantenimiento...'
                    : 'Ej. Cargador 20W USB-C, Funda uso rudo...'
                }
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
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
              <FieldLabel htmlFor="prod-descripcion" className="text-xs font-medium">
                Descripción (opcional)
              </FieldLabel>
              <Textarea
                id="prod-descripcion"
                rows={2}
                placeholder="Detalles adicionales, especificaciones o notas de uso..."
                value={descripcion}
                onChange={(e) => setDescripcion(e.target.value)}
                className="resize-none"
              />
            </Field>
          </FieldGroup>

          {/* 3. Configuración de Precios, Stock y Variaciones */}
          {esServicio === 0 && (
            <div className="flex items-center justify-between gap-3 p-3 rounded-lg border border-border bg-card/60">
              <div className="flex flex-col gap-0.5">
                <span className="text-xs font-medium text-foreground flex items-center gap-1.5">
                  <Boxes className="size-3.5 text-primary" /> Múltiples Variantes
                </span>
                <span className="text-xs text-muted-foreground">
                  Habilita si el producto tiene varios colores, tallas o calidades (OLED, OEM).
                </span>
              </div>
              <Switch
                checked={tieneVariantes}
                onCheckedChange={(checked) => setTieneVariantes(checked)}
              />
            </div>
          )}

          {/* Modo Simple (Físico sin variantes o Servicio) */}
          {(esServicio === 1 || !tieneVariantes) && (
            <div className="flex flex-col gap-3 p-3 bg-muted/30 rounded-lg border border-border">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {/* SKU / Código de barras */}
                <Field data-invalid={Boolean(errors.sku)}>
                  <FieldLabel htmlFor="prod-sku" className="text-xs font-medium">
                    SKU / Código de Barras
                  </FieldLabel>
                  <InputGroup>
                    <InputGroupAddon>
                      <Barcode className="size-3.5 text-muted-foreground" />
                    </InputGroupAddon>
                    <InputGroupInput
                      id="prod-sku"
                      placeholder={esServicio ? 'SRV-0001' : 'Escanea o escribe'}
                      value={skuSimple}
                      onChange={(e) => setSkuSimple(e.target.value)}
                      className="font-mono uppercase"
                    />
                    <InputGroupAddon align="inline-end" className="py-0 pr-1">
                      <InputGroupButton
                        size="icon-xs"
                        onClick={() => setSkuSimple(generateSku(esServicio ? 'SRV' : 'SKU'))}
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

                {/* Precio Base */}
                <Field data-invalid={Boolean(errors.precioSimple)}>
                  <FieldLabel htmlFor="prod-precio" className="text-xs font-medium">
                    Precio de Venta ($) <span className="text-destructive">*</span>
                  </FieldLabel>
                  <InputGroup>
                    <InputGroupAddon>
                      <DollarSign className="size-3.5 text-muted-foreground" />
                    </InputGroupAddon>
                    <Input
                      id="prod-precio"
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0.00"
                      value={precioSimple}
                      onChange={(e) => setPrecioSimple(e.target.value)}
                      className="font-mono"
                    />
                  </InputGroup>
                  {errors.precioSimple && <FieldError>{errors.precioSimple}</FieldError>}
                </Field>

                {/* Stock Inicial (solo físico) */}
                {esServicio === 0 && (
                  <Field data-invalid={Boolean(errors.stockSimple)}>
                    <FieldLabel htmlFor="prod-stock" className="text-xs font-medium">
                      Stock Inicial (uds) <span className="text-destructive">*</span>
                    </FieldLabel>
                    <Input
                      id="prod-stock"
                      type="number"
                      step="1"
                      min="0"
                      placeholder="0"
                      value={stockSimple}
                      onChange={(e) => setStockSimple(e.target.value)}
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

          {/* Modo Múltiples Variantes (Ticket 03) */}
          {esServicio === 0 && tieneVariantes && (
            <div className="flex flex-col gap-2.5 p-3 bg-muted/20 rounded-lg border border-border">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">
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
                    key={v.id}
                    className="flex flex-col gap-2 p-2.5 rounded-md bg-card border border-border"
                  >
                    <div className="grid grid-cols-12 gap-2 items-center">
                      {/* Nombre de variante */}
                      <div className="col-span-12 sm:col-span-4">
                        <Input
                          placeholder="Ej. OLED Original, Negro..."
                          value={v.nombre}
                          onChange={(e) => handleVariantChange(v.id, 'nombre', e.target.value)}
                          className="h-8"
                        />
                        {errors[`variant_nombre_${v.id}`] && (
                          <span className="text-xs text-destructive block mt-0.5">
                            {errors[`variant_nombre_${v.id}`]}
                          </span>
                        )}
                      </div>

                      {/* SKU */}
                      <div className="col-span-12 sm:col-span-3">
                        <InputGroup className="h-8">
                          <InputGroupInput
                            placeholder="SKU"
                            value={v.codigo}
                            onChange={(e) => handleVariantChange(v.id, 'codigo', e.target.value)}
                            className="font-mono uppercase"
                          />
                          <InputGroupAddon align="inline-end" className="py-0 pr-1">
                            <InputGroupButton
                              size="icon-xs"
                              onClick={() => handleVariantChange(v.id, 'codigo', generateSku('SKU'))}
                              title="Generar SKU"
                              aria-label="Generar SKU"
                              className="text-muted-foreground hover:text-primary"
                            >
                              <Sparkles />
                            </InputGroupButton>
                          </InputGroupAddon>
                        </InputGroup>
                        {errors[`variant_sku_${v.id}`] && (
                          <span className="text-xs text-destructive block mt-0.5">
                            {errors[`variant_sku_${v.id}`]}
                          </span>
                        )}
                      </div>

                      {/* Precio */}
                      <div className="col-span-5 sm:col-span-2">
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="Precio $"
                          value={v.precioBase}
                          onChange={(e) => handleVariantChange(v.id, 'precioBase', e.target.value)}
                          className="h-8 font-mono"
                        />
                      </div>

                      {/* Stock */}
                      <div className="col-span-5 sm:col-span-2">
                        <Input
                          type="number"
                          step="1"
                          min="0"
                          placeholder="Stock"
                          value={v.stock}
                          onChange={(e) => handleVariantChange(v.id, 'stock', e.target.value)}
                          className="h-8 font-mono"
                        />
                      </div>

                      {/* Eliminar */}
                      <div className="col-span-2 sm:col-span-1 flex justify-end sm:justify-center">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          disabled={variantes.length <= 1}
                          onClick={() => handleRemoveVariantRow(v.id)}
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
                      onChange={(next) => handleVariantImagenesChange(v.id, next)}
                      required
                      error={errors[`variant_imagenes_${v.id}`]}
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
              disabled={createProducto.isPending}
              className="min-w-28"
            >
              {createProducto.isPending ? (
                <>
                  <Spinner data-icon="inline-start" className="size-3.5" />
                  Guardando...
                </>
              ) : (
                <>Guardar {esServicio ? 'Servicio' : 'Producto'}</>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
