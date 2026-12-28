import React from 'react';
import { NavLink, useLocation } from 'react-router';
import NumberFlow from '@number-flow/react';
import { useAuth } from '../../lib/auth-context.tsx';
import { useTheme } from '../../lib/theme-context.tsx';
import { useCorteActivo } from '../../queries/corte-caja/queries.ts';
import { SidebarTrigger } from '../ui/sidebar.tsx';
import { Separator } from '../ui/separator.tsx';
import { Button } from '../ui/button.tsx';
import {
  AlertCircle,
  Lock,
  Wrench,
  Store,
  Receipt,
  Coins,
  Boxes,
  Users,
  Printer,
  Sun,
  Moon,
  Monitor,
} from 'lucide-react';

interface SiteHeaderProps {
  onOpenAbrirCaja?: () => void;
}

const titles: Record<
  string,
  { title: string; subtitle: string; icon: React.ComponentType<{ className?: string; strokeWidth?: number }> }
> = {
  '/taller': {
    title: 'Taller & Órdenes',
    subtitle: 'Cola técnica y diagnóstico',
    icon: Wrench,
  },
  '/pos': {
    title: 'Punto de Venta',
    subtitle: 'Terminal de mostrador y cobro',
    icon: Store,
  },
  '/pos/historial': {
    title: 'Historial de Ventas',
    subtitle: 'Auditoría de comprobantes y transacciones',
    icon: Receipt,
  },
  '/inventario': {
    title: 'Inventario & Catálogo',
    subtitle: 'Control de productos, stock y servicios',
    icon: Boxes,
  },
  '/corte-caja': {
    title: 'Corte de Caja',
    subtitle: 'Arqueo de turnos y balance',
    icon: Coins,
  },
  '/usuarios': {
    title: 'Usuarios',
    subtitle: 'Operadores, roles y PINs de acceso',
    icon: Users,
  },
  '/impresion': {
    title: 'Impresión Térmica',
    subtitle: 'Impresoras de comprobantes, etiquetas QR y cabecera',
    icon: Printer,
  },
};

export const SiteHeader: React.FC<SiteHeaderProps> = ({ onOpenAbrirCaja }) => {
  const location = useLocation();
  const { currentUser, logout } = useAuth();
  const { theme, resolvedTheme, cycleTheme } = useTheme();
  const { data: corteActivoData } = useCorteActivo();

  const isCajaAbierta = Boolean(corteActivoData?.activo);
  const corte = corteActivoData?.corte;

  const currentMeta =
    location.pathname === '/pos'
      ? titles['/pos']
      : Object.entries(titles).find(([path]) =>
          path !== '/pos' && location.pathname.startsWith(path)
        )?.[1] ?? titles['/taller'];

  const Icon = currentMeta.icon;

  return (
    <header className="sticky rounded-t-xl top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-popover backdrop-blur-xl px-3 sm:px-4 transition-[width,height] ease-linear select-none">
      <div className="flex w-full min-w-0 items-center justify-between gap-2">
        {/* Left Side: Sidebar trigger & Title */}
        <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
          <SidebarTrigger className="shrink-0" />
          <Separator
            orientation="vertical"
            className="mx-0.5 sm:mx-1 h-4 bg-border shrink-0"
          />

          <div className="flex min-w-0 items-center gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <Icon strokeWidth={1.75} className="size-4 text-muted-foreground hidden sm:inline-block shrink-0" />
              <h1 className="truncate text-sm sm:text-base font-medium tracking-[-0.026em] text-foreground">
                {currentMeta.title}
              </h1>
            </div>
            <span className="hidden md:inline-block truncate text-sm text-muted-foreground font-normal">
              — {currentMeta.subtitle}
            </span>
          </div>
        </div>

        {/* Right Side: Turno status & User quick actions */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
          {/* Turno Activo Pill */}
          {isCajaAbierta && corte ? (
            <NavLink
              to="/corte-caja"
              className="flex min-h-8 items-center gap-1.5 sm:gap-2 px-2.5 py-1 rounded-lg bg-secondary border border-border text-foreground hover:bg-accent text-xs transition-colors duration-150"
              title="Ir al arqueo de caja"
            >
              <span className="size-1.5 rounded-full bg-chart-1 shrink-0" />
              <span className="text-muted-foreground text-xs hidden sm:inline">
                Turno #{corte.id}
              </span>
              <span className="font-medium text-foreground text-xs font-mono tabular-nums">
                <NumberFlow
                  value={corte.montoCalculado}
                  format={{ style: 'currency', currency: 'USD' }}
                />
              </span>
            </NavLink>
          ) : (
            <Button
              variant="outline"
              size="sm"
              onClick={onOpenAbrirCaja}
              className="gap-1.5 text-xs rounded-lg border-border"
            >
              <AlertCircle strokeWidth={1.75} className="size-3.5 text-destructive" data-icon="inline-start" />
              <span>Abrir Turno</span>
            </Button>
          )}

          {/* Theme Toggle (Oscuro -> Claro -> Sistema) */}
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={cycleTheme}
            className="text-muted-foreground hover:text-foreground hover:bg-secondary rounded-lg transition-colors duration-150"
            title={
              theme === 'dark'
                ? 'Tema: Oscuro (clic para cambiar a Claro)'
                : theme === 'light'
                  ? 'Tema: Claro (clic para cambiar a Sistema)'
                  : `Tema: Sistema [${resolvedTheme === 'dark' ? 'Oscuro' : 'Claro'}] (clic para cambiar a Oscuro)`
            }
            aria-label="Cambiar tema de la interfaz"
          >
            {theme === 'dark' ? (
              <Moon strokeWidth={1.75} className="size-4" />
            ) : theme === 'light' ? (
              <Sun strokeWidth={1.75} className="size-4" />
            ) : (
              <Monitor strokeWidth={1.75} className="size-4" />
            )}
          </Button>

          {/* User Quick Switch */}
          {currentUser ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void logout()}
              className="text-muted-foreground hover:text-foreground hover:bg-secondary rounded-lg w-8 px-0 has-data-[icon=inline-start]:pl-0 sm:w-auto sm:px-2.5 sm:has-data-[icon=inline-start]:pl-2 gap-1.5 text-xs transition-colors duration-150"
              title="Bloquear pantalla o cambiar operador"
              aria-label="Bloquear pantalla o cambiar operador"
            >
              <Lock strokeWidth={1.75} className="size-3.5" data-icon="inline-start" />
              <span className="hidden sm:inline">Bloquear</span>
            </Button>
          ) : (
            <Button
              variant="default"
              size="sm"
              onClick={() => void logout()}
              className="w-8 px-0 has-data-[icon=inline-start]:pl-0 sm:w-auto sm:px-3 sm:has-data-[icon=inline-start]:pl-2 text-xs rounded-lg"
              title="Identificarse"
              aria-label="Identificarse"
            >
              <Lock strokeWidth={1.75} className="size-3.5" data-icon="inline-start" />
              <span className="hidden sm:inline">Identificarse</span>
            </Button>
          )}
        </div>
      </div>
    </header>
  );
};
