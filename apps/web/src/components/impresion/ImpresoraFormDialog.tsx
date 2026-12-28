import React, { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Printer, QrCode, Radar, RefreshCw, Usb, Wifi } from 'lucide-react';
import type {
  AnchoPapelComprobante,
  DpiEtiqueta,
  Impresora,
  OpcionesComprobante,
  OpcionesEtiqueta,
  PerfilImpresora,
  ProtocoloImpresora,
  ResultadoDescubrimientoRed,
  RolImpresora,
  TransporteImpresora,
} from '../../api/types.ts';
import {
  useColasLocales,
  useCreateImpresora,
  useDiscoverImpresorasRed,
  useUpdateImpresora,
} from '../../queries/impresion/index.ts';
import { Alert, AlertDescription } from '../ui/alert.tsx';
import { Badge } from '../ui/badge.tsx';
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/select.tsx';
import { Separator } from '../ui/separator.tsx';
import { Spinner } from '../ui/spinner.tsx';
import { Switch } from '../ui/switch.tsx';

interface ImpresoraFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingImpresora: Impresora | null;
}

function getInitialComprobanteOpts(impresora: Impresora | null): OpcionesComprobante {
  if (impresora && impresora.protocolo === 'ESC_POS') {
    return impresora.opciones as OpcionesComprobante;
  }
  return {
    anchoPapelMm: 80,
    corteParcial: true,
    abrirCajonEfectivo: false,
    autoImprimirVenta: false,
  };
}

function getInitialEtiquetaOpts(impresora: Impresora | null): OpcionesEtiqueta {
  if (impresora && impresora.protocolo === 'ZPL') {
    return impresora.opciones as OpcionesEtiqueta;
  }
  return {
    anchoMm: 50,
    altoMm: 25,
    dpi: 203,
    autoImprimirTicket: false,
    urlPortalBase: undefined,
  };
}

export const ImpresoraFormDialog: React.FC<ImpresoraFormDialogProps> = ({
  open,
  onOpenChange,
  editingImpresora,
}) => {
  const isEditing = editingImpresora !== null;
  const createMutation = useCreateImpresora();
  const updateMutation = useUpdateImpresora();
  const colasQuery = useColasLocales(false);
  const discoverMutation = useDiscoverImpresorasRed();
  const scanAbortRef = useRef<AbortController | null>(null);

  const initialComp = getInitialComprobanteOpts(editingImpresora);
  const initialEtiq = getInitialEtiquetaOpts(editingImpresora);

  const [modeloPerfil, setModeloPerfil] = useState<PerfilImpresora>(
    editingImpresora?.modeloPerfil ?? 'EPSON_TM_T20III'
  );
  const [nombre, setNombre] = useState(
    editingImpresora?.nombre ?? 'EPSON Mostrador'
  );
  const [transporte, setTransporte] = useState<TransporteImpresora>(
    editingImpresora?.transporte ?? 'WINDOWS_SPOOLER'
  );
  const [destino, setDestino] = useState(editingImpresora?.destino ?? '');
  const [puertoTcp, setPuertoTcp] = useState(
    String(editingImpresora?.puertoTcp ?? 9100)
  );
  const [esPredeterminada, setEsPredeterminada] = useState(
    editingImpresora?.esPredeterminada ?? true
  );
  const [activa, setActiva] = useState(editingImpresora?.activa ?? true);

  // Opciones ESC/POS
  const [anchoPapelMm, setAnchoPapelMm] = useState<AnchoPapelComprobante>(
    initialComp.anchoPapelMm
  );
  const [corteParcial, setCorteParcial] = useState(initialComp.corteParcial);
  const [abrirCajonEfectivo, setAbrirCajonEfectivo] = useState(
    initialComp.abrirCajonEfectivo
  );
  const [autoImprimirVenta, setAutoImprimirVenta] = useState(
    initialComp.autoImprimirVenta
  );

  // Opciones ZPL
  const [anchoMm, setAnchoMm] = useState(String(initialEtiq.anchoMm));
  const [altoMm, setAltoMm] = useState(String(initialEtiq.altoMm));
  const [dpi, setDpi] = useState<DpiEtiqueta>(initialEtiq.dpi);
  const [autoImprimirTicket, setAutoImprimirTicket] = useState(
    initialEtiq.autoImprimirTicket
  );
  const [urlPortalBase, setUrlPortalBase] = useState(
    initialEtiq.urlPortalBase ?? ''
  );

  const [formError, setFormError] = useState<string | null>(null);
  const [hasSearchedQueues, setHasSearchedQueues] = useState(false);
  const [networkScanResult, setNetworkScanResult] =
    useState<ResultadoDescubrimientoRed | null>(null);
  const [showCustomSubnet, setShowCustomSubnet] = useState(false);
  const [customSubnet, setCustomSubnet] = useState('');

  useEffect(() => {
    return () => {
      scanAbortRef.current?.abort();
    };
  }, []);

  const handleDialogOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      scanAbortRef.current?.abort();
    }
    onOpenChange(nextOpen);
  };

  const rol: RolImpresora =
    modeloPerfil === 'EPSON_TM_T20III' ? 'COMPROBANTES' : 'ETIQUETAS';
  const protocolo: ProtocoloImpresora =
    modeloPerfil === 'EPSON_TM_T20III' ? 'ESC_POS' : 'ZPL';

  const applyPreset = (preset: PerfilImpresora) => {
    setModeloPerfil(preset);
    setFormError(null);
    if (!isEditing) {
      setNombre(
        preset === 'EPSON_TM_T20III' ? 'EPSON Mostrador' : 'Ribetec Taller'
      );
    }
  };

  const handleDetectQueues = async () => {
    setHasSearchedQueues(true);
    try {
      const result = await colasQuery.refetch();
      if (result.error) {
        toast.error('No se pudieron detectar colas de Windows', {
          description:
            result.error instanceof Error
              ? result.error.message
              : 'Verifica el servicio de impresión.',
        });
      }
    } catch (err) {
      toast.error('Error al consultar colas de Windows', {
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  const handleDiscoverNetwork = async () => {
    setFormError(null);
    const parsedPort = Number.parseInt(puertoTcp, 10);
    if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
      setFormError('El puerto TCP debe estar entre 1 y 65535 antes de escanear.');
      return;
    }

    scanAbortRef.current?.abort();
    const controller = new AbortController();
    scanAbortRef.current = controller;

    try {
      const result = await discoverMutation.mutateAsync({
        puerto: parsedPort,
        subred: showCustomSubnet ? customSubnet.trim() || undefined : undefined,
        signal: controller.signal,
      });
      setNetworkScanResult(result);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
      toast.error('No se pudo escanear la red local', {
        description:
          err instanceof Error
            ? err.message
            : 'Verifica la subred o conexión de red del servidor.',
      });
    }
  };

  const isSaving = createMutation.isPending || updateMutation.isPending;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanNombre = nombre.trim();
    const cleanDestino = destino.trim();
    const parsedPort = Number.parseInt(puertoTcp, 10);

    if (!cleanNombre) {
      setFormError('El nombre de la impresora es obligatorio.');
      return;
    }
    if (!cleanDestino) {
      setFormError(
        transporte === 'WINDOWS_SPOOLER'
          ? 'Indica el nombre exacto de la cola en Windows.'
          : 'Indica la dirección IP o host de la impresora.'
      );
      return;
    }
    if (
      transporte === 'TCP_RAW' &&
      (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535)
    ) {
      setFormError('El puerto TCP debe estar entre 1 y 65535.');
      return;
    }

    let opciones: Record<string, unknown>;
    if (protocolo === 'ESC_POS') {
      opciones = {
        anchoPapelMm,
        corteParcial,
        abrirCajonEfectivo,
        autoImprimirVenta,
      };
    } else {
      const w = Number.parseInt(anchoMm, 10);
      const h = Number.parseInt(altoMm, 10);
      if (!Number.isInteger(w) || w < 20 || w > 104) {
        setFormError('El ancho de etiqueta debe ser entre 20 y 104 mm.');
        return;
      }
      if (!Number.isInteger(h) || h < 15 || h > 300) {
        setFormError('El alto de etiqueta debe ser entre 15 y 300 mm.');
        return;
      }
      opciones = {
        anchoMm: w,
        altoMm: h,
        dpi,
        autoImprimirTicket,
        urlPortalBase: urlPortalBase.trim() || undefined,
      };
    }

    try {
      if (isEditing && editingImpresora) {
        await updateMutation.mutateAsync({
          id: editingImpresora.id,
          payload: {
            nombre: cleanNombre,
            transporte,
            destino: cleanDestino,
            puertoTcp: Number.isInteger(parsedPort) ? parsedPort : 9100,
            esPredeterminada,
            activa,
            opciones,
          },
        });
        toast.success(`Impresora "${cleanNombre}" actualizada`);
      } else {
        await createMutation.mutateAsync({
          nombre: cleanNombre,
          rol,
          modeloPerfil,
          protocolo,
          transporte,
          destino: cleanDestino,
          puertoTcp: Number.isInteger(parsedPort) ? parsedPort : 9100,
          esPredeterminada,
          activa,
          opciones,
        });
        toast.success(`Impresora "${cleanNombre}" registrada`);
      }
      onOpenChange(false);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'No se pudo guardar la configuración de la impresora.'
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-hidden flex flex-col p-6">
        <DialogHeader>
          <DialogTitle className="text-base font-medium tracking-[-0.026em]">
            {isEditing ? 'Editar Impresora' : 'Registrar Impresora'}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Configura el perfil térmico, transporte USB o red LAN y opciones del
            dispositivo.
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="flex-1 overflow-y-auto flex flex-col gap-4 py-1 pr-1"
        >
          {formError && (
            <Alert variant="destructive">
              <AlertDescription className="text-xs">{formError}</AlertDescription>
            </Alert>
          )}

          {!isEditing && (
            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-foreground">
                Modelo de hardware
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => applyPreset('EPSON_TM_T20III')}
                  className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-colors ${
                    modeloPerfil === 'EPSON_TM_T20III'
                      ? 'border-primary bg-secondary/70 text-foreground'
                      : 'border-border bg-card text-muted-foreground hover:bg-muted/40'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                    <Printer strokeWidth={1.75} className="size-4" />
                    <span>EPSON TM-T20III Receipt</span>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    Comprobantes · ESC/POS · 80 / 58 mm
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => applyPreset('RIBETEC_RT420ME')}
                  className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-colors ${
                    modeloPerfil === 'RIBETEC_RT420ME'
                      ? 'border-primary bg-secondary/70 text-foreground'
                      : 'border-border bg-card text-muted-foreground hover:bg-muted/40'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                    <QrCode strokeWidth={1.75} className="size-4" />
                    <span>Ribetec RT-420ME</span>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    Etiquetas QR · ZPL II · 203 DPI
                  </span>
                </button>
              </div>
            </div>
          )}

          <FieldGroup className="flex flex-col gap-3.5">
            <Field>
              <FieldLabel htmlFor="imp-nombre" className="text-xs">
                Nombre identificador
              </FieldLabel>
              <Input
                id="imp-nombre"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder="Ej. EPSON Mostrador"
                maxLength={80}
              />
            </Field>

            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-foreground">
                Transporte físico
              </span>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant={
                    transporte === 'WINDOWS_SPOOLER' ? 'default' : 'outline'
                  }
                  size="sm"
                  onClick={() => setTransporte('WINDOWS_SPOOLER')}
                  className="justify-center"
                >
                  <Usb data-icon="inline-start" />
                  <span>USB Windows</span>
                </Button>
                <Button
                  type="button"
                  variant={transporte === 'TCP_RAW' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setTransporte('TCP_RAW')}
                  className="justify-center"
                >
                  <Wifi data-icon="inline-start" />
                  <span>Red LAN (TCP)</span>
                </Button>
              </div>
            </div>

            {transporte === 'WINDOWS_SPOOLER' ? (
              <Field>
                <div className="flex items-center justify-between gap-2">
                  <FieldLabel htmlFor="imp-destino" className="text-xs">
                    Cola de impresión en Windows
                  </FieldLabel>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void handleDetectQueues()}
                    disabled={colasQuery.isFetching}
                    className="h-7 text-xs"
                  >
                    {colasQuery.isFetching ? (
                      <Spinner data-icon="inline-start" />
                    ) : (
                      <RefreshCw data-icon="inline-start" />
                    )}
                    <span>Detectar colas de Windows</span>
                  </Button>
                </div>
                <Input
                  id="imp-destino"
                  value={destino}
                  onChange={(e) => setDestino(e.target.value)}
                  placeholder="Ej. EPSON TM-T20III Receipt"
                />
                <FieldDescription className="text-xs">
                  Debe coincidir exactamente con el nombre de la cola en el
                  servidor Windows.
                </FieldDescription>

                {hasSearchedQueues &&
                  colasQuery.data &&
                  colasQuery.data.length > 0 && (
                    <div className="flex flex-col gap-1.5 rounded-lg border border-border bg-muted/30 p-2 mt-1">
                      <span className="text-xs font-medium text-muted-foreground">
                        Colas detectadas (clic para seleccionar):
                      </span>
                      <div className="flex flex-col gap-1 max-h-32 overflow-y-auto">
                        {colasQuery.data.map((cola) => (
                          <button
                            key={cola.nombre}
                            type="button"
                            onClick={() => setDestino(cola.nombre)}
                            className="flex items-center justify-between gap-2 rounded-md border border-border/60 bg-card px-2.5 py-1.5 text-left text-xs hover:bg-accent transition-colors"
                          >
                            <div className="flex flex-col min-w-0">
                              <span className="font-medium text-foreground truncate">
                                {cola.nombre}
                              </span>
                              <span className="text-muted-foreground truncate">
                                {cola.puerto ?? 'Puerto s/d'}
                                {cola.driver ? ` · ${cola.driver}` : ''}
                              </span>
                            </div>
                            {cola.estado && (
                              <Badge variant="secondary" className="shrink-0">
                                {cola.estado}
                              </Badge>
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                {hasSearchedQueues &&
                  !colasQuery.isFetching &&
                  colasQuery.data?.length === 0 && (
                    <FieldError>
                      No se encontraron colas locales disponibles en este
                      equipo.
                    </FieldError>
                  )}
              </Field>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-foreground">
                    Conexión en red LAN (TCP RAW)
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void handleDiscoverNetwork()}
                    disabled={discoverMutation.isPending}
                    className="h-7 text-xs"
                  >
                    {discoverMutation.isPending ? (
                      <Spinner data-icon="inline-start" />
                    ) : (
                      <Radar data-icon="inline-start" />
                    )}
                    <span>
                      {discoverMutation.isPending
                        ? 'Buscando...'
                        : 'Buscar en red LAN'}
                    </span>
                  </Button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <Field className="sm:col-span-2">
                    <FieldLabel htmlFor="imp-ip" className="text-xs">
                      Dirección IP o host
                    </FieldLabel>
                    <Input
                      id="imp-ip"
                      value={destino}
                      onChange={(e) => setDestino(e.target.value)}
                      placeholder="192.168.1.200"
                      className="font-mono"
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="imp-port" className="text-xs">
                      Puerto TCP
                    </FieldLabel>
                    <Input
                      id="imp-port"
                      type="number"
                      min={1}
                      max={65535}
                      value={puertoTcp}
                      onChange={(e) => setPuertoTcp(e.target.value)}
                      className="font-mono"
                    />
                  </Field>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <FieldDescription className="text-xs">
                    Usa «Buscar en red LAN» para detectar impresoras
                    automáticamente o escribe la IP fija.
                  </FieldDescription>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowCustomSubnet((prev) => !prev)}
                    className="h-7 px-2 text-xs"
                  >
                    {showCustomSubnet
                      ? 'Ocultar subred personalizada'
                      : '¿Otra subred?'}
                  </Button>
                </div>

                {showCustomSubnet && (
                  <Field>
                    <FieldLabel htmlFor="imp-subred" className="text-xs">
                      Subred CIDR (opcional)
                    </FieldLabel>
                    <Input
                      id="imp-subred"
                      value={customSubnet}
                      onChange={(e) => setCustomSubnet(e.target.value)}
                      placeholder="192.168.123.0/24"
                      className="font-mono"
                    />
                    <FieldDescription className="text-xs">
                      Solo rangos privados IPv4 (/24 a /30). Déjalo vacío para
                      detectar la subred automáticamente.
                    </FieldDescription>
                  </Field>
                )}

                {discoverMutation.isPending && (
                  <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                    <Spinner className="size-3.5 shrink-0" />
                    <span>
                      Escaneando red local en el puerto {puertoTcp || '9100'}{' '}
                      (sin imprimir papel)...
                    </span>
                  </div>
                )}

                {!discoverMutation.isPending &&
                  networkScanResult &&
                  networkScanResult.dispositivos.length > 0 && (
                    <div className="flex flex-col gap-1.5 rounded-lg border border-border bg-muted/30 p-2">
                      <span className="text-xs font-medium text-muted-foreground">
                        Detectadas en{' '}
                        {networkScanResult.subredesEscaneadas.join(', ')}{' '}
                        <span className="tabular-nums">
                          ({(networkScanResult.duracionMs / 1000).toFixed(1)} s)
                        </span>{' '}
                        — clic para seleccionar:
                      </span>
                      <div className="flex flex-col gap-1 max-h-44 overflow-y-auto">
                        {networkScanResult.dispositivos.map((item) => {
                          const isSelected =
                            destino.trim() === item.ip &&
                            puertoTcp.trim() === String(item.puerto);
                          const primaryLabel =
                            item.nombreDetectado ?? item.hostname;
                          const metaParts = [
                            item.fabricante,
                            item.mac,
                            item.latenciaMs !== null
                              ? `${item.latenciaMs} ms`
                              : null,
                          ].filter(Boolean);

                          return (
                            <button
                              key={`${item.ip}:${item.puerto}`}
                              type="button"
                              onClick={() => {
                                setDestino(item.ip);
                                setPuertoTcp(String(item.puerto));
                                setFormError(null);
                              }}
                              className={`flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors ${
                                isSelected
                                  ? 'border-primary bg-secondary/70'
                                  : 'border-border/60 bg-card hover:bg-accent'
                              }`}
                            >
                              <div className="flex flex-col min-w-0">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="font-mono font-medium text-foreground shrink-0">
                                    {item.ip}:{item.puerto}
                                  </span>
                                  {primaryLabel && (
                                    <span className="text-foreground truncate">
                                      · {primaryLabel}
                                    </span>
                                  )}
                                </div>
                                {metaParts.length > 0 && (
                                  <span className="text-muted-foreground truncate tabular-nums">
                                    {metaParts.join(' · ')}
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center justify-end gap-1 shrink-0">
                                {item.modeloSugerido === modeloPerfil && (
                                  <Badge variant="default">Sugerida</Badge>
                                )}
                                {item.impresoraRegistradaNombre && (
                                  <Badge variant="secondary">
                                    Registrada: {item.impresoraRegistradaNombre}
                                  </Badge>
                                )}
                                {(item.origen === 'MDNS' ||
                                  item.origen === 'TCP_Y_MDNS') && (
                                  <Badge variant="outline">mDNS</Badge>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                {!discoverMutation.isPending &&
                  networkScanResult &&
                  networkScanResult.dispositivos.length === 0 && (
                    <FieldDescription className="text-xs rounded-lg border border-border bg-muted/30 px-3 py-2">
                      No se encontraron impresoras respondiendo en el puerto{' '}
                      <span className="font-mono">{networkScanResult.puerto}</span>{' '}
                      dentro de{' '}
                      <span className="font-mono">
                        {networkScanResult.subredesEscaneadas.join(', ') ||
                          'la red local'}
                      </span>
                      . Verifica que la impresora esté encendida, conectada por
                      Ethernet y con DHCP activo, o intenta con «¿Otra subred?»
                      (ej. 192.168.123.0/24).
                    </FieldDescription>
                  )}
              </div>
            )}

            <Separator />

            {protocolo === 'ESC_POS' ? (
              <div className="flex flex-col gap-3">
                <span className="text-xs font-medium text-foreground">
                  Opciones de Comprobante (ESC/POS)
                </span>
                <Field>
                  <FieldLabel htmlFor="imp-papel" className="text-xs">
                    Ancho de papel
                  </FieldLabel>
                  <Select
                    value={String(anchoPapelMm)}
                    onValueChange={(val) =>
                      setAnchoPapelMm(val === '58' ? 58 : 80)
                    }
                  >
                    <SelectTrigger id="imp-papel" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="80">80 mm (48 columnas)</SelectItem>
                      <SelectItem value="58">58 mm (35 columnas)</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>

                <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card p-3">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs font-medium text-foreground">
                      Corte parcial automático
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Ejecuta guillotina (GS V) al finalizar cada comprobante.
                    </span>
                  </div>
                  <Switch
                    checked={corteParcial}
                    onCheckedChange={setCorteParcial}
                  />
                </div>

                <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card p-3">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs font-medium text-foreground">
                      Abrir cajón en efectivo y pago mixto
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Emite pulso RJ12 (ESC p) cuando la venta involucra
                      efectivo.
                    </span>
                  </div>
                  <Switch
                    checked={abrirCajonEfectivo}
                    onCheckedChange={setAbrirCajonEfectivo}
                  />
                </div>

                <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card p-3">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs font-medium text-foreground">
                      Auto-imprimir al cobrar venta
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Imprime automáticamente en modo best-effort tras registrar
                      la venta.
                    </span>
                  </div>
                  <Switch
                    checked={autoImprimirVenta}
                    onCheckedChange={setAutoImprimirVenta}
                  />
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <span className="text-xs font-medium text-foreground">
                  Opciones de Etiqueta (ZPL II)
                </span>
                <div className="grid grid-cols-3 gap-3">
                  <Field>
                    <FieldLabel htmlFor="imp-ancho-mm" className="text-xs">
                      Ancho (mm)
                    </FieldLabel>
                    <Input
                      id="imp-ancho-mm"
                      type="number"
                      min={20}
                      max={104}
                      value={anchoMm}
                      onChange={(e) => setAnchoMm(e.target.value)}
                      className="font-mono"
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="imp-alto-mm" className="text-xs">
                      Alto (mm)
                    </FieldLabel>
                    <Input
                      id="imp-alto-mm"
                      type="number"
                      min={15}
                      max={300}
                      value={altoMm}
                      onChange={(e) => setAltoMm(e.target.value)}
                      className="font-mono"
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="imp-dpi" className="text-xs">
                      DPI
                    </FieldLabel>
                    <Select
                      value={String(dpi)}
                      onValueChange={(val) =>
                        setDpi(val === '300' ? 300 : 203)
                      }
                    >
                      <SelectTrigger id="imp-dpi" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="203">203 DPI</SelectItem>
                        <SelectItem value="300">300 DPI</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                </div>

                <Field>
                  <FieldLabel htmlFor="imp-portal" className="text-xs">
                    URL base del portal para QR (opcional)
                  </FieldLabel>
                  <Input
                    id="imp-portal"
                    type="url"
                    value={urlPortalBase}
                    onChange={(e) => setUrlPortalBase(e.target.value)}
                    placeholder="https://portal.tunegocio.com/seguimiento"
                  />
                  <FieldDescription className="text-xs">
                    Si está vacío, se usará la URL del negocio o solo el folio
                    TK-XXXX.
                  </FieldDescription>
                </Field>

                <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card p-3">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs font-medium text-foreground">
                      Auto-imprimir etiqueta al crear Ticket
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Envía 1 etiqueta ZPL automáticamente al recibir un equipo.
                    </span>
                  </div>
                  <Switch
                    checked={autoImprimirTicket}
                    onCheckedChange={setAutoImprimirTicket}
                  />
                </div>
              </div>
            )}

            <Separator />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card p-3">
                <span className="text-xs font-medium text-foreground">
                  Impresora predeterminada
                </span>
                <Switch
                  checked={esPredeterminada}
                  onCheckedChange={setEsPredeterminada}
                />
              </div>

              <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card p-3">
                <span className="text-xs font-medium text-foreground">
                  Activa
                </span>
                <Switch checked={activa} onCheckedChange={setActiva} />
              </div>
            </div>
          </FieldGroup>

          <DialogFooter className="pt-2 border-t border-border">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSaving}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isSaving}>
              {isSaving && <Spinner data-icon="inline-start" />}
              <span>
                {isEditing ? 'Guardar Cambios' : 'Registrar Impresora'}
              </span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
