"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { waLink, waFor } from "@/content/site";
import type { Drive } from "@/three/Stage";
import { Arrow, Pic, WaButton } from "./ui";
const Stage = dynamic(() => import("@/three/Stage"), { ssr: false });

type Chapter = { id: string; scene: string; still: string; range: [number, number]; h: string; p: string; href: string; wa: string; pool?: boolean };
const CH: Chapter[] = [
  { id: "Welcome", scene: "living", still: "living-hero", range: [0, 0.5], h: "", p: "", href: "", wa: "" },
  { id: "Kitchens", scene: "kitchen", still: "kitchen-hero", range: [0, 1], h: "Kitchen vinyl wrapping", p: "Scratched laminate becomes walnut and marble effect. The cabinets never leave the wall.", href: "/kitchen-vinyl-wrapping-dubai", wa: "Kitchen Vinyl Wrapping" },
  { id: "Doors", scene: "doors", still: "doors-hero", range: [0, 1], h: "Door vinyl wrapping", p: "Chipped old varnish gives way to slim, modern doors with new hardware.", href: "/door-vinyl-wrapping-dubai", wa: "Door Vinyl Wrapping" },
  { id: "Washrooms", scene: "washroom", still: "washroom-hero", range: [0, 1], h: "Washroom vinyl wrapping", p: "A faded vanity turns to oak, stone and soft light.", href: "/washroom-vinyl-wrapping-dubai", wa: "Washroom Vinyl Wrapping" },
  { id: "Wardrobes", scene: "wardrobe", still: "wardrobe-hero", range: [0, 1], h: "Wardrobe vinyl wrapping", p: "One wall of worn doors, refinished in walnut and matte sand.", href: "/wardrobe-vinyl-wrapping-dubai", wa: "Wardrobe Vinyl Wrapping" },
  { id: "Furniture", scene: "furniture", still: "furniture-hero", range: [0, 1], h: "Furniture vinyl wrapping", p: "The same table and sideboard, with a surface worth showing.", href: "/furniture-vinyl-wrapping-dubai", wa: "Furniture Vinyl Wrapping" },
  { id: "Villas", scene: "villa", still: "villa-hero", range: [0, 0.62], h: "Complete villa renovation", p: "Facade, terrace, garden and interiors, planned as one project.", href: "/villa-renovation-dubai", wa: "Complete Villa Renovation" },
  { id: "Paint & services", scene: "works", still: "works-hero", range: [0, 1], h: "Painting, electrical and plumbing", p: "Pipes and cables go in first. Then plaster, paint and light.", href: "/electrical-plumbing-dubai", wa: "Painting, Electrical and Plumbing Works" },
  { id: "Garden & pool", scene: "villa", still: "villa-pool", range: [0, 1], pool: true, h: "Landscaping and pool renovation", p: "An empty basin and dry ground, brought back to water and green.", href: "/swimming-pool-renovation-dubai", wa: "Landscaping and Swimming Pool Renovation" },
  { id: "Joinery", scene: "living", still: "living-joinery", range: [0.55, 1], h: "Luxury carpentry and joinery", p: "A bare wall becomes shelving, slatted walnut and a floating media unit.", href: "/carpentry-joinery-dubai", wa: "Carpentry and Joinery" },
];
const N = CH.length, ease = (x: number) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };

export default function HomeCinema({ headline, sub }: { headline: string; sub: string }) {
  const outer = useRef<HTMLElement>(null), veil = useRef<HTMLDivElement>(null), clip = useRef<HTMLDivElement>(null), bar = useRef<HTMLDivElement>(null);
  const drive = useRef<Drive>({ scene: "living", next: "kitchen", t: 0, sweep: 1, mode: "path", yaw: 0, pitch: 0 });
  const [idx, setIdx] = useState(0), [three, setThree] = useState(false), [room, setRoom] = useState(""), [seen, setSeen] = useState(true);
  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    let intro = 0, raf = 0, cur = 0, local = 0, live = true;
    const t0 = performance.now();
    const apply = () => {
      const c = CH[cur], d = drive.current, sweep = cur === 0 ? 1 : ease((local - 0.2) / 0.42), t = cur === 0 ? Math.max(intro, local) : local;
      d.scene = c.scene; d.next = CH[cur + 1]?.scene ?? CH[cur - 1].scene; d.pool = c.pool; d.t = c.range[0] + (c.range[1] - c.range[0]) * t; d.sweep = sweep;
      const edge = Math.min(cur === 0 ? 1 : local / 0.07, cur === N - 1 ? 1 : (1 - local) / 0.07);
      if (veil.current) veil.current.style.opacity = String(1 - Math.min(1, Math.max(0, edge)));
      if (clip.current) clip.current.style.clipPath = `inset(0 0 0 ${sweep * 100}%)`;
    };
    const st = ScrollTrigger.create({ trigger: outer.current, start: "top top", end: "bottom bottom", scrub: true, onUpdate: (s) => {
      const x = Math.min(N - 1e-4, s.progress * N), i = Math.floor(x); local = x - i;
      if (i !== cur) { cur = i; setIdx(i); }
      if (bar.current) bar.current.style.transform = `scaleY(${s.progress})`;
      apply();
    }, onToggle: (s) => setSeen(s.isActive || scrollY < 10) });
    // opening camera move runs on its own for the first seconds
    const tick = (now: number) => { intro = ease((now - t0 - 600) / 11000) * 0.92; if (cur === 0) apply(); if (intro < 0.919 && live) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick); apply();
    const start = () => void import("@/three/engine").then((m) => live && m.canRender3D() && setThree(true));
    const ric = "requestIdleCallback" in window, idle = ric ? requestIdleCallback(start, { timeout: 1200 }) : setTimeout(start, 400);
    return () => { live = false; cancelAnimationFrame(raf); st.kill(); if (ric) cancelIdleCallback(idle as number); else clearTimeout(idle); };
  }, []);
  const onReady = useCallback((id: string) => setRoom(id), []);
  const go = (i: number) => { const o = outer.current!, span = o.offsetHeight - innerHeight; scrollTo({ top: o.offsetTop + (span * (i + (i ? 0.72 : 0))) / N, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); };
  const c = CH[idx], live3d = three && room === c.scene;
  return (
    <section ref={outer} aria-label="Transformations" className="relative bg-night text-white" style={{ height: `${N * 125}svh` }}>
      <div className="sticky top-0 h-svh min-h-[540px] overflow-hidden">
        {three && <div className="absolute inset-0"><Stage drive={drive} active={seen} onReady={onReady} label="Live 3D walk through renovated rooms" /></div>}
        <div className="absolute inset-0 transition-opacity duration-700" style={{ opacity: live3d ? 0 : 1 }}>
          <Pic key={`${c.still}a`} name={`${c.still}-a`} alt={idx ? `${c.h}: demonstration of the finished result` : "Luxury villa living room at sunset with marble media wall and ring lights"} eager className="absolute inset-0 h-full w-full object-cover" />
          {idx > 0 && <div ref={clip} className="absolute inset-0"><Pic key={`${c.still}b`} name={`${c.still}-b`} alt={`${c.h}: demonstration of the starting condition`} eager className="absolute inset-0 h-full w-full object-cover" /></div>}
        </div>
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,rgb(12_10_9/.86),rgb(12_10_9/.35)_38%,transparent_62%),linear-gradient(to_bottom,rgb(12_10_9/.6),transparent_22%)]" />
        <div ref={veil} className="pointer-events-none absolute inset-0 bg-night opacity-0" />
        <span className="demo right-4 top-24 lg:right-24">3D demonstration</span>
        <div className="wrap relative h-full">
          <div className="chap absolute inset-x-0 bottom-[max(6.5rem,12svh)] lg:bottom-[11svh]" data-on={idx === 0}>
            <h1 className="max-w-[15ch] text-[clamp(2.3rem,6.3vw,5.6rem)] leading-[1.02]">{headline}</h1>
            <p className="mt-5 max-w-[46ch] text-[clamp(1.05rem,1.5vw,1.3rem)] text-white/90">{sub}</p>
            <div className="mt-8 flex flex-wrap gap-3"><Link href="/quote" className="btn btn-gold">Get free quotation</Link><a href="#services" className="btn btn-glass">Explore our services</a><WaButton href={waLink("Hello WRAP2FLOOR, I would like to get a quotation.")}>WhatsApp us now</WaButton></div>
          </div>
          {CH.map((x, i) => i > 0 && (
            <div key={x.id} className="chap absolute inset-x-0 bottom-[max(6.5rem,12svh)] lg:bottom-[11svh]" data-on={idx === i} aria-hidden={idx !== i}>
              <h2 className="max-w-[16ch] text-[clamp(2.1rem,5vw,4.4rem)]">{x.h}</h2><p className="mt-4 max-w-[44ch] text-[clamp(1.05rem,1.4vw,1.25rem)] text-white/90">{x.p}</p>
              <div className="mt-7 flex flex-wrap gap-3"><Link href={x.href} className="btn btn-gold">See this service <Arrow /></Link><WaButton href={waFor(x.wa)}>Ask on WhatsApp</WaButton></div>
            </div>))}
          <nav aria-label="Jump to a room" className="absolute right-[-1rem] top-1/2 hidden -translate-y-1/2 lg:block">
            <div className="absolute bottom-3 right-[5px] top-3 w-px bg-white/25"><div ref={bar} className="h-full w-full origin-top bg-champagne" style={{ transform: "scaleY(0)" }} /></div>
            <ol>{CH.map((x, i) => <li key={x.id}><button type="button" onClick={() => go(i)} aria-current={idx === i} className="group flex h-9 w-full items-center justify-end gap-3 text-sm"><span className={`transition-opacity ${idx === i ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"}`}>{x.id}</span><i className={`size-[11px] rounded-full border border-champagne transition ${idx === i ? "bg-champagne" : "bg-night"}`} /></button></li>)}</ol>
          </nav>
          <a href="#services" className="absolute bottom-6 right-24 hidden text-sm text-white/85 lg:block"><span className="link">Skip to all services</span></a>
        </div>
      </div>
    </section>
  );
}
