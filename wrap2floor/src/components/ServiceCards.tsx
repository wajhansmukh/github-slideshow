"use client";
import Link from "next/link";
import { useRef } from "react";
import { SERVICES, type Service } from "@/content/services";
import { waFor } from "@/content/site";
import { Arrow, Pic, WaIcon } from "./ui";
/** The card tilts toward the pointer and wipes from "before" to "after"; on touch, "after" is shown and the wipe runs on press. */
function Card({ s, big }: { s: Service; big?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <article className="group" style={{ perspective: 1100 }} onPointerMove={(e) => { if (e.pointerType !== "mouse" || matchMedia("(prefers-reduced-motion: reduce)").matches) return; const b = e.currentTarget.getBoundingClientRect(), x = (e.clientX - b.left) / b.width - 0.5, y = (e.clientY - b.top) / b.height - 0.5; ref.current!.style.transform = `rotateY(${x * 7}deg) rotateX(${-y * 7}deg)`; }} onPointerLeave={() => { ref.current!.style.transform = ""; }}>
      <div ref={ref} className="tilt relative bg-ink text-white">
        <Link href={`/${s.slug}`} className="block" aria-label={`${s.nav}: ${s.headline}`}>
          <div className={`relative overflow-hidden ${big ? "aspect-[4/3] lg:aspect-[16/10]" : "aspect-[4/3]"}`}>
            <Pic name={`${s.still}-b`} alt="" sizes="(max-width:700px) 92vw, 45vw" className="absolute inset-0 h-full w-full object-cover" />
            <Pic name={`${s.still}-a`} alt={`${s.nav}: ${s.after.toLowerCase()} (3D demonstration)`} sizes="(max-width:700px) 92vw, 45vw" className="absolute inset-0 h-full w-full object-cover transition-[clip-path] duration-[1100ms] ease-[cubic-bezier(.3,.7,.2,1)] [clip-path:inset(0_0_0_0)] pointer-fine:[clip-path:inset(0_0_0_46%)] pointer-fine:group-hover:[clip-path:inset(0_0_0_0)] group-focus-within:[clip-path:inset(0_0_0_0)]" />
            <div className="absolute inset-0 bg-[linear-gradient(to_top,rgb(12_10_9/.88),transparent_58%)]" />
            <span className="demo left-3 top-3">3D demonstration</span>
            <div className="absolute inset-x-0 bottom-0 p-6 pr-20" style={{ transform: "translateZ(40px)" }}><h3 className={big ? "text-[clamp(1.6rem,2.6vw,2.4rem)]" : "h3"}>{s.nav}</h3><p className="mt-1.5 flex items-center gap-2 text-white/85">{s.cta} <span className="transition-transform group-hover:translate-x-1"><Arrow /></span></p></div>
          </div></Link>
        <a href={waFor(s.waName)} target="_blank" rel="noopener" aria-label={`Ask about ${s.nav.toLowerCase()} on WhatsApp`} className="glass absolute bottom-5 right-5 grid size-12 place-items-center rounded-full hover:bg-[#128c4b]"><WaIcon /></a>
      </div>
    </article>);
}
export default function ServiceCards() {
  const w = SERVICES.filter((s) => s.group === "wrap"), b = SERVICES.filter((s) => s.group === "build");
  return <div className="space-y-5"><div className="grid gap-5 md:grid-cols-2">{w.slice(0, 2).map((s) => <Card key={s.slug} s={s} big />)}</div><div className="grid gap-5 md:grid-cols-3">{w.slice(2).map((s) => <Card key={s.slug} s={s} />)}</div><div className="grid gap-5 md:grid-cols-2">{b.slice(0, 2).map((s) => <Card key={s.slug} s={s} big />)}</div><div className="grid gap-5 md:grid-cols-3">{b.slice(2).map((s) => <Card key={s.slug} s={s} />)}</div></div>;
}
