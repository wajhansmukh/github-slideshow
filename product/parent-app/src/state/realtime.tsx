import React, { createContext, useContext, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../api';
import type { Alert, ChildRequest, Device, RealtimeStatus } from '../api';
import { mergeDevice, prependUnique, qk } from './queries';

const RealtimeContext = createContext<RealtimeStatus>('closed');

/**
 * Connects to WS /v1/parents/ws while signed in and merges pushes into the
 * TanStack Query cache so every screen updates live.
 */
export function RealtimeProvider({ enabled, children }: { enabled: boolean; children: React.ReactNode }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<RealtimeStatus>('closed');

  useEffect(() => {
    if (!enabled) return;
    let wasClosed = false;
    const unsub = api.subscribe({
      onStatus: (s) => {
        setStatus(s);
        if (s === 'closed') wasClosed = true;
        // After a reconnect, refetch anything we may have missed.
        if (s === 'open' && wasClosed) {
          wasClosed = false;
          qc.invalidateQueries();
        }
      },
      onMessage: (msg) => {
        switch (msg.kind) {
          case 'alert':
            qc.setQueryData<Alert[]>(qk.alerts, (old) => prependUnique(old, msg.payload));
            break;
          case 'request':
            if (msg.payload.status === 'pending')
              qc.setQueryData<ChildRequest[]>(qk.requests, (old) => prependUnique(old, msg.payload));
            else
              qc.setQueryData<ChildRequest[]>(qk.requests, (old) => old?.filter((r) => r.id !== msg.payload.id));
            break;
          case 'device_status': {
            const p = msg.payload;
            const keys = p.childId
              ? [qk.devices(p.childId)]
              : qc.getQueriesData<Device[]>({ queryKey: ['devices'] }).map(([k]) => k);
            for (const key of keys) qc.setQueryData<Device[]>(key, (old) => mergeDevice(old, p as Partial<Device> & { id: string }));
            break;
          }
        }
      },
    });
    return () => {
      unsub();
      setStatus('closed');
    };
  }, [enabled, qc]);

  return <RealtimeContext.Provider value={status}>{children}</RealtimeContext.Provider>;
}

export const useRealtimeStatus = () => useContext(RealtimeContext);
