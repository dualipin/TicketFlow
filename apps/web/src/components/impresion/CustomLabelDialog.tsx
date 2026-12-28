import React, { useState } from 'react';
import { toast } from 'sonner';
import { AlertCircle, Plus, Printer, QrCode, Trash2 } from 'lucide-react';
import {
  selectImpresoraPorRol,
  useImpresoras,
  usePrintEtiquetaPersonalizada,
} from '../../queries/impresion/index.ts';
import { Alert, AlertDescription } from '../ui/alert.tsx';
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
  FieldGroup,
  FieldLabel,
} from '../ui/field.tsx';
import { Input } from '../ui/input.tsx';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/select.tsx';
import { Spinner } from '../ui/spinner.tsx';

interface CustomLabelDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type SizePreset = '50x25' | '60x40' | '80x40' | 'custom';

const PRESETS: Record<
  Exclude<SizePreset, 'custom'>,
  { label: string; anchoMm: number; altoMm: number }
> = {
  '50x25': { label: '50 × 25 mm (Por defecto)', anchoMm: 50, altoMm: 25 },
  '60x40': { label: '60 × 40 mm', anchoMm: 60, altoMm: 40 },
  '80x40': { label: '80 × 40 mm', anchoMm: 80, altoMm: 40 },
};

export const CustomLabelDialog: React.FC<CustomLabelDialogProps> = ({
  open,
  onOpenChange,
}) => {
  const { data: impresoras } = useImpresoras();
  const printMutation = usePrintEtiquetaPersonalizada();

  const [qrContenido, setQrContenido] = useState('');
  const [titulo, setTitulo] = useState('');
  const [lineas, setLineas] = useState<string[]>(['']);
  const [preset, setPreset] = useState<SizePreset>('50x25');
  const [anchoMm, setAnchoMm] = useState('50');
  const [altoMm, setAltoMm] = useState('25');
  const [copias, setCopias] = useState('1');
  const [formError, setFormError] = useState<string | null>(null);

  const impresoraEtiquetas = selectImpresoraPorRol(impresoras, 'ETIQUETAS');

  const activeWidthMm =
    preset === 'custom'
      ? Math.max(20, Math.min(104, Number.parseInt(anchoMm, 10) || 50))
      : PRESETS[preset].anchoMm;
  const activeHeightMm =
    preset === 'custom'
      ? Math.max(15, Math.min(300, Number.parseInt(altoMm, 10) || 25))
      : PRESETS[preset].altoMm;

  const handlePresetChange = (value: string | null) => {
    const next = (value ?? '50x25') as SizePreset;
    setPreset(next);
    if (next !== 'custom') {
      setAnchoMm(String(PRESETS[next].anchoMm));
      setAltoMm(String(PRESETS[next].altoMm));
    }
  };

  const handleAddLine = () => {
    if (lineas.length >= 5) return;
    setLineas((prev) => [...prev, '']);
  };

  const handleUpdateLine = (index: number, value: string) => {
    setLineas((prev) => prev.map((l, i) => (i === index ? value : l)));
  };

  const handleRemoveLine = (index: number) => {
    setLineas((prev) =>
      prev.length <= 1 ? [''] : prev.filter((_, i) => i !== index)
    );
  };

  const executePrint = (payload: {
    qrContenido: string;
    titulo?: string;
    lineas: string[];
    anchoMm: number;
    altoMm: number;
    copias: number;
  }) => {
    printMutation.mutate(payload, {
      onSuccess: (res) => {
        toast.success(res.mensaje);
        onOpenChange(false);
      },
      onError: (err) => {
        toast.error('No se pudo imprimir la etiqueta', {
          description: err instanceof Error ? err.message : undefined,
          action: {
            label: 'Reintentar',
            onClick: () => executePrint(payload),
          },
        });
      },
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanQr = qrContenido.trim();
    if (!cleanQr) {
      setFormError('El contenido del código QR es obligatorio.');
      return;
    }

    const parsedCopias = Number.parseInt(copias, 10);
    if (!Number.isInteger(parsedCopias) || parsedCopias < 1 || parsedCopias > 50) {
      setFormError('La cantidad de copias debe estar entre 1 y 50.');
      return;
    }

    executePrint({
      qrContenido: cleanQr,
      titulo: titulo.trim() || undefined,
      lineas: lineas.map((l) => l.trim()).filter((l) => l.length > 0),
      anchoMm: activeWidthMm,
      altoMm: activeHeightMm,
      copias: parsedCopias,
    });
  };

  const visibleLines = lineas.map((l) => l.trim()).filter((l) => l.length > 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-hidden flex flex-col p-6">
        <DialogHeader>
          <DialogTitle className="text-base font-medium tracking-[-0.026em] flex items-center gap-2">
            <QrCode strokeWidth={1.75} className="size-4 text-muted-foreground" />
            <span>Etiqueta QR Personalizada</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Genera e imprime una etiqueta ZPL libre con código QR y texto
            personalizado.
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="flex-1 overflow-y-auto flex flex-col gap-4 py-1 pr-1"
        >
          {!impresoraEtiquetas && (
            <Alert>
              <AlertCircle strokeWidth={1.75} className="size-4" />
              <AlertDescription className="text-xs">
                No hay ninguna impresora de etiquetas activa configurada. Pide a
                un administrador registrarla en <strong>Impresión</strong>.
              </AlertDescription>
            </Alert>
          )}

          {formError && (
            <Alert variant="destructive">
              <AlertDescription className="text-xs">{formError}</AlertDescription>
            </Alert>
          )}

          {/* Vista previa proporcional */}
          <div className="flex flex-col items-center gap-1.5 rounded-xl border border-border bg-muted/30 p-3">
            <div
              className="flex items-center gap-3 rounded-md border border-border bg-white px-3 py-2 text-zinc-900 shadow-xs w-full max-w-[300px] overflow-hidden"
              style={{
                aspectRatio: `${activeWidthMm} / ${Math.max(15, activeHeightMm)}`,
                minHeight: '88px',
                maxHeight: '160px',
              }}
            >
              <div className="flex size-14 shrink-0 items-center justify-center rounded border border-zinc-300 bg-zinc-50">
                <QrCode className="size-10 text-zinc-900" strokeWidth={1.5} />
              </div>
              <div className="flex flex-col min-w-0 flex-1 gap-0.5 leading-tight">
                <span className="truncate text-xs font-semibold">
                  {titulo.trim() || 'Título opcional'}
                </span>
                {visibleLines.length > 0 ? (
                  visibleLines.slice(0, 5).map((l, idx) => (
                    <span key={idx} className="truncate text-[11px] text-zinc-700">
                      {l}
                    </span>
                  ))
                ) : (
                  <span className="truncate text-[11px] text-zinc-400">
                    {qrContenido.trim() || 'Contenido del QR'}
                  </span>
                )}
              </div>
            </div>
            <span className="font-mono text-xs text-muted-foreground">
              Vista previa proporcional · {activeWidthMm} × {activeHeightMm} mm
            </span>
          </div>

          <FieldGroup className="flex flex-col gap-3">
            <Field>
              <FieldLabel htmlFor="lbl-qr" className="text-xs">
                Contenido del código QR
              </FieldLabel>
              <Input
                id="lbl-qr"
                value={qrContenido}
                onChange={(e) => setQrContenido(e.target.value)}
                placeholder="URL, folio, SKU o texto para el QR"
                maxLength={500}
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="lbl-titulo" className="text-xs">
                Título (opcional)
              </FieldLabel>
              <Input
                id="lbl-titulo"
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                placeholder="Ej. Wi-Fi Taller"
                maxLength={60}
              />
            </Field>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-foreground">
                  Líneas de texto ({lineas.length}/5)
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleAddLine}
                  disabled={lineas.length >= 5}
                  className="h-7 text-xs"
                >
                  <Plus data-icon="inline-start" />
                  <span>Agregar línea</span>
                </Button>
              </div>
              <div className="flex flex-col gap-1.5">
                {lineas.map((linea, idx) => (
                  <div key={idx} className="flex items-center gap-1.5">
                    <Input
                      value={linea}
                      onChange={(e) => handleUpdateLine(idx, e.target.value)}
                      placeholder={`Línea ${idx + 1}`}
                      maxLength={80}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => handleRemoveLine(idx)}
                      aria-label={`Eliminar línea ${idx + 1}`}
                      className="text-muted-foreground hover:text-destructive shrink-0"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field>
                <FieldLabel htmlFor="lbl-preset" className="text-xs">
                  Tamaño de etiqueta
                </FieldLabel>
                <Select value={preset} onValueChange={handlePresetChange}>
                  <SelectTrigger id="lbl-preset" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(PRESETS).map(([key, item]) => (
                      <SelectItem key={key} value={key}>
                        {item.label}
                      </SelectItem>
                    ))}
                    <SelectItem value="custom">Personalizado (mm)</SelectItem>
                  </SelectContent>
                </Select>
              </Field>

              <Field>
                <FieldLabel htmlFor="lbl-copias" className="text-xs">
                  Copias
                </FieldLabel>
                <Input
                  id="lbl-copias"
                  type="number"
                  min={1}
                  max={50}
                  value={copias}
                  onChange={(e) => setCopias(e.target.value)}
                  className="font-mono"
                />
              </Field>
            </div>

            {preset === 'custom' && (
              <div className="grid grid-cols-2 gap-3">
                <Field>
                  <FieldLabel htmlFor="lbl-w" className="text-xs">
                    Ancho (mm)
                  </FieldLabel>
                  <Input
                    id="lbl-w"
                    type="number"
                    min={20}
                    max={104}
                    value={anchoMm}
                    onChange={(e) => setAnchoMm(e.target.value)}
                    className="font-mono"
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="lbl-h" className="text-xs">
                    Alto (mm)
                  </FieldLabel>
                  <Input
                    id="lbl-h"
                    type="number"
                    min={15}
                    max={300}
                    value={altoMm}
                    onChange={(e) => setAltoMm(e.target.value)}
                    className="font-mono"
                  />
                </Field>
              </div>
            )}

            <FieldDescription className="text-xs">
              Los caracteres especiales ZPL (^ y ~) se sanitizan
              automáticamente.
            </FieldDescription>
          </FieldGroup>

          <DialogFooter className="pt-2 border-t border-border">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={printMutation.isPending}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={printMutation.isPending || !impresoraEtiquetas}
            >
              {printMutation.isPending ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <Printer data-icon="inline-start" />
              )}
              <span>Imprimir Etiqueta ZPL</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
