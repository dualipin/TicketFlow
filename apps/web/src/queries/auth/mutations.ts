import { useMutation } from '@tanstack/react-query';
import { apiFetch } from '../../api/client.ts';
import type { LoginPinPayload, LoginResponse } from '../../api/types.ts';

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
