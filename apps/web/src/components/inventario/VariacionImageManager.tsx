import React, { useRef, useState } from 'react';
import { PRODUCTO_IMAGEN_LIMITS } from '@ticketflow/shared';
import { Camera, ImagePlus, Star, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import type { VariacionImagen } from '../../api/types.ts';
import { compressCatalogImageFile } from '../../lib/media-compression.ts';
import {
  useDeleteProductoImagen,
  useUploadProductoImagen,
} from '../../queries/inventario/mutations.ts';
import { Badge } from '../ui/badge.tsx';
import { Button } from '../ui/button.tsx';
import { FieldError } from '../ui/field.tsx';
import { Spinner } from '../ui/spinner.tsx';

interface VariacionImageManagerProps {
  imagenes: VariacionImagen[];
  onChange: (next: VariacionImagen[]) => void;
  required?: boolean;
  error?: string;
  disabled?: boolean;
  onTempUploaded?: (imagen: VariacionImagen) => void;
  onTempRemoved?: (imagenId: number) => void;
  compact?: boolean;
}

export const VariacionImageManager: React.FC<VariacionImageManagerProps> = ({
  imagenes,
  onChange,
  required = false,
  error,
  disabled = false,
  onTempUploaded,
  onTempRemoved,
  compact = false,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadingCount, setUploadingCount] = useState(0);

  const uploadImagen = useUploadProductoImagen();
  const deleteImagen = useDeleteProductoImagen();

  const maxImages = PRODUCTO_IMAGEN_LIMITS.MAX_IMAGES_PER_VARIACION;
  const remainingSlots = Math.max(0, maxImages - imagenes.length);
  const isBusy = uploadingCount > 0;

  const processFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) return;

    if (remainingSlots === 0) {
      toast.error(`Máximo ${maxImages} fotografías por variación.`);
      return;
    }

    const slice = files.slice(0, remainingSlots);
    if (files.length > remainingSlots) {
      toast.warning(`Solo se subirán ${remainingSlots} fotografías (límite de ${maxImages}).`);
    }

    setUploadingCount((c) => c + slice.length);
    const uploaded: VariacionImagen[] = [];

    for (const rawFile of slice) {
      try {
        const compressed = await compressCatalogImageFile(rawFile);
        const created = await uploadImagen.mutateAsync(compressed);
        uploaded.push(created);
        onTempUploaded?.(created);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'No se pudo subir la fotografía.';
        toast.error(msg);
      } finally {
        setUploadingCount((c) => Math.max(0, c - 1));
      }
    }

    if (uploaded.length > 0) {
      onChange([...imagenes, ...uploaded]);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void processFiles(e.target.files);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (disabled || remainingSlots === 0) return;
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void processFiles(e.dataTransfer.files);
    }
  };

  const handleSetPortada = (index: number) => {
    if (index <= 0 || index >= imagenes.length) return;
    const next = [...imagenes];
    const [selected] = next.splice(index, 1);
    next.unshift(selected);
    onChange(next);
  };

  const handleRemove = async (imagen: VariacionImagen) => {
    if (imagen.variacionId === null) {
      try {
        await deleteImagen.mutateAsync(imagen.id);
        onTempRemoved?.(imagen.id);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'No se pudo eliminar la fotografía.';
        toast.error(msg);
        return;
      }
    }
    onChange(imagenes.filter((item) => item.id !== imagen.id));
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-foreground">
            Fotografías ({imagenes.length}/{maxImages})
          </span>
          <Badge variant={required && imagenes.length === 0 ? 'destructive' : 'secondary'}>
            {required ? 'Mín. 1' : 'Opcional'}
          </Badge>
        </div>

        <div className="flex items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={handleFileChange}
            disabled={disabled || remainingSlots === 0}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={handleFileChange}
            disabled={disabled || remainingSlots === 0}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || remainingSlots === 0 || isBusy}
            onClick={() => fileInputRef.current?.click()}
          >
            <ImagePlus data-icon="inline-start" strokeWidth={1.75} />
            Galería
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || remainingSlots === 0 || isBusy}
            onClick={() => cameraInputRef.current?.click()}
          >
            <Camera data-icon="inline-start" strokeWidth={1.75} />
            Cámara
          </Button>
        </div>
      </div>

      {imagenes.length === 0 ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => {
            if (!disabled && !isBusy) fileInputRef.current?.click();
          }}
          className={[
            'flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed px-4 text-center motion-safe:transition-colors',
            compact ? 'py-3' : 'py-5',
            isDragging ? 'border-ring bg-muted/60' : 'border-border bg-background hover:bg-muted/40',
            error ? 'border-destructive' : '',
            disabled ? 'pointer-events-none opacity-50' : '',
          ].join(' ')}
        >
          {isBusy ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Spinner className="size-4" />
              <span>Comprimiendo y subiendo...</span>
            </div>
          ) : (
            <>
              <Upload className="size-4 text-muted-foreground" strokeWidth={1.75} />
              <p className="text-xs text-muted-foreground">
                Arrastra imágenes aquí o selecciona desde galería / cámara
              </p>
            </>
          )}
        </div>
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled && remainingSlots > 0) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={[
            'flex flex-wrap items-center gap-2 rounded-lg border p-2',
            isDragging ? 'border-ring bg-muted/40' : 'border-border bg-background',
          ].join(' ')}
        >
          {imagenes.map((img, index) => {
            const isPortada = index === 0;
            return (
              <div
                key={img.id}
                className="group relative size-16 shrink-0 overflow-hidden rounded-lg border border-border bg-muted"
              >
                <img
                  src={img.url}
                  alt={img.nombreOriginal}
                  className="size-full object-cover"
                />
                {isPortada && (
                  <Badge
                    variant="default"
                    className="absolute top-1 left-1 px-1.5 py-0 h-5 text-xs pointer-events-none"
                  >
                    Portada
                  </Badge>
                )}
                <div className="absolute inset-x-0 bottom-0 flex items-center justify-end gap-1 bg-popover/90 p-1 backdrop-blur-xl opacity-100 sm:opacity-0 sm:group-hover:opacity-100 motion-safe:transition-opacity">
                  {!isPortada && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="icon-xs"
                      className="size-6"
                      title="Establecer como portada"
                      aria-label="Establecer como portada"
                      onClick={() => handleSetPortada(index)}
                      disabled={disabled}
                    >
                      <Star strokeWidth={1.75} />
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="destructive"
                    size="icon-xs"
                    className="size-6"
                    title="Eliminar fotografía"
                    aria-label="Eliminar fotografía"
                    onClick={() => void handleRemove(img)}
                    disabled={disabled}
                  >
                    <Trash2 strokeWidth={1.75} />
                  </Button>
                </div>
              </div>
            );
          })}

          {isBusy && (
            <div className="flex size-16 shrink-0 items-center justify-center rounded-lg border border-dashed border-border bg-muted/40">
              <Spinner className="size-4" />
            </div>
          )}
        </div>
      )}

      {error && <FieldError>{error}</FieldError>}
    </div>
  );
};
