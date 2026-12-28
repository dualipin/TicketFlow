import React from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../../lib/auth-context.tsx';
import { useCorteActivo } from '../../queries/corte-caja/queries.ts';
import { useTickets } from '../../queries/tickets/queries.ts';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarSeparator,
  useSidebar,
} from '../ui/sidebar.tsx';
import { Avatar, AvatarFallback } from '../ui/avatar.tsx';
import { Button } from '../ui/button.tsx';
import {
  Wrench,
  Store,
  Receipt,
  Coins,
  Boxes,
  Plus,
  Lock,
  Shield,
  Users,
  Printer,
  QrCode,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';

import { TicketFlowLogo } from '../brand/TicketFlowLogo.tsx';

interface AppSidebarProps extends React.ComponentProps<typeof Sidebar> {
  onOpenCreateTicket?: () => void;
  onOpenAbrirCaja?: () => void;
  onOpenCustomLabel?: () => void;
}

export const AppSidebar: React.FC<AppSidebarProps> = ({
  onOpenCreateTicket,
  onOpenAbrirCaja,
  onOpenCustomLabel,
  ...props
}) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { isMobile, setOpenMobile } = useSidebar();
  const { currentUser, logout } = useAuth();

  React.useEffect(() => {
    if (isMobile) {
      setOpenMobile(false);
    }
  }, [location.pathname, isMobile, setOpenMobile]);
  const { data: corteData } = useCorteActivo();
  const { data: tickets = [] } = useTickets();

  const isCajaAbierta = Boolean(corteData?.activo);
  const activeTicketsCount = tickets.filter((t) =>
    ['RECIBIDO', 'DIAGNOSTICO', 'EN_REPARACION'].includes(t.estado)
  ).length;

  const getRoleIcon = (rol?: string) => {
    switch (rol) {
      case 'ADMIN':
        return <Shield strokeWidth={1.75} className="size-3 text-muted-foreground" />;
      case 'TECNICO':
        return <Wrench strokeWidth={1.75} className="size-3 text-muted-foreground" />;
      case 'MOSTRADOR':
      default:
        return <Store strokeWidth={1.75} className="size-3 text-muted-foreground" />;
    }
  };

  const navItems = [
    {
      title: 'Taller',
      url: '/taller',
      icon: Wrench,
      description: 'Cola de servicio y órdenes',
      badge: activeTicketsCount > 0 ? String(activeTicketsCount) : undefined,
    },
    {
      title: 'Punto de Venta',
      url: '/pos',
      icon: Store,
      description: 'Terminal de cobro en mostrador',
    },
    {
      title: 'Historial',
      url: '/pos/historial',
      icon: Receipt,
      description: 'Auditoría y comprobantes de venta',
    },
    {
      title: 'Inventario',
      url: '/inventario',
      icon: Boxes,
      description: 'Catálogo de artículos y stock',
    },
    {
      title: 'Corte de Caja',
      url: '/corte-caja',
      icon: Coins,
      description: 'Turnos de caja y arqueos',
      badge: isCajaAbierta ? 'Activo' : undefined,
    },
    ...(currentUser?.rol === 'ADMIN'
      ? [
          {
            title: 'Usuarios',
            url: '/usuarios',
            icon: Users,
            description: 'Operadores, roles y PINs',
          },
          {
            title: 'Impresión',
            url: '/impresion',
            icon: Printer,
            description: 'Impresoras térmicas y cabecera',
          },
        ]
      : []),
  ];

  return (
    <Sidebar collapsible="icon" {...props}>
      {/* 1. Header con Brand Mark */}
      <SidebarHeader className="flex-row items-center gap-2.5 group-data-[collapsible=icon]:justify-center">
        <div className="size-7 rounded-lg bg-secondary border border-border flex items-center justify-center shrink-0">
          <TicketFlowLogo className="size-[18px] text-foreground" />
        </div>
        <span className="font-medium tracking-[-0.026em] text-foreground truncate group-data-[collapsible=icon]:hidden">
          TicketFlow
        </span>
      </SidebarHeader>

      <SidebarSeparator />

      {/* 2. Main Content & Navigation */}
      <SidebarContent>
        {/* Navigation Group: Operaciones */}
        <SidebarGroup>
          <SidebarGroupLabel>Operaciones</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive =
                  item.url === '/pos'
                    ? location.pathname === '/pos'
                    : location.pathname.startsWith(item.url);

                return (
                  <SidebarMenuItem key={item.url}>
                    <SidebarMenuButton
                      tooltip={item.badge ? `${item.title} (${item.badge})` : item.title}
                      isActive={isActive}
                      render={<NavLink to={item.url} />}
                    >
                      <Icon strokeWidth={1.75} className="size-4 shrink-0" />
                      <span>{item.title}</span>
                    </SidebarMenuButton>
                    {item.badge && (
                      <SidebarMenuBadge>{item.badge}</SidebarMenuBadge>
                    )}
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarSeparator className="hidden group-data-[collapsible=icon]:block" />

        {/* Quick Actions Group */}
        <SidebarGroup className="mt-2 group-data-[collapsible=icon]:mt-0">
          <SidebarGroupLabel>Acciones Rápidas</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {onOpenCreateTicket && (
                <SidebarMenuItem>
                  <SidebarMenuButton
                    tooltip="Nuevo Folio de Taller"
                    onClick={onOpenCreateTicket}
                    className="hover:bg-sidebar-accent hover:text-sidebar-accent-foreground transition-colors duration-150"
                  >
                    <Plus strokeWidth={1.75} className="size-4 text-foreground shrink-0" />
                    <span>Nuevo Ticket</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )}

              {onOpenCustomLabel && (
                <SidebarMenuItem>
                  <SidebarMenuButton
                    tooltip="Imprimir Etiqueta QR personalizada"
                    onClick={onOpenCustomLabel}
                    className="hover:bg-sidebar-accent hover:text-sidebar-accent-foreground transition-colors duration-150"
                  >
                    <QrCode strokeWidth={1.75} className="size-4 text-foreground shrink-0" />
                    <span>Etiqueta QR</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )}

              {isCajaAbierta ? (
                <SidebarMenuItem>
                  <SidebarMenuButton
                    tooltip="Ver Arqueo de Turno"
                    onClick={() => navigate('/corte-caja')}
                    className="hover:bg-sidebar-accent hover:text-sidebar-accent-foreground transition-colors duration-150"
                  >
                    <CheckCircle2 strokeWidth={1.75} className="size-4 text-foreground shrink-0" />
                    <span>Turno #{corteData?.corte?.id} Abierto</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ) : (
                <SidebarMenuItem>
                  <SidebarMenuButton
                    tooltip="Iniciar Turno de Caja"
                    onClick={onOpenAbrirCaja ? onOpenAbrirCaja : () => navigate('/corte-caja')}
                    className="hover:bg-sidebar-accent hover:text-sidebar-accent-foreground transition-colors duration-150"
                  >
                    <AlertCircle strokeWidth={1.75} className="size-4 text-destructive shrink-0" />
                    <span>Abrir Turno de Caja</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarSeparator />

      {/* 3. Footer con NavUser / Operador */}
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            {currentUser ? (
              <>
                <div className="flex items-center gap-2 p-1.5 rounded-lg bg-secondary/60 border border-border group-data-[collapsible=icon]:hidden">
                  <Avatar className="size-7 rounded-full bg-secondary border border-border text-xs font-medium text-foreground shrink-0">
                    <AvatarFallback>
                      {currentUser.nombre.charAt(0).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex flex-col min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-medium text-foreground">
                        {currentUser.nombre}
                      </span>
                      {getRoleIcon(currentUser.rol)}
                    </div>
                    <span className="text-xs text-muted-foreground truncate">
                      Rol: {currentUser.rol}
                    </span>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => void logout()}
                    className="text-muted-foreground hover:text-foreground transition-colors duration-150 shrink-0"
                    title="Bloquear pantalla o cambiar operador"
                    aria-label="Bloquear pantalla o cambiar operador"
                  >
                    <Lock strokeWidth={1.75} className="size-3.5" />
                  </Button>
                </div>
                <SidebarMenuButton
                  tooltip={`${currentUser.nombre} (${currentUser.rol}) — Bloquear`}
                  onClick={() => void logout()}
                  className="hidden group-data-[collapsible=icon]:flex group-data-[collapsible=icon]:p-0! items-center justify-center rounded-full"
                  aria-label="Bloquear pantalla o cambiar operador"
                >
                  <Avatar className="size-7 rounded-full bg-secondary border border-border text-xs font-medium text-foreground shrink-0">
                    <AvatarFallback>
                      {currentUser.nombre.charAt(0).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                </SidebarMenuButton>
              </>
            ) : (
              <SidebarMenuButton
                tooltip="Identificarse"
                onClick={() => void logout()}
                className="bg-primary text-primary-foreground hover:bg-primary/90 font-medium transition-colors duration-150"
              >
                <Lock strokeWidth={1.75} className="size-4 shrink-0" />
                <span>Identificarse</span>
              </SidebarMenuButton>
            )}
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>

      {/* 4. Rail redimensionador y colapsador */}
      <SidebarRail />
    </Sidebar>
  );
};
