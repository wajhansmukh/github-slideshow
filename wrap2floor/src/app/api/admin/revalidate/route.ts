import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/db";
export async function POST(req: Request) {
  if (!(await requireRole(req, ["admin"]))) return Response.json({ error: "Not allowed" }, { status: 401 });
  revalidatePath("/", "layout");
  return Response.json({ ok: true });
}
