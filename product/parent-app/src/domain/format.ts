export function timeAgo(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return 'never';
  const diff = Math.max(0, now.getTime() - new Date(iso).getTime());
  const m = Math.round(diff / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? '' : 's'} ago`;
}

export const PLATFORM_LABELS = {
  android: 'Android',
  fire: 'Amazon Fire',
  ios: 'iPhone / iPad',
  windows: 'Windows PC',
} as const;

export const AGE_BAND_LABELS = { under8: 'Under 8', '8to12': '8–12', '13to17': '13–17' } as const;

/** Spell a pairing code for screen readers: "A B 3 K, 9 Q R T". */
export function spellCode(code: string): string {
  const chars = code.split('');
  return `${chars.slice(0, 4).join(' ')}, ${chars.slice(4).join(' ')}`;
}

export function formatCode(code: string): string {
  return `${code.slice(0, 4)} ${code.slice(4)}`;
}
