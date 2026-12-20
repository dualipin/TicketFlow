import React from 'react';
import type { TicketEstado } from '../../api/types.ts';
import { Badge } from '../ui/badge.tsx';
import { cn } from '../../lib/utils.ts';
import {
  Inbox,
  Search,
  Wrench,
  CheckCircle,
  Truck,
  XCircle,
} from 'lucide-react';

interface TicketStatusBadgeProps {
  estado: TicketEstado;
  className?: string;
  size?: 'sm' | 'md';
}

const statusConfig: Record<
  TicketEstado,
  {
    label: string;
    variant: 'default' | 'secondary' | 'destructive' | 'outline';
    className: string;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  }
> = {
  RECIBIDO: {
    label: 'Recibido',
    variant: 'outline',
    className: 'border-border bg-card text-foreground',
    icon: Inbox,
  },
  DIAGNOSTICO: {
    label: 'En Diagnóstico',
    variant: 'secondary',
    className: 'border-border bg-muted text-muted-foreground',
    icon: Search,
  },
  EN_REPARACION: {
    label: 'En Reparación',
    variant: 'outline',
    className: 'border-ring/35 bg-ring/10 text-foreground [&_svg]:text-ring',
    icon: Wrench,
  },
  LISTO: {
    label: 'Listo p/ Entrega',
    variant: 'default',
    className: 'bg-primary text-primary-foreground border-transparent',
    icon: CheckCircle,
  },
  ENTREGADO: {
    label: 'Entregado',
    variant: 'secondary',
    className: 'border-border/60 bg-muted/60 text-muted-foreground',
    icon: Truck,
  },
  CANCELADO: {
    label: 'Cancelado',
    variant: 'destructive',
    className: 'bg-destructive/10 text-destructive border-destructive/25',
    icon: XCircle,
  },
};

export const TicketStatusBadge: React.FC<TicketStatusBadgeProps> = ({
  estado,
  className,
  size = 'md',
}) => {
  const config = statusConfig[estado] ?? {
    label: estado,
    variant: 'outline' as const,
    className: 'bg-muted text-muted-foreground',
    icon: Inbox,
  };

  const Icon = config.icon;

  return (
    <Badge
      variant={config.variant}
      className={cn(
        'font-normal gap-1.5 rounded-full select-none',
        size === 'sm' ? 'px-2 py-0.5 text-xs h-5' : 'px-2.5 py-1 text-xs font-medium h-6',
        config.className,
        className
      )}
    >
      <Icon className={cn('shrink-0', size === 'sm' ? 'size-3' : 'size-3.5')} />
      <span>{config.label}</span>
    </Badge>
  );
};
