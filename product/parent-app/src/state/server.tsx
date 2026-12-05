import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { DEFAULT_API_URL, getApiBaseUrl, IS_MOCK, normalizeBaseUrl, setApiBaseUrl } from '../api';
import { storage } from './storage';

const KEY = 'kinguard.serverUrl.v1';

interface ServerState {
  ready: boolean;
  url: string;
  /** Saves and applies a new server address; returns the normalised URL or null if invalid. */
  setUrl(url: string): Promise<string | null>;
  reset(): Promise<void>;
}

const ServerContext = createContext<ServerState | null>(null);

/**
 * The backend is self-hosted (home network or a small VPS), so its address is
 * configured in the app rather than baked in. Loaded before auth so stored
 * sessions talk to the right server.
 */
export function ServerProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [url, setUrlState] = useState(getApiBaseUrl());

  useEffect(() => {
    storage
      .get(KEY)
      .then((v) => {
        if (v && !IS_MOCK && setApiBaseUrl(v)) setUrlState(getApiBaseUrl());
      })
      .finally(() => setReady(true));
  }, []);

  const setUrl = useCallback(async (input: string) => {
    const n = normalizeBaseUrl(input);
    if (!n) return null;
    setApiBaseUrl(n);
    setUrlState(getApiBaseUrl());
    await storage.set(KEY, n);
    return n;
  }, []);

  const reset = useCallback(async () => {
    setApiBaseUrl(DEFAULT_API_URL);
    setUrlState(getApiBaseUrl());
    await storage.remove(KEY);
  }, []);

  return <ServerContext.Provider value={{ ready, url, setUrl, reset }}>{ready ? children : null}</ServerContext.Provider>;
}

export function useServer(): ServerState {
  const v = useContext(ServerContext);
  if (!v) throw new Error('useServer must be used inside ServerProvider');
  return v;
}
