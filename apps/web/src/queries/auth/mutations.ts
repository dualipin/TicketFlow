import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../../api/client.ts';
import type {
  CreateUsuarioInput,
  LoginPinPayload,
  LoginResponse,
  UpdateUsuarioInput,
  Usuario,
} from '../../api/types.ts';
import { authKeys } from './keys.ts';

export async function loginWithPin(payload: LoginPinPayload): Promise<LoginResponse> {
  return apiFetch<LoginResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function logoutSession(): Promise<{ message: string }> {
  return apiFetch<{ message: string }>('/auth/logout', {
    method: 'POST',
  });
}

export async function createUsuario(payload: CreateUsuarioInput): Promise<Usuario> {
  return apiFetch<Usuario>('/auth/usuarios', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateUsuario(
  id: number,
  payload: UpdateUsuarioInput
): Promise<Usuario> {
  return apiFetch<Usuario>(`/auth/usuarios/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function useLogin() {
  return useMutation({
    mutationFn: loginWithPin,
  });
}

export function useLogout() {
  return useMutation({
    mutationFn: logoutSession,
  });
}

export function useCreateUsuario() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createUsuario,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: authKeys.all });
    },
  });
}

export function useUpdateUsuario() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: UpdateUsuarioInput }) =>
      updateUsuario(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: authKeys.all });
    },
  });
}
