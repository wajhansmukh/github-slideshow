import { after } from "next/server";
import { leadFields } from "@/lib/lead-schema";
import { createLead } from "@/lib/leads";
import { processLead } from "@/lib/agent";
import { allow, humanCheck, sameOrigin } from "@/lib/security";
import { serviceLabel } from "@/content/services";
import { waLink } from "@/content/site";

const bad = (status: number, error: string, fields?: Record<string, string>) => Response.json({ ok: false, error, fields }, { status });
export async function POST(req: Request) {
  if (!sameOrigin(req)) return bad(403, "Request blocked.");
  const raw = await req.text();
  if (raw.length > 20_000) return bad(413, "That message is too long.");
  let body: Record<string, unknown>;
  try { body = JSON.parse(raw); } catch { return bad(400, "We could not read that request."); }
  if (!body || typeof body !== "object") return bad(400, "We could not read that request.");
  // hidden field and time-to-fill: people never trip these, simple bots do
  if (body.company_website || typeof body.elapsed !== "number" || body.elapsed < 2500) return bad(422, "Your message looked automated. Please wait a few seconds and try again, or use WhatsApp.");
  const p = leadFields.safeParse(body);
  if (!p.success) return bad(422, "Please check the highlighted fields.", Object.fromEntries(p.error.issues.map((i) => [String(i.path[0]), i.message])));
  if (!(await allow(req, "lead", 6, 3600))) return bad(429, "Too many enquiries from this connection. Please message us on WhatsApp.");
  if (!(await humanCheck(req, body.turnstile))) return bad(403, "The security check did not pass. Please try again.");
  try {
    const row = await createLead(p.data, "form");
    if (!row.duplicate) after(() => processLead(row.id));
    return Response.json({ ok: true, ref: row.ref, duplicate: row.duplicate, whatsapp: waLink(`Hello WRAP2FLOOR, I just sent enquiry ${row.ref} for ${serviceLabel(p.data.service)}. I would like to follow up.`) });
  } catch (e) {
    console.error("lead not saved:", e instanceof Error ? e.message : e);
    return bad(503, "Your enquiry was not saved because of a problem on our side. Please send it on WhatsApp instead.");
  }
}
