import React, { useState } from 'react';
import type { TicketEstado } from '../../api/types.ts';
import { useUpdateTicketStatus } from '../../queries/tickets/mutations.ts';
import { Button } from '../ui/button.tsx';
import { Spinner } from '../ui/spinner.tsx';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover.tsx';
import { toast } from 'sonner';
import { cn } from '../../lib/utils.ts';
import {
  getNextTicketStep,
  getAlternativeTicketSteps,
} from './ticket-state-machine.ts';
import {
  ArrowRight,
  MoreHorizontal,
  RotateCcw,
  Ban,
  Wrench,
  Check,
} from 'lucide-react';

interface TicketStatusWorkflowProps {
  ticketId: number;
  currentStatus: TicketEstado;
  saldoPendiente?: number;
  workshopOnly?: boolean;
  className?: string;
  onRequestEntregaGuard?: () => void;
  onSuccess?: () => void;
}

export const TicketStatusWorkflow: React.FC<TicketStatusWorkflowProps> = ({
  ticketId,
  currentStatus,
  saldoPendiente = 0,
  workshopOnly = false,
  className,
  onRequestEntregaGuard,
  onSuccess,
}) => {
  const [isPopoverOpen, setIsPopoverOpen] = useState(false);
  const updateStatus = useUpdateTicketStatus();

  const nextStep = getNextTicketStep(currentStatus);
  const effectiveNextStep =
    workshopOnly && currentStatus === 'LISTO' ? null : nextStep;

  const rawAlternatives = getAlternativeTicketSteps(currentStatus);
  const alternatives = workshopOnly
    ? rawAlternatives.filter((alt) => alt.status !== 'ENTREGADO')
    : rawAlternatives;

  const handleApplyStatus = (newStatus: TicketEstado) => {
    // If attempting to mark ENTREGADO with pending balance, delegate to guard
    if (newStatus === 'ENTREGADO' && saldoPendiente > 0 && onRequestEntregaGuard) {
      setIsPopoverOpen(false);
      onRequestEntregaGuard();
      return;
    }

    if (newStatus === currentStatus || updateStatus.isPending) return;

    updateStatus.mutate(
      {
        id: ticketId,
        estado: newStatus,
        nota: `Avance de estado a ${newStatus}`,
      },
      {
        onSuccess: () => {
          toast.success('Estado actualizado', {
            description: `Folio #${ticketId} cambió a ${newStatus}`,
          });
          setIsPopoverOpen(false);
          onSuccess?.();
        },
        onError: (err: any) => {
          toast.error('Error al actualizar estado', {
            description: err?.message || 'No se pudo actualizar el ticket.',
          });
        },
      }
    );
  };

  const isPending = updateStatus.isPending;

  return (
    <div
      className={cn('flex items-center gap-1.5', className)}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Primary Forward Step Action */}
      {effectiveNextStep ? (
        <Button
          type="button"
          size="sm"
          variant="default"
          disabled={isPending}
          onClick={() => handleApplyStatus(effectiveNextStep.nextStatus)}
          className="h-8 px-2.5 text-xs font-medium rounded-lg gap-1.5 shadow-none shrink-0"
        >
          {isPending ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <ArrowRight data-icon="inline-end" />
          )}
          <span className="truncate max-w-[140px] sm:max-w-none">{effectiveNextStep.label}</span>
        </Button>
      ) : !(workshopOnly && currentStatus === 'LISTO') ? (
        <span className="text-xs text-muted-foreground font-normal px-2.5 py-1 rounded-md bg-muted/50 border border-border/70">
          {currentStatus === 'ENTREGADO' ? 'Entregado' : 'Cancelado'}
        </span>
      ) : null}

      {/* Alternative Options Popover */}
      {alternatives.length > 0 && (
        <Popover open={isPopoverOpen} onOpenChange={setIsPopoverOpen}>
          <PopoverTrigger
            render={
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                aria-label="Más transiciones de estado"
                className="rounded-lg border-border/80 text-muted-foreground hover:text-foreground"
              />
            }
          >
            <MoreHorizontal className="size-4" />
          </PopoverTrigger>

          <PopoverContent
            align="end"
            className="w-52 p-1.5 flex flex-col gap-0.5 rounded-xl border-border bg-popover backdrop-blur-xl shadow-none"
          >
            <div className="px-2 py-1 text-xs font-medium text-muted-foreground">
              Otros estados disponibles
            </div>
            {alternatives.map((alt) => (
              <button
                key={alt.status}
                type="button"
                onClick={() => handleApplyStatus(alt.status)}
                disabled={isPending}
                className={cn(
                  'flex items-center justify-between w-full min-h-8 px-2.5 py-2 rounded-lg text-xs text-left transition-colors',
                  alt.status === 'CANCELADO'
                    ? 'text-destructive hover:bg-destructive/10'
                    : 'text-foreground hover:bg-muted'
                )}
              >
                <span className="flex items-center gap-2">
                  {alt.status === 'CANCELADO' ? (
                    <Ban className="size-3.5 text-destructive" />
                  ) : alt.status === 'RECIBIDO' ? (
                    <RotateCcw className="size-3.5 text-muted-foreground" />
                  ) : (
                    <Wrench className="size-3.5 text-muted-foreground" />
                  )}
                  <span>{alt.label}</span>
                </span>
                {currentStatus === alt.status && <Check className="size-3 text-primary" />}
              </button>
            ))}
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
};
