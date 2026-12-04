import type { Activity, Policy, WebCategory } from '../api/schemas';

export const CATEGORY_LABELS: Record<WebCategory, { label: string; hint: string }> = {
  adult: { label: 'Adult content', hint: 'Pornography and explicit material' },
  gambling: { label: 'Gambling', hint: 'Betting, casinos, lotteries' },
  violence: { label: 'Violence', hint: 'Graphic or gory content' },
  drugs: { label: 'Drugs', hint: 'Drug and alcohol promotion' },
  weapons: { label: 'Weapons', hint: 'Weapon sales and how-tos' },
  social_media: { label: 'Social media', hint: 'TikTok, Instagram, Snapchat, etc.' },
  gaming: { label: 'Gaming', hint: 'Online game sites and stores' },
  streaming: { label: 'Video streaming', hint: 'Netflix, Twitch, etc. (YouTube has its own toggle)' },
  dating: { label: 'Dating', hint: 'Dating and hookup sites' },
  proxy_vpn: { label: 'Proxies & VPN sites', hint: 'Sites used to get around filters' },
  malware: { label: 'Malware & phishing', hint: 'Known dangerous sites' },
  chat: { label: 'Chat & forums', hint: 'Anonymous chat rooms and forums' },
};

export function localDateKey(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function minutesUsedOn(activity: Activity | undefined, date: string): number {
  if (!activity) return 0;
  return Math.round(activity.appUsage.filter((r) => r.date === date).reduce((sum, r) => sum + r.minutes, 0));
}

export function effectiveBudget(policy: Policy | undefined): number | null {
  if (!policy || policy.dailyBudgetMinutes == null) return null;
  return policy.dailyBudgetMinutes + (policy.bonusMinutesToday ?? 0);
}

export function formatMinutes(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} h`;
  return `${h} h ${m} min`;
}

export function usageByDay(activity: Activity | undefined): Array<{ date: string; minutes: number }> {
  const map = new Map<string, number>();
  for (const r of activity?.appUsage ?? []) map.set(r.date, (map.get(r.date) ?? 0) + r.minutes);
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, minutes]) => ({ date, minutes: Math.round(minutes) }));
}

export function usageByApp(activity: Activity | undefined, date?: string) {
  const map = new Map<string, { appId: string; appName: string; minutes: number }>();
  for (const r of activity?.appUsage ?? []) {
    if (date && r.date !== date) continue;
    const cur = map.get(r.appId) ?? { appId: r.appId, appName: r.appName ?? r.appId, minutes: 0 };
    cur.minutes += r.minutes;
    map.set(r.appId, cur);
  }
  return [...map.values()].sort((a, b) => b.minutes - a.minutes);
}

export function blockedByDomain(activity: Activity | undefined) {
  const map = new Map<string, { domain: string; category: string | null; count: number }>();
  for (const v of activity?.webVisits ?? []) {
    if (!v.blocked) continue;
    const cur = map.get(v.domain) ?? { domain: v.domain, category: v.category ?? null, count: 0 };
    cur.count++;
    map.set(v.domain, cur);
  }
  return [...map.values()].sort((a, b) => b.count - a.count);
}

/** Normalise user-typed domains: strip scheme/path/www, lowercase. Returns null if invalid. */
export function normalizeDomain(input: string): string | null {
  let d = input.trim().toLowerCase();
  d = d.replace(/^[a-z]+:\/\//, '').split(/[/?#]/)[0].replace(/^www\./, '').replace(/:\d+$/, '');
  if (!/^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(d)) return null;
  return d;
}
