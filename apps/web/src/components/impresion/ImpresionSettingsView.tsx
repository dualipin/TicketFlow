import React, { useState } from 'react';
import { toast } from 'sonner';
import {
  AlertCircle,
  CheckCircle2,
  Pencil,
  Plus,
  Printer,
  QrCode,
  Trash2,
  Usb,
  Wifi,
} from 'lucide-react';
import type {
  Impresora,
  OpcionesComprobante,
  OpcionesEtiqueta,
} from '../../api/types.ts';
import {
  useDeleteImpresora,
  useImpresoras,
  useTestImpresora,
} from '../../queries/impresion/index.ts';
import { Alert, AlertDescription, AlertTitle } from '../ui/alert.tsx';
import { Badge } from '../ui/badge.tsx';
import { Button } from '../ui/button.tsx';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card.tsx';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '../ui/empty.tsx';
import { Spinner } from '../ui/spinner.tsx';
import { CustomLabelDialog } from './CustomLabelDialog.tsx';
import { ImpresoraFormDialog } from './ImpresoraFormDialog.tsx';
import { NegocioHeaderForm } from './NegocioHeaderForm.tsx';

function formatOpcionesResumen(impresora: Impresora): string {
  if (impresora.protocolo === 'ESC_POS') {
    const opts = impresora.opciones as OpcionesComprobante;
    const parts = [`${opts.anchoPapelMm} mm`];
    if (opts.corteParcial) parts.push('Corte parcial');
    if (opts.abrirCajonEfectivo) parts.push('Cajón RJ12');
    if (opts.autoImprimirVenta) parts.push('Auto-venta');
    return parts.join(' · ');
  }

  const opts = impresora.opciones as OpcionesEtiqueta;
  const parts = [`${opts.anchoMm} × ${opts.altoMm} mm`, `${opts.dpi} DPI`];
  if (opts.autoImprimirTicket) parts.push('Auto-ticket');
  return parts.join(' · ');
}

export const ImpresionSettingsView: React.FC = () => {
  const { data: impresoras = [], isLoading, error } = useImpresoras();
  const deleteMutation = useDeleteImpresora();
  const testMutation = useTestImpresora();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingImpresora, setEditingImpresora] = useState<Impresora | null>(
    null
  );
  const [dialogNonce, setDialogNonce] = useState(0);
  const [customLabelOpen, setCustomLabelOpen] = useState(false);
  const [testingId, setTestingId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const openCreateDialog = () => {
    setEditingImpresora(null);
    setDialogNonce((n) => n + 1);
    setDialogOpen(true);
  };

  const openEditDialog = (impresora: Impresora) => {
    setEditingImpresora(impresora);
    setDialogNonce((n) => n + 1);
    setDialogOpen(true);
  };

  const handleTestPrint = async (impresora: Impresora) => {
    setTestingId(impresora.id);
    try {
      const res = await testMutation.mutateAsync(impresora.id);
      toast.success(res.mensaje);
    } catch (err) {
      toast.error(`Error al probar "${impresora.nombre}"`, {
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setTestingId(null);
    }
  };

  const handleDelete = async (impresora: Impresora) => {
    try {
      await deleteMutation.mutateAsync(impresora.id);
      toast.success(`Impresora "${impresora.nombre}" eliminada`);
      setConfirmDeleteId(null);
    } catch (err) {
      toast.error('No se pudo eliminar la impresora', {
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  const comprobantesPrinters = impresoras.filter(
    (p) => p.rol === 'COMPROBANTES'
  );
  const etiquetasPrinters = impresoras.filter((p) => p.rol === 'ETIQUETAS');

  const renderPrinterCard = (impresora: Impresora) => {
    const isTesting = testingId === impresora.id;
    const isDeleting =
      deleteMutation.isPending && confirmDeleteId === impresora.id;

    return (
      <Card key={impresora.id}>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex flex-col gap-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-sm font-medium text-foreground">
                  {impresora.nombre}
                </CardTitle>
                {impresora.esPredeterminada && (
                  <Badge variant="default" className="gap-1">
                    <CheckCircle2 className="size-3" />
                    Predeterminada
                  </Badge>
                )}
                {!impresora.activa && (
                  <Badge variant="secondary">Inactiva</Badge>
                )}
              </div>
              <span className="text-xs text-muted-foreground">
                {impresora.modeloPerfil === 'EPSON_TM_T20III'
                  ? 'EPSON TM-T20III Receipt · ESC/POS'
                  : 'Ribetec RT-420ME · ZPL II'}
              </span>
            </div>

            <Badge variant="outline" className="gap-1 shrink-0">
              {impresora.transporte === 'WINDOWS_SPOOLER' ? (
                <>
                  <Usb className="size-3" />
                  USB Windows
                </>
              ) : (
                <>
                  <Wifi className="size-3" />
                  LAN TCP
                </>
              )}
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-col gap-1 rounded-lg border border-border bg-muted/30 p-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Destino:</span>
              <span className="font-mono text-foreground truncate">
                {impresora.transporte === 'TCP_RAW'
                  ? `${impresora.destino}:${impresora.puertoTcp}`
                  : impresora.destino}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Parámetros:</span>
              <span className="text-foreground text-right">
                {formatOpcionesResumen(impresora)}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isTesting}
              onClick={() => void handleTestPrint(impresora)}
            >
              {isTesting ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <Printer data-icon="inline-start" />
              )}
              <span>Probar impresión</span>
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => openEditDialog(impresora)}
            >
              <Pencil data-icon="inline-start" />
              <span>Editar</span>
            </Button>

            {confirmDeleteId === impresora.id ? (
              <div className="flex items-center gap-1.5 ml-auto">
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={isDeleting}
                  onClick={() => void handleDelete(impresora)}
                >
                  {isDeleting && <Spinner data-icon="inline-start" />}
                  <span>Confirmar</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={isDeleting}
                  onClick={() => setConfirmDeleteId(null)}
                >
                  Cancelar
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="ml-auto text-muted-foreground hover:text-destructive"
                onClick={() => setConfirmDeleteId(impresora.id)}
              >
                <Trash2 data-icon="inline-start" />
                <span>Eliminar</span>
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    );
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1 max-w-2xl">
          <h2 className="text-xl font-medium tracking-[-0.026em] text-foreground">
            Impresión Térmica
          </h2>
          <p className="text-sm text-muted-foreground">
            Configura las impresoras de comprobantes (ESC/POS) y etiquetas QR
            (ZPL II), pruebas de conexión y cabecera del negocio.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <Button
            type="button"
            variant="outline"
            onClick={() => setCustomLabelOpen(true)}
          >
            <QrCode data-icon="inline-start" />
            <span>Etiqueta QR libre</span>
          </Button>
          <Button type="button" onClick={openCreateDialog}>
            <Plus data-icon="inline-start" />
            <span>Agregar Impresora</span>
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle strokeWidth={1.75} className="size-4" />
          <AlertTitle>No se pudieron cargar las impresoras</AlertTitle>
          <AlertDescription>
            {error instanceof Error ? error.message : 'Error de conexión.'}
          </AlertDescription>
        </Alert>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Spinner className="size-6 text-primary" />
        </div>
      ) : impresoras.length === 0 ? (
        <Empty className="border border-border rounded-xl bg-card py-12">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Printer className="size-6 text-muted-foreground" />
            </EmptyMedia>
            <EmptyTitle>No hay impresoras registradas</EmptyTitle>
            <EmptyDescription>
              Registra una EPSON TM-T20III Receipt para comprobantes o una
              Ribetec RT-420ME para etiquetas QR.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button onClick={openCreateDialog} size="sm">
              <Plus data-icon="inline-start" />
              <span>Registrar primera impresora</span>
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="flex flex-col gap-5">
          {comprobantesPrinters.length > 0 && (
            <section className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <Printer
                  strokeWidth={1.75}
                  className="size-4 text-muted-foreground"
                />
                <h3 className="text-sm font-medium text-foreground">
                  Impresoras de Comprobantes (ESC/POS)
                </h3>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {comprobantesPrinters.map(renderPrinterCard)}
              </div>
            </section>
          )}

          {etiquetasPrinters.length > 0 && (
            <section className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <QrCode
                  strokeWidth={1.75}
                  className="size-4 text-muted-foreground"
                />
                <h3 className="text-sm font-medium text-foreground">
                  Impresoras de Etiquetas (ZPL II)
                </h3>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {etiquetasPrinters.map(renderPrinterCard)}
              </div>
            </section>
          )}
        </div>
      )}

      <NegocioHeaderForm />

      <ImpresoraFormDialog
        key={`${dialogNonce}-${editingImpresora?.id ?? 'new'}`}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        editingImpresora={editingImpresora}
      />

      <CustomLabelDialog
        open={customLabelOpen}
        onOpenChange={setCustomLabelOpen}
      />
    </div>
  );
};
