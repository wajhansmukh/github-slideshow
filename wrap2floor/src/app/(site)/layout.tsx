import Link from "next/link";
import Analytics from "@/components/Analytics";
import Dock from "@/components/Dock";
import Header from "@/components/Header";
import { JsonLd, Logo } from "@/components/ui";
import { SERVICES } from "@/content/services";
import { SITE, waLink } from "@/content/site";
import { getSettings } from "@/lib/content";
import { businessLd } from "@/lib/seo";
export const revalidate = 300;
export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const s = await getSettings(), year = new Date().getFullYear();
  const list = (g: "wrap" | "build") => <ul>{SERVICES.filter((x) => x.group === g).map((x) => <li key={x.slug}><Link href={`/${x.slug}`} className="block py-1.5 text-white/80 hover:text-white">{x.nav}</Link></li>)}</ul>;
  return <>
    <a href="#main" className="fixed left-4 top-0 z-50 -translate-y-full bg-white px-5 py-3 text-ink focus:translate-y-4">Skip to content</a>
    <JsonLd data={businessLd(s)} /><Header />
    <main id="main">{children}</main>
    <footer className="bg-night pb-28 pt-20 text-white lg:pb-14"><div className="wrap">
      <div className="grid gap-12 md:grid-cols-2 lg:grid-cols-[minmax(0,1.6fr)_1fr_1fr_1fr]">
        <div><Logo className="!text-3xl" /><p className="mt-6 max-w-[34ch] text-white/80">Interior vinyl wrapping and villa renovation in Dubai.</p>
          <address className="mt-6 not-italic leading-loose"><a href={`tel:${SITE.phone}`} className="link">{SITE.phoneDisplay}</a><br />{s.email && <><a href={`mailto:${s.email}`} className="link">{s.email}</a><br /></>}<span className="text-white/80">{s.address}</span>{s.hours && <><br /><span className="text-white/80">{s.hours}</span></>}</address>
          <ul className="mt-5 flex gap-5">{([["Instagram", s.instagram], ["Facebook", s.facebook], ["TikTok", s.tiktok]] as const).filter(([, u]) => /^https:\/\//.test(u)).map(([n, u]) => <li key={n}><a href={u} rel="noopener" target="_blank" className="link">{n}</a></li>)}</ul></div>
        <div><h2 className="mb-3 text-xl text-champagne">Vinyl wrapping</h2>{list("wrap")}</div><div><h2 className="mb-3 text-xl text-champagne">Renovation</h2>{list("build")}</div>
        <div><h2 className="mb-3 text-xl text-champagne">Company</h2><ul>{[["/about", "About us"], ["/projects", "Our projects"], ["/offers", "Special offers"], ["/contact", "Contact"], ["/quote", "Free quotation"], ["/privacy", "Privacy notice"]].map(([h, n]) => <li key={h}><Link href={h} className="block py-1.5 text-white/80 hover:text-white">{n}</Link></li>)}<li><a href={waLink("Hello WRAP2FLOOR, I would like to get a quotation.")} target="_blank" rel="noopener" className="block py-1.5 text-white/80 hover:text-white">WhatsApp</a></li></ul></div>
      </div>
      <p className="mt-16 border-t border-white/15 pt-6 text-sm text-white/70 lg:pr-28">© {year} {SITE.name}. Room visuals marked “3D demonstration” are computer-generated examples, not customer projects.</p>
    </div></footer>
    <Dock /><Analytics /></>;
}
