import { useQuery } from '@tanstack/react-query';
import { api } from './client';

/** Client polls sit above the server TTL cache (30s deployments, 5m envs). */
const APPS_POLL_MS = 45_000;

export function useSession() {
  return useQuery({
    queryKey: ['session'],
    queryFn: api.session,
    staleTime: 60_000,
    retry: 1,
  });
}

export function useEnvironments(enabled: boolean) {
  return useQuery({
    queryKey: ['envs'],
    queryFn: api.environments,
    enabled,
    staleTime: 5 * 60_000,
  });
}

export function useApps(envId: string | null) {
  return useQuery({
    queryKey: ['apps', envId],
    queryFn: () => api.apps(envId!),
    enabled: envId !== null,
    refetchInterval: APPS_POLL_MS,
    // Pause polling when the tab is hidden to save Anypoint rate budget
    refetchIntervalInBackground: false,
    staleTime: 30_000,
  });
}

export function useAppDetail(envId: string | null, appId: string | null) {
  return useQuery({
    queryKey: ['app', envId, appId],
    queryFn: () => api.appDetail(envId!, appId!),
    enabled: envId !== null && appId !== null,
    staleTime: 30_000,
  });
}

export function useLogs(envId: string | null, appId: string | null, search: string, submitted: boolean) {
  return useQuery({
    queryKey: ['logs', envId, appId, search],
    queryFn: () => api.logs(envId!, appId!, search),
    enabled: submitted && envId !== null && appId !== null,
    staleTime: 15_000,
    retry: 1,
  });
}
