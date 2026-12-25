import React, { createContext, useCallback, useContext, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { setUnauthorizedHandler } from '../api/client.ts';
import type { AuthUser, MeResponse } from '../api/types.ts';
import { authKeys } from '../queries/auth/keys.ts';
import { useMe } from '../queries/auth/queries.ts';
import { useLogout } from '../queries/auth/mutations.ts';

interface AuthContextValue {
  currentUser: AuthUser | null;
  isLoading: boolean;
  login: (user: AuthUser) => void;
  logout: () => Promise<void>;
  lock: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const { data, isLoading } = useMe();
  const logoutMutation = useLogout();

  const currentUser = data?.user ?? null;

  const clearSessionState = useCallback(() => {
    queryClient.clear();
    queryClient.setQueryData<MeResponse>(authKeys.me(), { user: null });
  }, [queryClient]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearSessionState();
    });
    return () => {
      setUnauthorizedHandler(null);
    };
  }, [clearSessionState]);

  const login = useCallback(
    (user: AuthUser) => {
      queryClient.setQueryData<MeResponse>(authKeys.me(), { user });
    },
    [queryClient]
  );

  const logout = useCallback(async () => {
    try {
      await logoutMutation.mutateAsync();
    } catch {
      // Clear local session state even if network request fails
    } finally {
      clearSessionState();
    }
  }, [logoutMutation, clearSessionState]);

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        isLoading,
        login,
        logout,
        lock: logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth debe ser utilizado dentro de un AuthProvider');
  }
  return context;
}
