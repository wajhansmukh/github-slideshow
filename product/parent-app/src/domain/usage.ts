import type { Activity, Policy } from '../api/schemas';

export function minutesUsedOn(activity: Activity | undefined, date: string): number {
  if (!activity) return 0;
  return Math.round(activity.appUsage.filter((r) => r.date === date).reduce((sum, r) => sum + r.minutes, 0));
}

export function effectiveBudget(policy: Policy | undefined): number | null {
  if (!policy || policy.dailyBudgetMinutes == null) return null;
  return policy.dailyBudgetMinutes + (policy.bonusMinutesToday ?? 0);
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
