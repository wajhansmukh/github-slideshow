import "server-only";
import { serviceDb } from "./db";
import { verifyPath } from "./security";
import type { LeadInput } from "./lead-schema";

export type Lead = {
  id: string; ref: string; created_at: string; updated_at: string; source: "form" | "chat"; name: string; phone: string; email: string | null; service: string; location: string; property_type: string | null;
  details: string; budget: string | null; contact_method: string; preferred_date: string | null; preferred_slot: string | null; appointment_status: string; photos: string[]; status: string; admin_notes: string;
  ai_category: string | null; ai_summary: string | null; ai_intent: "high" | "medium" | "low" | null; ai_reason: string | null; ai_next_step: string | null; analysis_source: string | null; analyzed_at: string | null;
};
export class LeadStoreError extends Error {}

export async function createLead(input: LeadInput, source: "form" | "chat") {
  const db = serviceDb();
  if (!db) throw new LeadStoreError("Lead database is not configured");
  const { uploads, consent: _c, ...rest } = input;
  const photos: string[] = [];
  for (const t of uploads) {
    const from = verifyPath(t);
    if (!from) continue;
    const to = from.replace(/^pending\//, "leads/");
    const { error } = await db.storage.from("lead-photos").move(from, to);
    // already moved by an earlier submit of the same form: keep the final path
    if (error) { const dir = to.slice(0, to.lastIndexOf("/")), name = to.slice(to.lastIndexOf("/") + 1); const { data } = await db.storage.from("lead-photos").list(dir, { search: name }); if (!data?.some((f) => f.name === name)) { console.error("photo move failed", error.message); continue; } }
    photos.push(to);
  }
  const { data, error } = await db.rpc("create_lead", { p: { ...rest, source, photos } });
  const row = (data as { id: string; ref: string; duplicate: boolean }[] | null)?.[0];
  if (error || !row) throw new LeadStoreError(error?.message || "insert returned nothing");
  return row;
}
