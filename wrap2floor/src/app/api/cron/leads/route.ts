import { env } from "@/lib/env";
import { safeEqual } from "@/lib/security";
import { sweep } from "@/lib/agent";
export async function POST(req: Request) {
  const s = env("CRON_SECRET");
  if (!s || !safeEqual(req.headers.get("authorization") || "", `Bearer ${s}`)) return Response.json({ error: "Not allowed" }, { status: 401 });
  return Response.json(await sweep());
}
