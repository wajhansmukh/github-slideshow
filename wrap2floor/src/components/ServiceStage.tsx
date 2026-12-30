"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Finish } from "@/content/services";
import type { Drive } from "@/three/Stage";
import Compare from "./Compare";
import { Pic } from "./ui";
const Stage = dynamic(() => import("@/three/Stage"), { ssr: false });

export default function ServiceStage({ scene, still, name, finishes, path, before, after }: { scene: string; still: string; name: string; finishes: Finish[]; path?: "pool"; before: string; after: string }) {
  const box = useRef<HTMLDivElement>(null), drive = useRef<Drive>({ scene, t: 0.5, sweep: 0, mode: "path", yaw: 0, pitch: 0, pool: path === "pool" });
  const [mode, setMode] = useState<"wait" | "3d" | "2d">("wait"), [ready, setReady] = useState(false), [seen, setSeen] = useState(true), [v, setV] = useState(0), [look, setLook] = useState(false), [fin, setFin] = useState(finishes[0]?.id), [open, setOpen] = useState(false);
  const auto = useRef(true), raf = useRef(0);
  useEffect(() => {
    let live = true;
    const io = new IntersectionObserver(([e]) => {
      setSeen(e.isIntersecting);
      if (e.isIntersecting) void import("@/three/engine").then((m) => live && setMode((x) => (x === "wait" ? (m.canRender3D() ? "3d" : "2d") : x)));
    }, { rootMargin: "120px" });
    io.observe(box.current!);
    return () => { live = false; io.disconnect(); cancelAnimationFrame(raf.current); };
  }, []);
  const onReady = useCallback(() => {
    setReady(true);
    const t0 = performance.now();
    const tick = (now: number) => { // opening move: hold on "before", then wrap the room
      if (!auto.current) return;
      const s = (now - t0) / 1000, k = Math.min(1, Math.max(0, (s - 1.1) / 3.6)), e = k * k * (3 - 2 * k);
      drive.current.sweep = e; drive.current.t = Math.min(0.72, 0.28 + s * 0.075); setV(Math.round(e * 100));
      if (s < 6) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  }, []);
  const sweepTo = (x: number) => { auto.current = false; setV(x); drive.current.sweep = x / 100; };
  const toggleLook = () => { auto.current = false; const n = !look; setLook(n); drive.current.mode = n ? "look" : "path"; if (n) { drive.current.yaw = 0; drive.current.pitch = 0; } };
  const pan = useRef<{ x: number; y: number; id: number } | null>(null);
  const move = (dx: number, dy: number) => { const d = drive.current; if (look) { d.yaw += dx * 0.0042; d.pitch = Math.max(-0.75, Math.min(0.75, d.pitch + dy * 0.0032)); } else { auto.current = false; d.t = Math.max(0, Math.min(1, d.t - dx * 0.0011)); } };
  if (mode === "2d") return <div ref={box}><Compare name={still} label={name} sizes="100vw" eager /></div>;
  return (
    <div ref={box} className="bg-night text-white">
      <div className="relative h-[min(78svh,820px)] min-h-[440px] overflow-hidden" style={{ touchAction: look ? "none" : "pan-y", cursor: ready ? "grab" : undefined }} tabIndex={ready ? 0 : -1} role="group" aria-label={`${name} 3D view. Drag or use arrow keys to move.`}
        onPointerDown={(e) => { if ((e.target as HTMLElement).closest("button,input")) return; pan.current = { x: e.clientX, y: e.clientY, id: e.pointerId }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { const p = pan.current; if (!p || p.id !== e.pointerId) return; move(e.clientX - p.x, e.clientY - p.y); p.x = e.clientX; p.y = e.clientY; }}
        onPointerUp={() => (pan.current = null)} onPointerCancel={() => (pan.current = null)}
        onKeyDown={(e) => { if (e.target !== e.currentTarget) return; const k: Record<string, [number, number]> = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 30], ArrowDown: [0, -30] }; if (k[e.key]) { e.preventDefault(); move(...k[e.key]); } }}>
        <Pic name={`${still}-b`} alt={`${name}: ${before.toLowerCase()}, before`} eager className="absolute inset-0 h-full w-full object-cover" />
        {mode === "3d" && <div className="absolute inset-0 transition-opacity duration-1000" style={{ opacity: ready ? 1 : 0 }}><Stage drive={drive} active={seen} onReady={onReady} label={`Live 3D ${name.toLowerCase()} transformation`} /></div>}
        <span className="demo right-4 top-4">3D demonstration</span>
        {mode === "3d" && !ready && <span className="demo left-4 top-4" role="status">Loading 3D room</span>}
        {ready && <div className="absolute bottom-4 left-4 right-4 flex flex-wrap items-end gap-2 sm:left-auto">
          <button type="button" onClick={toggleLook} aria-pressed={look} className={`min-h-12 px-5 text-[15px] ${look ? "bg-champagne text-ink" : "glass"}`}>{look ? "Back to tour view" : scene === "villa" ? "Look around the garden" : "Look around 360°"}</button>
          {scene === "wardrobe" && <button type="button" aria-pressed={open} onClick={() => { setOpen(!open); drive.current.slide = open ? 0 : 1; }} className="glass min-h-12 px-5 text-[15px]">{open ? "Close sliding door" : "Slide door open"}</button>}
        </div>}
      </div>
      <div className="wrap grid items-center gap-x-14 gap-y-6 py-7 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div><div className="flex justify-between gap-6 text-[15px]"><span className={v < 50 ? "" : "opacity-60"}><b className="block font-medium">Before</b>{before}</span><span className={`text-right ${v >= 50 ? "" : "opacity-60"}`}><b className="block font-medium">After</b>{after}</span></div>
          <input type="range" min={0} max={100} value={v} disabled={!ready} onChange={(e) => sweepTo(+e.target.value)} aria-label={`${name}: move between before and after`} className="track w-full" /></div>
        {finishes.length > 0 && <fieldset disabled={!ready}><legend className="mb-3 text-[15px]">Try a finish: <b className="font-medium text-champagne">{finishes.find((f) => f.id === fin)?.name}</b> <span className="opacity-60">{finishes.find((f) => f.id === fin)?.note.toLowerCase()}</span></legend>
          <div className="flex flex-wrap gap-2.5">{finishes.map((f) => <button key={f.id} type="button" aria-pressed={fin === f.id} aria-label={f.name} title={f.name} onClick={() => { setFin(f.id); drive.current.finish = { t: f.t, c: f.c, s: f.s, r: f.r }; sweepTo(100); }} className={`size-14 border-2 bg-cover transition ${fin === f.id ? "border-champagne outline outline-1 outline-offset-2 outline-champagne" : "border-white/25 hover:border-white"}`} style={{ backgroundColor: `#${f.c}`, backgroundImage: f.t ? `url(/textures/${f.t}.webp)` : undefined }} />)}</div></fieldset>}
      </div>
    </div>
  );
}
