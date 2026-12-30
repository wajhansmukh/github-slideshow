import { integrations } from "@/lib/env";
import { requireRole } from "@/lib/db";
export async function GET(req: Request) { return (await requireRole(req, ["admin", "staff"])) ? Response.json(integrations()) : Response.json({ error: "Not allowed" }, { status: 401 }); }
