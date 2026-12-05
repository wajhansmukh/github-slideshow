import type { Platform } from '../api/schemas';
import { PLATFORMS } from '../api/schemas';

/**
 * Product scope (Dec 2026): personal/family use, child devices on Android and
 * Windows only. iOS and Fire code paths stay in place but are switched off here.
 * Override at build time with EXPO_PUBLIC_CHILD_PLATFORMS=android,windows,ios,fire.
 */
export function parsePlatforms(raw: string | undefined): Platform[] {
  if (!raw) return ['android', 'windows'];
  const list = raw
    .split(',')
    .map((s) => s.trim())
    .filter((s): s is Platform => (PLATFORMS as readonly string[]).includes(s));
  return list.length ? list : ['android', 'windows'];
}

export const ENABLED_CHILD_PLATFORMS: Platform[] = parsePlatforms(process.env.EXPO_PUBLIC_CHILD_PLATFORMS);

/** Billing/subscription UI is hidden for personal use. EXPO_PUBLIC_SHOW_BILLING=1 brings it back. */
export const SHOW_BILLING = process.env.EXPO_PUBLIC_SHOW_BILLING === '1';
