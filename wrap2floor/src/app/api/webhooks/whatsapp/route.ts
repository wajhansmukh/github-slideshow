import { createHmac } from "node:crypto";
import { env } from "@/lib/env";
import { serviceDb } from "@/lib/db";
import { safeEqual } from "@/lib/security";
/** Meta calls this with delivery receipts, so "accepted" can become "delivered" or "failed" in the dashboard. */
export function GET(req: Request) {
  const q = new URL(req.url).searchParams, t = env("WHATSAPP_VERIFY_TOKEN");
  return t && q.get("hub.mode") === "subscribe" && safeEqual(q.get("hub.verify_token") || "", t) ? new Response(q.get("hub.challenge") || "", { headers: { "content-type": "text/plain" } }) : new Response("Forbidden", { status: 403 });
}
export async function POST(req: Request) {
  const raw = await req.text(), secret = env("WHATSAPP_APP_SECRET"), db = serviceDb();
  if (!secret || !db || !safeEqual(req.headers.get("x-hub-signature-256") || "", `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}`)) return new Response("Forbidden", { status: 403 });
  type S = { id: string; status: string; errors?: { title?: string; message?: string }[] };
  let b: { entry?: { changes?: { value?: { statuses?: S[] } }[] }[] };
  try { b = JSON.parse(raw); } catch { return new Response("Bad request", { status: 400 }); }
  for (const s of b.entry?.flatMap((e) => e.changes?.flatMap((c) => c.value?.statuses ?? []) ?? []) ?? []) {
    const status = s.status === "failed" ? "failed" : s.status === "delivered" || s.status === "read" ? "delivered" : null;
    if (status) await db.from("notifications").update({ status, error: status === "failed" ? (s.errors?.[0]?.message || s.errors?.[0]?.title || "Delivery failed").slice(0, 300) : null, updated_at: new Date().toISOString() }).eq("provider_id", s.id);
  }
  return new Response("ok");
}
