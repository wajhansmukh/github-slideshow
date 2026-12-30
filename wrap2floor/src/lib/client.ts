"use client";
export type Config = { chat: boolean; form: boolean; turnstile: string | null; ga: string | null };
let cfg: Promise<Config> | null = null;
export const getConfig = () => (cfg ??= fetch("/api/config").then((r) => { if (!r.ok) throw new Error(); return r.json() as Promise<Config>; }).catch(() => { cfg = null; return { chat: false, form: true, turnstile: null, ga: null }; }));

/** Shrinks a photo to 1800 px in the browser. Faster on mobile data, and it drops location metadata. */
async function shrink(f: File): Promise<Blob> {
  if (!f.type.startsWith("image/")) throw new Error("Please choose a photo.");
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(f, { imageOrientation: "from-image" }); } catch { throw new Error("This photo format cannot be read. Please use JPG or PNG."); }
  const k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("This photo could not be prepared."))), "image/jpeg", 0.84));
}
export async function uploadPhoto(f: File): Promise<string> {
  const body = new FormData();
  body.set("file", await shrink(f), "photo.jpg");
  const r = await fetch("/api/uploads", { method: "POST", body }), j = await r.json().catch(() => ({}));
  if (!r.ok || !j.token) throw new Error(j.error || "The photo could not be uploaded.");
  return j.token;
}
export const track = (name: string, data: Record<string, string> = {}) => { const w = window as unknown as { gtag?: (...a: unknown[]) => void }; w.gtag?.("event", name, data); };
