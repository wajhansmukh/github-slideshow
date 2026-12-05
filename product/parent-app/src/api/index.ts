import type { ApiClient } from './client';
import { HttpApiClient, normalizeBaseUrl } from './client';
import { MockApiClient } from './mock';

export * from './client';
export * from './schemas';

/** EXPO_PUBLIC_* vars are inlined at build time by Expo. */
export const IS_MOCK = process.env.EXPO_PUBLIC_MOCK === '1';
/** Build-time default; the parent can change it in Settings or on the login screen. */
export const DEFAULT_API_URL = normalizeBaseUrl(process.env.EXPO_PUBLIC_API_URL ?? '') || 'http://localhost:3000';

const http = IS_MOCK ? null : new HttpApiClient({ baseUrl: DEFAULT_API_URL });

export const api: ApiClient = http ?? new MockApiClient({ failRate: Number(process.env.EXPO_PUBLIC_MOCK_FAIL_RATE ?? 0) || 0 });

export function getApiBaseUrl(): string {
  return http?.getBaseUrl() ?? 'mock';
}

/** Point the app at another server. Returns false for an invalid address. */
export function setApiBaseUrl(url: string): boolean {
  const n = normalizeBaseUrl(url);
  if (!n) return false;
  http?.setBaseUrl(n);
  return true;
}
