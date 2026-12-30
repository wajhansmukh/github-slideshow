import { requireRole, serviceDb } from "@/lib/db";
import { processLead } from "@/lib/agent";
export async function POST(req: Request) {
  if (!(await requireRole(req, ["admin", "staff"]))) return Response.json({ error: "Not allowed" }, { status: 401 });
  const { id } = await req.json().catch(() => ({}));
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id)) return Response.json({ error: "Bad id" }, { status: 400 });
  // a rules-based analysis is redone in case the AI is available now
  await serviceDb()!.from("leads").update({ analyzed_at: null }).eq("id", id).eq("analysis_source", "rules");
  await processLead(id);
  return Response.json({ ok: true });
}
