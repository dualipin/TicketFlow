import React, { useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { ImagePlus, Save, Store, Trash2 } from 'lucide-react';
import type { ConfiguracionNegocio } from '../../api/types.ts';
import {
  useConfiguracionNegocio,
  useUpdateConfiguracionNegocio,
} from '../../queries/impresion/index.ts';
import { Alert, AlertDescription } from '../ui/alert.tsx';
import { Button } from '../ui/button.tsx';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../ui/card.tsx';
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '../ui/field.tsx';
import { Input } from '../ui/input.tsx';
import { Separator } from '../ui/separator.tsx';
import { Spinner } from '../ui/spinner.tsx';
import { Textarea } from '../ui/textarea.tsx';
import {
  encodeImageFileToThermalLogo,
  rasterBase64ToPreviewDataUrl,
} from './thermal-logo-encoder.ts';

interface NegocioHeaderFormInnerProps {
  config: ConfiguracionNegocio;
}

const NegocioHeaderFormInner: React.FC<NegocioHeaderFormInnerProps> = ({
  config,
}) => {
  const updateMutation = useUpdateConfiguracionNegocio();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [nombreComercial, setNombreComercial] = useState(
    config.nombreComercial
  );
  const [direccion, setDireccion] = useState(config.direccion ?? '');
  const [telefono, setTelefono] = useState(config.telefono ?? '');
  const [pieComprobante, setPieComprobante] = useState(
    config.pieComprobante ?? ''
  );
  const [urlPortalPublico, setUrlPortalPublico] = useState(
    config.urlPortalPublico ?? ''
  );

  const [logoRasterBase64, setLogoRasterBase64] = useState<string | null>(
    config.logoRasterBase64
  );
  const [logoAnchoDots, setLogoAnchoDots] = useState<number | null>(
    config.logoAnchoDots
  );
  const [logoAltoDots, setLogoAltoDots] = useState<number | null>(
    config.logoAltoDots
  );
  const [uploadedPreviewUrl, setUploadedPreviewUrl] = useState<string | null>(
    null
  );
  const [isEncodingLogo, setIsEncodingLogo] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const savedPreviewUrl = useMemo(() => {
    if (!logoRasterBase64 || !logoAnchoDots || !logoAltoDots) {
      return null;
    }
    return rasterBase64ToPreviewDataUrl(
      logoRasterBase64,
      logoAnchoDots,
      logoAltoDots
    );
  }, [logoRasterBase64, logoAnchoDots, logoAltoDots]);

  const previewUrl = uploadedPreviewUrl ?? savedPreviewUrl;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setFormError(null);
    setIsEncodingLogo(true);
    try {
      const encoded = await encodeImageFileToThermalLogo(file, {
        maxWidthDots: 384,
        maxHeightDots: 240,
      });
      setLogoRasterBase64(encoded.logoRasterBase64);
      setLogoAnchoDots(encoded.logoAnchoDots);
      setLogoAltoDots(encoded.logoAltoDots);
      setUploadedPreviewUrl(encoded.previewDataUrl);
      toast.success('Logo convertido a raster térmico 1-bit');
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'No se pudo procesar la imagen del logo.'
      );
    } finally {
      setIsEncodingLogo(false);
    }
  };

  const handleClearLogo = () => {
    setLogoRasterBase64(null);
    setLogoAnchoDots(null);
    setLogoAltoDots(null);
    setUploadedPreviewUrl(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanNombre = nombreComercial.trim();
    if (!cleanNombre) {
      setFormError('El nombre comercial es obligatorio.');
      return;
    }

    try {
      await updateMutation.mutateAsync({
        nombreComercial: cleanNombre,
        direccion: direccion.trim() || null,
        telefono: telefono.trim() || null,
        pieComprobante: pieComprobante.trim() || null,
        urlPortalPublico: urlPortalPublico.trim() || null,
        logoRasterBase64,
        logoAnchoDots,
        logoAltoDots,
      });
      toast.success('Cabecera del negocio actualizada');
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'No se pudo guardar la configuración del negocio.'
      );
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
      {formError && (
        <Alert variant="destructive">
          <AlertDescription className="text-xs">{formError}</AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <FieldGroup className="lg:col-span-2 flex flex-col gap-3.5">
          <Field>
            <FieldLabel htmlFor="neg-nombre" className="text-xs">
              Nombre comercial
            </FieldLabel>
            <Input
              id="neg-nombre"
              value={nombreComercial}
              onChange={(e) => setNombreComercial(e.target.value)}
              placeholder="Ej. TicketFlow Reparaciones"
              maxLength={120}
            />
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field>
              <FieldLabel htmlFor="neg-tel" className="text-xs">
                Teléfono
              </FieldLabel>
              <Input
                id="neg-tel"
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                placeholder="55 1234 5678"
                maxLength={40}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="neg-portal" className="text-xs">
                URL portal público (QR de Tickets)
              </FieldLabel>
              <Input
                id="neg-portal"
                type="url"
                value={urlPortalPublico}
                onChange={(e) => setUrlPortalPublico(e.target.value)}
                placeholder="https://portal.tunegocio.com/seguimiento"
              />
            </Field>
          </div>

          <Field>
            <FieldLabel htmlFor="neg-dir" className="text-xs">
              Dirección
            </FieldLabel>
            <Input
              id="neg-dir"
              value={direccion}
              onChange={(e) => setDireccion(e.target.value)}
              placeholder="Calle, número, colonia y ciudad"
              maxLength={250}
            />
          </Field>

          <Field>
            <FieldLabel htmlFor="neg-pie" className="text-xs">
              Pie de comprobante
            </FieldLabel>
            <Textarea
              id="neg-pie"
              value={pieComprobante}
              onChange={(e) => setPieComprobante(e.target.value)}
              placeholder="¡Gracias por su preferencia!"
              maxLength={300}
              rows={2}
            />
            <FieldDescription className="text-xs">
              Se imprime centrado al final de cada comprobante térmico ESC/POS.
            </FieldDescription>
          </Field>
        </FieldGroup>

        <div className="flex flex-col gap-3 rounded-xl border border-border bg-muted/20 p-4">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-medium text-foreground">
              Logo monocromático (GS v 0)
            </span>
            <span className="text-xs text-muted-foreground">
              Se escala y convierte a 1-bit en tu navegador antes de guardar.
            </span>
          </div>

          <div className="flex min-h-28 items-center justify-center rounded-lg border border-dashed border-border bg-card p-3">
            {isEncodingLogo ? (
              <Spinner className="size-5 text-primary" />
            ) : previewUrl ? (
              <div className="flex flex-col items-center gap-2">
                <img
                  src={previewUrl}
                  alt="Vista previa térmica del logo"
                  className="max-h-24 max-w-full rounded border border-border bg-white p-1"
                  style={{ imageRendering: 'pixelated' }}
                />
                {logoAnchoDots && logoAltoDots && (
                  <span className="font-mono text-xs text-muted-foreground">
                    {logoAnchoDots} × {logoAltoDots} dots
                  </span>
                )}
              </div>
            ) : (
              <span className="text-xs text-muted-foreground text-center">
                Sin logo configurado
              </span>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => void handleFileChange(e)}
          />

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isEncodingLogo}
              onClick={() => fileInputRef.current?.click()}
              className="flex-1"
            >
              <ImagePlus data-icon="inline-start" />
              <span>{previewUrl ? 'Cambiar logo' : 'Subir logo'}</span>
            </Button>
            {previewUrl && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleClearLogo}
                aria-label="Quitar logo"
              >
                <Trash2 data-icon="inline-start" />
                <span>Quitar</span>
              </Button>
            )}
          </div>
        </div>
      </div>

      <Separator />

      <div className="flex justify-end">
        <Button type="submit" disabled={updateMutation.isPending || isEncodingLogo}>
          {updateMutation.isPending ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <Save data-icon="inline-start" />
          )}
          <span>Guardar Cabecera y Logo</span>
        </Button>
      </div>
    </form>
  );
};

export const NegocioHeaderForm: React.FC = () => {
  const { data: config, isLoading, error } = useConfiguracionNegocio();

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <Store strokeWidth={1.75} className="size-4 text-muted-foreground" />
          <CardTitle className="text-base font-medium">
            Cabecera del Negocio y Logo Térmico
          </CardTitle>
        </div>
        <CardDescription className="text-xs">
          Datos impresos en la parte superior y pie de cada comprobante en la
          EPSON TM-T20III Receipt.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <Spinner className="size-5 text-primary" />
          </div>
        ) : error ? (
          <Alert variant="destructive">
            <AlertDescription className="text-xs">
              {error instanceof Error
                ? error.message
                : 'No se pudo cargar la configuración del negocio.'}
            </AlertDescription>
          </Alert>
        ) : config ? (
          <NegocioHeaderFormInner key={config.updatedAt} config={config} />
        ) : null}
      </CardContent>
    </Card>
  );
};
