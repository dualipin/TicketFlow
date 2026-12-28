import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../../api/client.ts';
import type {
  AbrirCajonInput,
  ConfiguracionNegocio,
  CreateImpresoraInput,
  DiscoverImpresorasRedQueryInput,
  Impresora,
  PrintComprobanteVentaInput,
  PrintEtiquetaPersonalizadaInput,
  PrintEtiquetaTicketInput,
  PrintEtiquetaVariacionInput,
  PrintJobResult,
  ResultadoDescubrimientoRed,
  UpdateConfiguracionNegocioInput,
  UpdateImpresoraInput,
} from '../../api/types.ts';
import { impresionKeys } from './keys.ts';

export async function createImpresora(
  payload: CreateImpresoraInput
): Promise<Impresora> {
  return apiFetch<Impresora>('/impresion/impresoras', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateImpresora(
  id: number,
  payload: UpdateImpresoraInput
): Promise<Impresora> {
  return apiFetch<Impresora>(`/impresion/impresoras/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function deleteImpresora(
  id: number
): Promise<{ ok: true; id: number }> {
  return apiFetch<{ ok: true; id: number }>(`/impresion/impresoras/${id}`, {
    method: 'DELETE',
  });
}

export async function testImpresora(id: number): Promise<PrintJobResult> {
  return apiFetch<PrintJobResult>(`/impresion/impresoras/${id}/prueba`, {
    method: 'POST',
  });
}

export async function updateConfiguracionNegocio(
  payload: UpdateConfiguracionNegocioInput
): Promise<ConfiguracionNegocio> {
  return apiFetch<ConfiguracionNegocio>('/impresion/negocio', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function printComprobanteVenta(
  ventaId: number,
  payload?: PrintComprobanteVentaInput
): Promise<PrintJobResult> {
  return apiFetch<PrintJobResult>(`/impresion/comprobantes/venta/${ventaId}`, {
    method: 'POST',
    body: JSON.stringify(payload ?? {}),
  });
}

export async function abrirCajon(
  payload?: AbrirCajonInput
): Promise<PrintJobResult> {
  return apiFetch<PrintJobResult>('/impresion/cajon/abrir', {
    method: 'POST',
    body: JSON.stringify(payload ?? {}),
  });
}

export async function printEtiquetaTicket(
  ticketId: number,
  payload?: PrintEtiquetaTicketInput
): Promise<PrintJobResult> {
  return apiFetch<PrintJobResult>(`/impresion/etiquetas/ticket/${ticketId}`, {
    method: 'POST',
    body: JSON.stringify(payload ?? {}),
  });
}

export async function printEtiquetaVariacion(
  variacionId: number,
  payload?: PrintEtiquetaVariacionInput
): Promise<PrintJobResult> {
  return apiFetch<PrintJobResult>(
    `/impresion/etiquetas/variacion/${variacionId}`,
    {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    }
  );
}

export async function printEtiquetaPersonalizada(
  payload: PrintEtiquetaPersonalizadaInput
): Promise<PrintJobResult> {
  return apiFetch<PrintJobResult>('/impresion/etiquetas/personalizada', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function discoverImpresorasRed(
  params: DiscoverImpresorasRedQueryInput = {},
  signal?: AbortSignal
): Promise<ResultadoDescubrimientoRed> {
  const search = new URLSearchParams();
  if (params.puerto !== undefined) {
    search.set('puerto', String(params.puerto));
  }
  if (params.subred && params.subred.trim() !== '') {
    search.set('subred', params.subred.trim());
  }
  const qs = search.toString();
  return apiFetch<ResultadoDescubrimientoRed>(
    `/impresion/red/descubrir${qs ? `?${qs}` : ''}`,
    { signal }
  );
}

export function useCreateImpresora() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createImpresora,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: impresionKeys.impresoras() });
    },
  });
}

export function useUpdateImpresora() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: UpdateImpresoraInput }) =>
      updateImpresora(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: impresionKeys.impresoras() });
    },
  });
}

export function useDeleteImpresora() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteImpresora,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: impresionKeys.impresoras() });
    },
  });
}

export function useTestImpresora() {
  return useMutation({
    mutationFn: testImpresora,
  });
}

export function useUpdateConfiguracionNegocio() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateConfiguracionNegocio,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: impresionKeys.negocio() });
    },
  });
}

export function usePrintComprobanteVenta() {
  return useMutation({
    mutationFn: ({
      ventaId,
      payload,
    }: {
      ventaId: number;
      payload?: PrintComprobanteVentaInput;
    }) => printComprobanteVenta(ventaId, payload),
  });
}

export function useAbrirCajon() {
  return useMutation({
    mutationFn: (payload?: AbrirCajonInput) => abrirCajon(payload),
  });
}

export function usePrintEtiquetaTicket() {
  return useMutation({
    mutationFn: ({
      ticketId,
      payload,
    }: {
      ticketId: number;
      payload?: PrintEtiquetaTicketInput;
    }) => printEtiquetaTicket(ticketId, payload),
  });
}

export function usePrintEtiquetaVariacion() {
  return useMutation({
    mutationFn: ({
      variacionId,
      payload,
    }: {
      variacionId: number;
      payload?: PrintEtiquetaVariacionInput;
    }) => printEtiquetaVariacion(variacionId, payload),
  });
}

export function usePrintEtiquetaPersonalizada() {
  return useMutation({
    mutationFn: printEtiquetaPersonalizada,
  });
}

export function useDiscoverImpresorasRed() {
  return useMutation({
    mutationFn: ({
      puerto,
      subred,
      signal,
    }: DiscoverImpresorasRedQueryInput & { signal?: AbortSignal }) =>
      discoverImpresorasRed({ puerto, subred }, signal),
  });
}
