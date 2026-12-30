"use client";
import { useEffect, useRef, useState } from "react";
import { Pic } from "./ui";
const ST = [
  { h: "The old villa", p: "Faded render, dry garden, an empty pool and rooms from another decade.", still: "villa-hero-b", alt: "Old villa with stained walls and an empty pool" },
  { h: "Services first", p: "Rooms are opened up. Cables, pipes and boards are renewed while the walls are still open.", still: "works-hero-b", alt: "Stripped room with exposed pipes and cables" },
  { h: "Surfaces and joinery", p: "Plaster, paint, stone and fitted woodwork. The house starts to look like the drawings.", still: "works-hero-a", alt: "The same room finished with paint, lighting and a new basin" },
  { h: "The finished villa", p: "New facade, planted garden and a lit pool, handed over after a walk-through with you.", still: "villa-hero-a", alt: "Finished villa with warm lighting, pool and garden" },
];
/** Old villa to finished villa: the picture changes as you scroll, and each stage can be chosen directly. */
export default function VillaStages() {
  const box = useRef<HTMLElement>(null), bar = useRef<HTMLDivElement>(null), [on, setOn] = useState(0);
  useEffect(() => {
    let raf = 0;
    const run = () => { raf = 0; const r = box.current!.getBoundingClientRect(), k = Math.min(1, Math.max(0, -r.top / (r.height - innerHeight))); if (bar.current) bar.current.style.transform = `scaleX(${k})`; setOn(Math.min(ST.length - 1, Math.floor(k * ST.length))); };
    const go = () => { if (!raf) raf = requestAnimationFrame(run); };
    run(); addEventListener("scroll", go, { passive: true }); addEventListener("resize", go);
    return () => { removeEventListener("scroll", go); removeEventListener("resize", go); cancelAnimationFrame(raf); };
  }, []);
  const jump = (i: number) => { const b = box.current!; scrollTo({ top: b.getBoundingClientRect().top + scrollY + ((b.offsetHeight - innerHeight) * (i + 0.5)) / ST.length, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); };
  return (
    <section ref={box} aria-label="From old villa to finished villa" className="relative bg-night text-white" style={{ height: `${ST.length * 85}svh` }}>
      <div className="sticky top-0 h-svh min-h-[520px] overflow-hidden">
        {ST.map((s, i) => <Pic key={s.still} name={s.still} alt={`${s.alt} (3D demonstration)`} sizes="100vw" className="absolute inset-0 h-full w-full object-cover transition-[clip-path,scale] duration-[1200ms] ease-[cubic-bezier(.3,.7,.2,1)]" style={{ clipPath: i <= on ? "inset(0 0 0 0)" : "inset(0 0 0 100%)", scale: i === on ? "1" : "1.06" }} />)}
        <div className="absolute inset-0 bg-[linear-gradient(to_top,rgb(12_10_9/.94),rgb(12_10_9/.25)_58%,transparent)]" />
        <span className="demo right-4 top-24">3D demonstration</span>
        <div className="wrap absolute inset-x-0 bottom-24 lg:bottom-12"><div className="grid">{ST.map((s, i) => <div key={s.h} className="chap [grid-area:1/1] self-end pb-8" data-on={i === on} aria-hidden={i !== on}><h2 className="h2">{s.h}</h2><p className="mt-3 max-w-[48ch] text-lg text-white/90">{s.p}</p></div>)}</div>
          <div className="h-0.5 bg-white/25"><div ref={bar} className="h-full origin-left bg-champagne" style={{ transform: "scaleX(0)" }} /></div>
          <ol className="grid grid-cols-4 gap-3 lg:pr-24">{ST.map((s, i) => <li key={s.h}><button type="button" onClick={() => jump(i)} aria-current={i === on ? "step" : undefined} className="min-h-12 w-full pt-2 text-left text-sm leading-snug text-white/70 hover:text-white aria-[current]:text-champagne sm:text-base">{s.h}</button></li>)}</ol></div>
      </div>
    </section>);
}
