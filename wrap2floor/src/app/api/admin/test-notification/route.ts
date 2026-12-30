import { requireRole } from "@/lib/db";
import { testNotifications } from "@/lib/notify";
export async function POST(req: Request) { return (await requireRole(req, ["admin"])) ? Response.json(await testNotifications()) : Response.json({ error: "Not allowed" }, { status: 401 }); }
