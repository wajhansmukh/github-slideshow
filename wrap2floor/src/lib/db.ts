import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env } from "./env";
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
/** Bypasses row level security. Server only; never import from a client component. */
export const serviceDb = () => (env("SUPABASE_URL") && env("SUPABASE_SERVICE_ROLE_KEY") ? createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), opts) : null);
/** Same visibility as an anonymous visitor. */
export const publicDb = () => (env("SUPABASE_URL") && env("SUPABASE_ANON_KEY") ? createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), opts) : null);

/** Verifies a dashboard bearer token and the caller's role. */
export async function requireRole(req: Request, roles: ("admin" | "staff")[]) {
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
  const db = serviceDb();
  if (!token || !db) return null;
  const { data } = await db.auth.getUser(token);
  if (!data.user) return null;
  const { data: p } = await db.from("profiles").select("role,email").eq("user_id", data.user.id).maybeSingle();
  return p && roles.includes(p.role) ? (p as { role: "admin" | "staff"; email: string }) : null;
}
