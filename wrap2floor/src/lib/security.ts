import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "./env";
import { serviceDb } from "./db";

const hmac = (scope: string, v: string) => createHmac("sha256", `${scope}:${env("SUPABASE_SERVICE_ROLE_KEY")}`).update(v).digest("base64url");
export const safeEqual = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

/** Upload receipts: proves a storage path was issued by our upload endpoint. */
export const signPath = (p: string) => `${p}.${hmac("upload", p)}`;
export const verifyPath = (t: string) => { const i = t.lastIndexOf("."); const p = t.slice(0, i); return i > 0 && safeEqual(t.slice(i + 1), hmac("upload", p)) ? p : null; };

export const clientIp = (req: Request) => req.headers.get("cf-connecting-ip") || req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";

const mem = new Map<string, { n: number; until: number }>();
/** True when allowed. Uses the database (shared across instances); falls back to per-instance memory. */
export async function allow(req: Request, scope: string, limit: number, windowSec: number) {
  const key = `${scope}:${hmac("ip", clientIp(req)).slice(0, 22)}`; // raw IPs are never stored
  const db = serviceDb();
  if (db) {
    const { data, error } = await db.rpc("hit_rate_limit", { p_key: key, p_limit: limit, p_window: windowSec });
    if (!error) return data as boolean;
    console.error("rate limit rpc failed", error.message);
  }
  const now = Date.now(), e = mem.get(key);
  if (mem.size > 5000) mem.clear();
  if (!e || e.until < now) { mem.set(key, { n: 1, until: now + windowSec * 1000 }); return true; }
  return ++e.n <= limit;
}
/** Rejects cross-site browser posts. */
export function sameOrigin(req: Request) {
  const o = req.headers.get("origin");
  if (!o) return true;
  try { return new URL(o).host === (req.headers.get("x-forwarded-host") || req.headers.get("host")); } catch { return false; }
}
export async function humanCheck(req: Request, token: unknown) {
  if (!env("TURNSTILE_SECRET_KEY") || !env("TURNSTILE_SITE_KEY")) return true;
  if (typeof token !== "string" || !token) return false;
  try {
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: new URLSearchParams({ secret: env("TURNSTILE_SECRET_KEY"), response: token, remoteip: clientIp(req) }), signal: AbortSignal.timeout(6000) });
    return !!((await r.json()) as { success?: boolean }).success;
  } catch { return false; }
}
