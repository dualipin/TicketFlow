import { queryOptions, useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../api/client.ts';
import type { MeResponse, OperadorPublico, Usuario } from '../../api/types.ts';
import { authKeys } from './keys.ts';

export async function fetchOperadores(init?: {
  signal?: AbortSignal;
}): Promise<OperadorPublico[]> {
  return apiFetch<OperadorPublico[]>('/auth/operadores', { signal: init?.signal });
}

export async function fetchMe(init?: { signal?: AbortSignal }): Promise<MeResponse> {
  return apiFetch<MeResponse>('/auth/me', { signal: init?.signal });
}

export async function fetchUsuarios(init?: { signal?: AbortSignal }): Promise<Usuario[]> {
  return apiFetch<Usuario[]>('/auth/usuarios', { signal: init?.signal });
}

export const authQueries = {
  operadores: () =>
    queryOptions({
      queryKey: authKeys.operadores(),
      queryFn: ({ signal }) => fetchOperadores({ signal }),
      staleTime: 1000 * 60 * 5,
    }),
  me: () =>
    queryOptions({
      queryKey: authKeys.me(),
      queryFn: ({ signal }) => fetchMe({ signal }),
      staleTime: 1000 * 60 * 5,
      retry: false,
    }),
  usuarios: () =>
    queryOptions({
      queryKey: authKeys.usuarios(),
      queryFn: ({ signal }) => fetchUsuarios({ signal }),
      staleTime: 1000 * 60 * 5,
    }),
};

export function useOperadores() {
  return useQuery(authQueries.operadores());
}

export function useMe() {
  return useQuery(authQueries.me());
}

export function useUsuarios() {
  return useQuery(authQueries.usuarios());
}
