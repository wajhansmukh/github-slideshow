"use client";
/* Local tool: draws one exact frame for scripts/reels.mjs. Not part of production builds (see next.config.ts). */
import { useEffect, useRef, useState } from "react";
import Stage, { type Drive } from "@/three/Stage";
export default function Page() {
  const [q, setQ] = useState<URLSearchParams | null>(null), d = useRef<Drive>({ scene: "kitchen", t: 0.5, sweep: 1, mode: "path", yaw: 0, pitch: 0 });
  useEffect(() => { const p = new URLSearchParams(location.search); Object.assign(d.current, { scene: p.get("s") || "kitchen", t: +(p.get("t") || 0.5), sweep: +(p.get("w") || 1), pool: p.has("pool"), mode: p.has("look") ? "look" : "path", yaw: +(p.get("yaw") || 0), slide: +(p.get("slide") || 0), cam: p.get("cam") || undefined }); (window as unknown as { drive: Drive }).drive = d.current; setQ(p); }, []);
  return <div style={{ position: "fixed", inset: 0 }}>{q && <Stage label="" drive={d} snap onReady={(id) => { document.body.dataset.ready = id; }} />}</div>;
}
