import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../api';
import type { Family, Parent } from '../api';
import { storage } from './storage';

const KEY = 'kinguard.session.v1';

interface Session {
  token: string;
  parent: Parent;
  family?: Family;
}

interface AuthState {
  ready: boolean;
  session: Session | null;
  signIn(email: string, password: string): Promise<void>;
  signUp(input: { email: string; password: string; displayName: string; familyName: string }): Promise<void>;
  signOut(): Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const qc = useQueryClient();

  useEffect(() => {
    storage
      .get(KEY)
      .then((raw) => {
        if (!raw) return;
        const s = JSON.parse(raw) as Session;
        api.setToken(s.token);
        setSession(s);
      })
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);

  const persist = useCallback(async (s: Session) => {
    api.setToken(s.token);
    setSession(s);
    await storage.set(KEY, JSON.stringify(s));
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      ready,
      session,
      async signIn(email, password) {
        const r = await api.login({ email: email.trim(), password });
        qc.clear();
        await persist({ token: r.token, parent: r.parent });
      },
      async signUp(input) {
        const r = await api.register({ ...input, email: input.email.trim() });
        qc.clear();
        await persist({ token: r.token, parent: r.parent, family: r.family });
      },
      async signOut() {
        api.setToken(null);
        setSession(null);
        qc.clear();
        await storage.remove(KEY);
      },
    }),
    [ready, session, persist, qc],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(AuthContext);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}
