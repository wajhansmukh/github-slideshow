import "server-only";
import { createHmac } from "node:crypto";
import { env, integrations } from "./env";
import { serviceDb } from "./db";
import type { Lead } from "./leads";
import { serviceLabel } from "@/content/services";
import { SITE } from "@/content/site";

type Result = { status: "accepted" | "failed" | "not_configured"; id?: string; error?: string };
type Channel = "whatsapp" | "email" | "webhook";
const oneLine = (s: string, n: number) => s.replace(/\s+/g, " ").trim().slice(0, n) || "-";
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fail = async (r: Response) => ({ status: "failed" as const, error: `HTTP ${r.status}: ${(await r.text()).slice(0, 300)}` });

/** Business-initiated WhatsApp messages must use an approved template; see README for the exact text to submit. */
async function whatsapp(l: Lead): Promise<Result> {
  if (!integrations().whatsapp) return { status: "not_configured" };
  const params = [l.ref, `${l.name} (${(l.ai_intent || "new").toUpperCase()} intent)`, serviceLabel(l.ai_category || l.service), l.phone, l.location, l.ai_summary || l.details].map((t, i) => ({ type: "text", text: oneLine(t, i === 5 ? 600 : 120) }));
  const r = await fetch(`https://graph.facebook.com/${env("WHATSAPP_GRAPH_VERSION") || "v23.0"}/${env("WHATSAPP_PHONE_NUMBER_ID")}/messages`, {
    method: "POST", signal: AbortSignal.timeout(12_000), headers: { authorization: `Bearer ${env("WHATSAPP_TOKEN")}`, "content-type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to: (env("OWNER_WHATSAPP") || SITE.phone).replace(/\D/g, ""), type: "template", template: { name: env("WHATSAPP_TEMPLATE_NAME"), language: { code: env("WHATSAPP_TEMPLATE_LANG") || "en" }, components: [{ type: "body", parameters: params }] } }),
  });
  if (!r.ok) return fail(r);
  return { status: "accepted", id: ((await r.json()) as { messages?: { id: string }[] }).messages?.[0]?.id };
}
async function email(l: Lead): Promise<Result> {
  if (!integrations().email) return { status: "not_configured" };
  const rows: [string, string | null][] = [["Reference", l.ref], ["Intent", `${l.ai_intent} - ${l.ai_reason}`], ["Suggested next step", l.ai_next_step], ["Name", l.name], ["Phone / WhatsApp", l.phone], ["Email", l.email], ["Service", serviceLabel(l.service)], ["Location", l.location], ["Property", l.property_type], ["Budget", l.budget], ["Preferred visit", l.preferred_date && `${l.preferred_date} ${l.preferred_slot || ""}`], ["Contact by", l.contact_method], ["Photos", l.photos.length ? `${l.photos.length} (open in dashboard)` : null], ["Details", l.details]];
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST", signal: AbortSignal.timeout(12_000), headers: { authorization: `Bearer ${env("RESEND_API_KEY")}`, "content-type": "application/json", "idempotency-key": `lead-${l.id}` },
    body: JSON.stringify({ from: env("EMAIL_FROM"), to: [env("OWNER_EMAIL")], reply_to: l.email || undefined, subject: `[${(l.ai_intent || "new").toUpperCase()}] ${serviceLabel(l.service)} - ${oneLine(l.name, 60)} (${l.ref})`,
      html: `<div style="font-family:Arial,sans-serif;max-width:600px"><h2>New enquiry</h2><p>${esc(l.ai_summary || "")}</p><table cellpadding="8" style="border-collapse:collapse;width:100%">${rows.filter(([, v]) => v).map(([k, v]) => `<tr><td style="border-bottom:1px solid #ddd;color:#666;vertical-align:top">${k}</td><td style="border-bottom:1px solid #ddd;white-space:pre-wrap">${esc(v!)}</td></tr>`).join("")}</table><p><a href="https://wa.me/${l.phone.replace(/\D/g, "")}">Reply on WhatsApp</a> &nbsp; <a href="${SITE.url}/admin">Open dashboard</a></p></div>` }),
  });
  if (!r.ok) return fail(r);
  return { status: "accepted", id: ((await r.json()) as { id?: string }).id };
}
async function webhook(l: Lead): Promise<Result> {
  if (!integrations().webhook) return { status: "not_configured" };
  const { photos, admin_notes: _n, ...rest } = l, body = JSON.stringify({ event: "lead.created", lead: { ...rest, photo_count: photos.length } }), ts = Math.floor(Date.now() / 1000).toString();
  const r = await fetch(env("LEAD_WEBHOOK_URL"), { method: "POST", signal: AbortSignal.timeout(12_000), body, headers: { "content-type": "application/json", "x-w2f-delivery": l.id, "x-w2f-timestamp": ts, "x-w2f-signature": `sha256=${createHmac("sha256", env("LEAD_WEBHOOK_SECRET")).update(`${ts}.${body}`).digest("hex")}` } });
  return r.ok ? { status: "accepted" } : fail(r);
}
const senders: Record<Channel, (l: Lead) => Promise<Result>> = { whatsapp, email, webhook };
const attempt = (c: Channel, l: Lead) => senders[c](l).catch((e): Result => ({ status: "failed", error: String(e?.message || e).slice(0, 300) }));

export async function notifyOwner(l: Lead) {
  const db = serviceDb();
  if (!db) return;
  const { data } = await db.from("notifications").select("channel,status,attempts").eq("lead_id", l.id);
  await Promise.all((Object.keys(senders) as Channel[]).map(async (c) => {
    const prev = data?.find((n) => n.channel === c);
    if (prev && (prev.status === "accepted" || prev.status === "delivered")) return;
    const r = await attempt(c, l);
    if (r.status === "failed") console.error(`notification ${c} failed for ${l.ref}: ${r.error}`);
    await db.from("notifications").upsert({ lead_id: l.id, channel: c, status: r.status, attempts: r.status === "not_configured" ? 0 : (prev?.attempts ?? 0) + 1, provider_id: r.id ?? null, error: r.error ?? null, updated_at: new Date().toISOString() });
  }));
}
/** Sends a clearly marked sample through every channel, without touching the leads table. */
export async function testNotifications() {
  const now = new Date().toISOString();
  const l = { id: crypto.randomUUID(), ref: "W2F-TEST", created_at: now, updated_at: now, source: "form", name: "TEST MESSAGE", phone: SITE.phone, email: null, service: "kitchen-wrapping", location: "Dubai", property_type: null, details: "This is a test sent from the WRAP2FLOOR dashboard. No action needed.", budget: null, contact_method: "whatsapp", preferred_date: null, preferred_slot: null, appointment_status: "none", photos: [], status: "new", admin_notes: "", ai_category: null, ai_summary: "This is a test sent from the WRAP2FLOOR dashboard. No action needed.", ai_intent: "low", ai_reason: "Test message", ai_next_step: "None", analysis_source: "rules", analyzed_at: now } as Lead;
  return Object.fromEntries(await Promise.all((Object.keys(senders) as Channel[]).map(async (c) => [c, await attempt(c, l)])));
}
