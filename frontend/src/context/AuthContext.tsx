import { createContext, useContext, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiClientError, apiFetch, type PublicUserDto } from '../api/client';
import type { LoginInput, RegisterInput } from '../../../shared/validators';

interface AuthContextValue {
  user: PublicUserDto | null;
  isLoading: boolean;
  login: (input: LoginInput) => Promise<PublicUserDto>;
  register: (input: RegisterInput) => Promise<PublicUserDto>;
  logout: (beforeClear?: () => void) => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AUTH_QUERY_KEY = ['auth', 'me'] as const;

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();

  const meQuery = useQuery({
    queryKey: AUTH_QUERY_KEY,
    queryFn: async () => {
      const res = await apiFetch<{ user: PublicUserDto | null }>('/api/auth/session');
      return res.data.user;
    },
    retry: false,
    staleTime: 60 * 1000,
  });

  const loginMutation = useMutation({
    mutationFn: async (input: LoginInput) => {
      const res = await apiFetch<{ user: PublicUserDto }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      return res.data.user;
    },
    onSuccess: (user) => {
      queryClient.setQueryData(AUTH_QUERY_KEY, user);
    },
  });

  const registerMutation = useMutation({
    mutationFn: async (input: RegisterInput) => {
      const res = await apiFetch<{ user: PublicUserDto }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      return res.data.user;
    },
    onSuccess: (user) => {
      queryClient.setQueryData(AUTH_QUERY_KEY, user);
    },
  });

  const logoutMutation = useMutation({
    mutationFn: async (beforeClear?: () => void) => {
      await apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
      beforeClear?.();
    },
    onSuccess: () => {
      queryClient.setQueryData(AUTH_QUERY_KEY, null);
      queryClient.removeQueries({ queryKey: ['flats'] });
    },
  });

  const value: AuthContextValue = {
    user: meQuery.data ?? null,
    isLoading: meQuery.isLoading,
    login: loginMutation.mutateAsync,
    register: registerMutation.mutateAsync,
    logout: (beforeClear?: () => void) => logoutMutation.mutateAsync(beforeClear),
    refreshUser: async () => {
      await queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEY });
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
