import { afterEach, describe, expect, it, mock } from 'bun:test';
import { ApiClientError, apiFetch, setUnauthorizedHandler } from './client.ts';

describe('apiFetch & unauthorized handler', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    setUnauthorizedHandler(null);
  });

  it('always sends credentials: "include" in fetch options', async () => {
    let capturedInit: RequestInit | undefined;
    globalThis.fetch = mock(async (_input: RequestInfo | URL, init?: RequestInit) => {
      capturedInit = init;
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as unknown as typeof fetch;

    const result = await apiFetch<{ ok: boolean }>('/auth/me');
    expect(result).toEqual({ ok: true });
    expect(capturedInit?.credentials).toBe('include');
  });

  it('invokes unauthorized handler on 401 for non-login endpoints', async () => {
    let unauthorizedCalls = 0;
    setUnauthorizedHandler(() => {
      unauthorizedCalls += 1;
    });

    globalThis.fetch = mock(async () => {
      return new Response(JSON.stringify({ error: 'Sesión expirada' }), {
        status: 401,
        statusText: 'Unauthorized',
        headers: { 'Content-Type': 'application/json' },
      });
    }) as unknown as typeof fetch;

    await expect(apiFetch('/taller/tickets')).rejects.toBeInstanceOf(ApiClientError);
    expect(unauthorizedCalls).toBe(1);
  });

  it('does NOT invoke unauthorized handler on 401 for /auth/login', async () => {
    let unauthorizedCalls = 0;
    setUnauthorizedHandler(() => {
      unauthorizedCalls += 1;
    });

    globalThis.fetch = mock(async () => {
      return new Response(JSON.stringify({ error: 'PIN incorrecto' }), {
        status: 401,
        statusText: 'Unauthorized',
        headers: { 'Content-Type': 'application/json' },
      });
    }) as unknown as typeof fetch;

    await expect(
      apiFetch('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ usuarioId: 1, pin: '9999' }),
      })
    ).rejects.toBeInstanceOf(ApiClientError);
    expect(unauthorizedCalls).toBe(0);
  });
});
