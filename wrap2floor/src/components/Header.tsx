"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { SERVICES } from "@/content/services";
import { SITE } from "@/content/site";
import { Logo } from "./ui";
const LINKS: [string, string][] = [["/projects", "Projects"], ["/offers", "Offers"], ["/about", "About"], ["/contact", "Contact"]];
export default function Header() {
  const path = usePathname(), [solid, setSolid] = useState(false), [menu, setMenu] = useState(false), [drop, setDrop] = useState(false), box = useRef<HTMLDivElement>(null), dlg = useRef<HTMLDialogElement>(null), [was, setWas] = useState(path);
  if (was !== path) { setWas(path); setMenu(false); setDrop(false); }
  useEffect(() => { const f = () => setSolid(scrollY > (path === "/" ? innerHeight * 12 : 30)); f(); addEventListener("scroll", f, { passive: true }); return () => removeEventListener("scroll", f); }, [path]);
  useEffect(() => { const d = dlg.current; if (menu) d?.showModal(); else d?.close(); }, [menu]);
  useEffect(() => { if (!drop) return; const f = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setDrop(false); }; addEventListener("pointerdown", f); addEventListener("keydown", f); return () => { removeEventListener("pointerdown", f); removeEventListener("keydown", f); }; }, [drop]);
  const col = (g: "wrap" | "build", big?: boolean) => SERVICES.filter((s) => s.group === g).map((s) => <li key={s.slug}><Link href={`/${s.slug}`} aria-current={path === `/${s.slug}` ? "page" : undefined} className={`block py-2 hover:text-champagne aria-[current=page]:text-champagne ${big ? "font-display text-[1.35rem]" : ""}`}>{s.nav}</Link></li>);
  return (
    <header className={`fixed inset-x-0 top-0 z-30 text-white transition-colors duration-500 ${solid || drop ? "bg-night" : "bg-transparent"}`}>
      <div className="wrap flex h-[76px] items-center justify-between gap-6">
        <Link href="/" aria-label="WRAP2FLOOR home"><Logo /></Link>
        <nav aria-label="Main" className="hidden items-center gap-8 text-[16px] lg:flex">
          <div ref={box}><button type="button" aria-expanded={drop} aria-controls="svc" onClick={() => setDrop(!drop)} className="flex min-h-11 items-center gap-2 hover:text-champagne">Services<svg width="10" height="6" viewBox="0 0 10 6" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true" className={`transition ${drop ? "rotate-180" : ""}`}><path d="m1 1 4 4 4-4" /></svg></button>
            <div id="svc" hidden={!drop} className="absolute inset-x-0 top-[76px] border-t border-white/15 bg-night py-9"><div className="wrap grid grid-cols-[1fr_1fr_1fr] gap-10"><div><p className="mb-2 text-champagne">Vinyl wrapping</p><ul>{col("wrap")}</ul></div><div><p className="mb-2 text-champagne">Renovation</p><ul>{col("build")}</ul></div><p className="max-w-[30ch] self-end text-white/80">Not sure whether to wrap or replace? <Link href="/quote" className="link text-white">Send photos</Link> and we will tell you.</p></div></div></div>
          {LINKS.map(([h, n]) => <Link key={h} href={h} aria-current={path === h ? "page" : undefined} className="py-2 hover:text-champagne aria-[current=page]:text-champagne">{n}</Link>)}
          <Link href="/quote" className="btn btn-gold !min-h-11 !px-5">Get a quotation</Link>
        </nav>
        <button type="button" onClick={() => setMenu(true)} aria-label="Open menu" aria-haspopup="dialog" className="-mr-2 grid size-12 place-items-center lg:hidden"><svg width="26" height="14" viewBox="0 0 26 14" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M0 1h26M8 13h18" /></svg></button>
      </div>
      <dialog ref={dlg} onClose={() => setMenu(false)} aria-label="Menu" className="m-0 h-dvh max-h-none w-screen max-w-none bg-night text-white backdrop:bg-night"><div className="wrap flex min-h-full flex-col pb-10">
        <div className="flex h-[76px] items-center justify-between"><Logo /><button type="button" onClick={() => setMenu(false)} aria-label="Close menu" className="-mr-2 grid size-12 place-items-center text-3xl">×</button></div>
        <nav aria-label="Mobile" className="grid gap-7 pt-4"><div><p className="text-champagne">Vinyl wrapping</p><ul>{col("wrap", true)}</ul></div><div><p className="text-champagne">Renovation</p><ul>{col("build", true)}</ul></div><ul className="grid grid-cols-2 border-t border-white/20 pt-5">{LINKS.map(([h, n]) => <li key={h}><Link href={h} className="block py-2.5">{n}</Link></li>)}</ul></nav>
        <Link href="/quote" className="btn btn-gold mt-7">Get a free quotation</Link><a href={`tel:${SITE.phone}`} className="btn btn-glass mt-3">{SITE.phoneDisplay}</a>
      </div></dialog>
    </header>
  );
}
