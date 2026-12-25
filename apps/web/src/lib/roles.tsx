import type { LucideIcon } from 'lucide-react';
import { Shield, Store, Wrench } from 'lucide-react';
import type { RolUsuario } from '../api/types.ts';

export interface RoleMeta {
  label: string;
  selectLabel: string;
  icon: LucideIcon;
}

export const ROLE_META: Record<RolUsuario, RoleMeta> = {
  ADMIN: {
    label: 'Administrador',
    selectLabel: 'Administrador (ADMIN)',
    icon: Shield,
  },
  TECNICO: {
    label: 'Técnico',
    selectLabel: 'Técnico (TECNICO)',
    icon: Wrench,
  },
  MOSTRADOR: {
    label: 'Mostrador',
    selectLabel: 'Mostrador (MOSTRADOR)',
    icon: Store,
  },
};

export const ROLE_OPTIONS: { value: RolUsuario; label: string }[] = (
  ['ADMIN', 'TECNICO', 'MOSTRADOR'] as const
).map((value) => ({
  value,
  label: ROLE_META[value].selectLabel,
}));

export function getRoleMeta(rol: string): RoleMeta {
  if (rol in ROLE_META) {
    return ROLE_META[rol as RolUsuario];
  }
  return ROLE_META.MOSTRADOR;
}
