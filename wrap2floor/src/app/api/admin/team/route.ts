import { z } from "zod";
import { requireRole, serviceDb } from "@/lib/db";
import { SITE } from "@/content/site";
const body = z.object({ email: z.email().max(200), role: z.enum(["admin", "staff"]) });
/** Invites a person by email, or gives an existing user a role. */
export async function POST(req: Request) {
  const me = await requireRole(req, ["admin"]);
  if (!me) return Response.json({ error: "Not allowed" }, { status: 401 });
  const p = body.safeParse(await req.json().catch(() => null));
  if (!p.success) return Response.json({ error: "Please enter a valid email address and role." }, { status: 400 });
  const db = serviceDb()!, email = p.data.email.toLowerCase();
  if (email === me.email.toLowerCase()) return Response.json({ error: "You cannot change your own role." }, { status: 400 });
  let id: string | undefined;
  const inv = await db.auth.admin.inviteUserByEmail(email, { redirectTo: `${SITE.url}/admin` });
  if (inv.data?.user) id = inv.data.user.id;
  else for (let page = 1; page <= 20 && !id; page++) { const { data } = await db.auth.admin.listUsers({ page, perPage: 200 }); id = data?.users.find((u) => u.email?.toLowerCase() === email)?.id; if (!data || data.users.length < 200) break; }
  if (!id) return Response.json({ error: `The invitation could not be sent: ${inv.error?.message ?? "unknown error"}` }, { status: 502 });
  const { error } = await db.from("profiles").upsert({ user_id: id, email, role: p.data.role });
  return error ? Response.json({ error: error.message }, { status: 500 }) : Response.json({ ok: true, invited: !!inv.data?.user });
}
