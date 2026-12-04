import { QueryClient, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api';
import type { Alert, Child, ChildRequest, Device, Policy, PolicyInput } from '../api';
import { notify } from './toast';

export const qk = {
  children: ['children'] as const,
  policy: (childId: string) => ['policy', childId] as const,
  devices: (childId: string) => ['devices', childId] as const,
  activity: (childId: string, days: number) => ['activity', childId, days] as const,
  alerts: ['alerts'] as const,
  requests: ['requests', 'pending'] as const,
  subscription: ['subscription'] as const,
};

export function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: true },
      mutations: { retry: 0 },
    },
  });
}

/** Alerts the backend cannot mark read (no endpoint in contract) are remembered locally. */
const locallyRead = new Set<string>();

export const useChildren = () => useQuery({ queryKey: qk.children, queryFn: () => api.listChildren() });

export function useChild(childId: string): Child | undefined {
  return useChildren().data?.find((c) => c.id === childId);
}

export const usePolicy = (childId: string) =>
  useQuery({ queryKey: qk.policy(childId), queryFn: () => api.getPolicy(childId), enabled: !!childId });

export const useDevices = (childId: string) =>
  useQuery({ queryKey: qk.devices(childId), queryFn: () => api.listDevices(childId), enabled: !!childId });

function rangeForDays(days: number) {
  const now = new Date();
  const start = new Date(now);
  start.setDate(start.getDate() - (days - 1));
  start.setHours(0, 0, 0, 0);
  return { from: start.toISOString(), to: now.toISOString() };
}

/** Activity for the last `days` days (1 = today only). */
export const useActivity = (childId: string, days = 1) =>
  useQuery({
    queryKey: qk.activity(childId, days),
    queryFn: () => api.getActivity(childId, rangeForDays(days)),
    enabled: !!childId,
    staleTime: 60_000,
  });

/** Today's activity for many children at once (family home). */
export function useTodayActivityMany(childIds: string[]) {
  return useQueries({
    queries: childIds.map((id) => ({
      queryKey: qk.activity(id, 1),
      queryFn: () => api.getActivity(id, rangeForDays(1)),
      staleTime: 60_000,
    })),
  });
}

export const useAlerts = () =>
  useQuery({
    queryKey: qk.alerts,
    queryFn: () => api.listAlerts(),
    select: (alerts: Alert[]) => alerts.map((a) => (locallyRead.has(a.id) ? { ...a, read: true } : a)),
  });

export const usePendingRequests = () =>
  useQuery({ queryKey: qk.requests, queryFn: () => api.listRequests({ status: 'pending' }) });

export const useSubscription = () => useQuery({ queryKey: qk.subscription, queryFn: () => api.getSubscription() });

// ---------------- mutations ----------------

/** Save a whole policy with optimistic update and rollback. */
export function useUpdatePolicy(childId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (next: Policy | PolicyInput) => api.putPolicy(childId, next),
    onMutate: async (next) => {
      await qc.cancelQueries({ queryKey: qk.policy(childId) });
      const prev = qc.getQueryData<Policy>(qk.policy(childId));
      if (prev) qc.setQueryData<Policy>(qk.policy(childId), { ...prev, ...next, version: prev.version });
      return { prev };
    },
    onError: (err, _next, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.policy(childId), ctx.prev);
      notify(`Couldn't save: ${(err as Error).message}. Your change was undone.`, 'error');
    },
    onSuccess: (saved) => {
      qc.setQueryData(qk.policy(childId), saved);
    },
  });
}

/** Pause / resume all of a child's devices (lock/unlock endpoints) — optimistic with rollback. */
export function useSetPaused(childId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (paused: boolean) => (paused ? api.lock(childId) : api.unlock(childId)),
    onMutate: async (paused) => {
      await qc.cancelQueries({ queryKey: qk.policy(childId) });
      const prev = qc.getQueryData<Policy>(qk.policy(childId));
      if (prev) qc.setQueryData<Policy>(qk.policy(childId), { ...prev, paused, pausedUntil: paused ? prev.pausedUntil : null });
      return { prev };
    },
    onError: (err, paused, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.policy(childId), ctx.prev);
      notify(`Couldn't ${paused ? 'pause' : 'resume'} devices: ${(err as Error).message}`, 'error');
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.policy(childId) }),
  });
}

export function useCreateChild() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { displayName: string; birthYear: number }) => api.createChild(input),
    onSuccess: (child) => {
      qc.setQueryData<Child[]>(qk.children, (old) => [...(old ?? []), child]);
    },
  });
}

export function useAnswerRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { request: ChildRequest; approved: boolean; minutes?: number }) =>
      api.answerRequest(v.request.id, { approved: v.approved, minutes: v.minutes }),
    onMutate: async ({ request }) => {
      await qc.cancelQueries({ queryKey: qk.requests });
      const prev = qc.getQueryData<ChildRequest[]>(qk.requests);
      qc.setQueryData<ChildRequest[]>(qk.requests, (old) => (old ?? []).filter((r) => r.id !== request.id));
      return { prev };
    },
    onError: (err, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.requests, ctx.prev);
      notify(`Couldn't send your answer: ${(err as Error).message}`, 'error');
    },
    onSuccess: (_r, { request, approved }) => {
      notify(approved ? 'Approved. Their device updates in a few seconds.' : 'Request declined.', 'info');
      qc.invalidateQueries({ queryKey: qk.policy(request.childId) });
    },
  });
}

export function useMarkAlertRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (alertId: string) => api.markAlertRead(alertId),
    onMutate: (alertId) => {
      locallyRead.add(alertId);
      qc.setQueryData<Alert[]>(qk.alerts, (old) => old?.map((a) => (a.id === alertId ? { ...a, read: true } : a)));
    },
  });
}

export function useCancelSubscription() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.cancelSubscription(),
    onSuccess: (s) => {
      if (s) qc.setQueryData(qk.subscription, s);
      notify(s ? 'Subscription canceled. No further charges.' : 'Billing is not connected yet.', 'info');
    },
    onError: (err) => notify(`Couldn't cancel: ${(err as Error).message}`, 'error'),
  });
}

// --------------- realtime cache merging (pure, exported for reuse) ---------------

export function mergeDevice(list: Device[] | undefined, patch: Partial<Device> & { id: string }): Device[] | undefined {
  if (!list) return list;
  const i = list.findIndex((d) => d.id === patch.id);
  if (i === -1) return patch.childId && isFullDevice(patch) ? [...list, patch] : list;
  const next = [...list];
  next[i] = { ...next[i], ...patch };
  return next;
}

function isFullDevice(d: Partial<Device>): d is Device {
  return !!(d.id && d.childId && d.platform && d.model !== undefined && d.online !== undefined);
}

export function prependUnique<T extends { id: string }>(list: T[] | undefined, item: T): T[] {
  return [item, ...(list ?? []).filter((x) => x.id !== item.id)];
}
