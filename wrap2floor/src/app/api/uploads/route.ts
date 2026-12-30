import { serviceDb } from "@/lib/db";
import { allow, sameOrigin, signPath } from "@/lib/security";

const kind = (b: Uint8Array) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? ["image/jpeg", "jpg"] : b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 ? ["image/png", "png"] : String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP" ? ["image/webp", "webp"] : null;
const bad = (status: number, error: string) => Response.json({ ok: false, error }, { status });
export async function POST(req: Request) {
  if (!sameOrigin(req)) return bad(403, "Request blocked.");
  if (Number(req.headers.get("content-length") || 0) > 8.5e6) return bad(413, "Photos can be up to 8 MB each.");
  const db = serviceDb();
  if (!db) return bad(503, "Photo upload is not available right now. You can send photos on WhatsApp.");
  if (!(await allow(req, "upload", 30, 3600))) return bad(429, "Too many uploads. Please send the rest on WhatsApp.");
  const file = (await req.formData().catch(() => null))?.get("file");
  if (!(file instanceof File)) return bad(400, "No photo received.");
  if (file.size > 8e6) return bad(413, "Photos can be up to 8 MB each.");
  const bytes = new Uint8Array(await file.arrayBuffer()), k = kind(bytes); // trust the bytes, not the file name
  if (!k) return bad(415, "Please use a JPG, PNG or WebP photo.");
  const path = `pending/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.${k[1]}`;
  const { error } = await db.storage.from("lead-photos").upload(path, bytes, { contentType: k[0] });
  if (error) { console.error("upload", error.message); return bad(502, "The photo could not be stored. Please try again."); }
  return Response.json({ ok: true, token: signPath(path) });
}
