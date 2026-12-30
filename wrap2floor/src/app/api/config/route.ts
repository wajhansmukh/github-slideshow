import { env, integrations } from "@/lib/env";
export const dynamic = "force-dynamic";
/** Public runtime switches. Contains no secrets: a Turnstile site key and a GA ID are public by design. */
export function GET() {
  const i = integrations(), ga = env("GA_MEASUREMENT_ID");
  return Response.json({ chat: i.ai, form: i.database, turnstile: i.turnstile ? env("TURNSTILE_SITE_KEY") : null, ga: /^G-[A-Z0-9]+$/.test(ga) ? ga : null }, { headers: { "cache-control": "public, max-age=60" } });
}
