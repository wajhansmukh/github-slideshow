import type { ApiClient } from './client';
import { HttpApiClient } from './client';
import { MockApiClient } from './mock';

export * from './client';
export * from './schemas';

/** EXPO_PUBLIC_* vars are inlined at build time by Expo. */
export const IS_MOCK = process.env.EXPO_PUBLIC_MOCK === '1';
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000';

export const api: ApiClient = IS_MOCK
  ? new MockApiClient({ failRate: Number(process.env.EXPO_PUBLIC_MOCK_FAIL_RATE ?? 0) || 0 })
  : new HttpApiClient({ baseUrl: API_URL });
