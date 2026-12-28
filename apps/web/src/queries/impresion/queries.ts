import { queryOptions, useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../api/client.ts';
import type {
  ColaImpresionLocal,
  ConfiguracionNegocio,
  Impresora,
  RolImpresora,
} from '../../api/types.ts';
import { impresionKeys } from './keys.ts';

export async function fetchImpresoras(init?: {
  signal?: AbortSignal;
}): Promise<Impresora[]> {
  return apiFetch<Impresora[]>('/impresion/impresoras', { signal: init?.signal });
}

export async function fetchColasLocales(init?: {
  signal?: AbortSignal;
}): Promise<ColaImpresionLocal[]> {
  return apiFetch<ColaImpresionLocal[]>('/impresion/colas-locales', {
    signal: init?.signal,
  });
}

export async function fetchConfiguracionNegocio(init?: {
  signal?: AbortSignal;
}): Promise<ConfiguracionNegocio> {
  return apiFetch<ConfiguracionNegocio>('/impresion/negocio', {
    signal: init?.signal,
  });
}

export const impresionQueries = {
  impresoras: () =>
    queryOptions({
      queryKey: impresionKeys.impresoras(),
      queryFn: ({ signal }) => fetchImpresoras({ signal }),
      staleTime: 1000 * 60 * 2,
    }),
  colasLocales: () =>
    queryOptions({
      queryKey: impresionKeys.colasLocales(),
      queryFn: ({ signal }) => fetchColasLocales({ signal }),
      staleTime: 1000 * 30,
      retry: false,
    }),
  negocio: () =>
    queryOptions({
      queryKey: impresionKeys.negocio(),
      queryFn: ({ signal }) => fetchConfiguracionNegocio({ signal }),
      staleTime: 1000 * 60 * 5,
    }),
};

export function selectImpresoraPorRol(
  impresoras: Impresora[] | undefined,
  rol: RolImpresora
): Impresora | undefined {
  if (!impresoras || impresoras.length === 0) return undefined;
  const activas = impresoras.filter((p) => p.rol === rol && p.activa);
  if (activas.length === 0) return undefined;
  return activas.find((p) => p.esPredeterminada) ?? activas[0];
}

export function useImpresoras() {
  return useQuery(impresionQueries.impresoras());
}

export function useColasLocales(enabled = false) {
  return useQuery({
    ...impresionQueries.colasLocales(),
    enabled,
  });
}

export function useConfiguracionNegocio() {
  return useQuery(impresionQueries.negocio());
}
