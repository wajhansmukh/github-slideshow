import { requireRole, serviceDb } from "@/lib/db";
/** Deletes an enquiry and its private photos, for privacy requests. */
export async function POST(req: Request) {
  if (!(await requireRole(req, ["admin"]))) return Response.json({ error: "Not allowed" }, { status: 401 });
  const { id } = await req.json().catch(() => ({}));
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id)) return Response.json({ error: "Bad id" }, { status: 400 });
  const db = serviceDb()!, { data } = await db.from("leads").select("photos").eq("id", id).maybeSingle();
  if (!data) return Response.json({ error: "Not found" }, { status: 404 });
  if (data.photos.length) { const { error } = await db.storage.from("lead-photos").remove(data.photos); if (error) return Response.json({ error: "The photos could not be deleted, so the enquiry was kept. Please try again." }, { status: 502 }); }
  const { error } = await db.from("leads").delete().eq("id", id);
  return error ? Response.json({ error: error.message }, { status: 500 }) : Response.json({ ok: true });
}
