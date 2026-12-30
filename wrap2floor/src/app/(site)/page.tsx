import Link from "next/link";
import Compare from "@/components/Compare";
import HomeCinema from "@/components/HomeCinema";
import Reveal from "@/components/Reveal";
import ServiceCards from "@/components/ServiceCards";
import { Offers, ProjectCard, QuoteBand, Stats } from "@/components/blocks";
import { Arrow, Pic } from "@/components/ui";
import { getProjects, getSettings } from "@/lib/content";
import { meta } from "@/lib/seo";
export const revalidate = 300;
export const metadata = { ...meta("/", "Villa Renovation & Vinyl Wrapping Dubai", "Premium villa renovation and interior vinyl wrapping in Dubai. Kitchens, doors, washrooms, wardrobes, furniture, joinery, gardens and pools. Free quotation."), title: { absolute: "Villa Renovation & Vinyl Wrapping Dubai | WRAP2FLOOR" } };
const WHICH = [["Wrap it", "The unit is solid and the layout works. Only the surface is tired.", "Cabinet doors, wardrobes, interior doors, vanities, tables and TV units"], ["Rebuild it", "The board is swollen, the layout wastes space, or you need more storage.", "New joinery, new layouts, built-in lighting"], ["Renovate it", "Pipes, cables, walls or outdoor areas need work too.", "Complete villa renovation, room by room or all at once"]];
export default async function Home() {
  const [s, projects] = await Promise.all([getSettings(), getProjects()]);
  return <>
    <HomeCinema headline={s.hero_headline} sub={s.hero_sub} />
    <Stats />
    <section id="services" className="sec"><div className="wrap"><Reveal className="grid items-end gap-6 lg:grid-cols-2"><h2 className="h2">Ten ways to change a home, from one cupboard door to the whole villa</h2><p className="max-w-[52ch] text-lg text-ash lg:justify-self-end">Every room below was modelled in 3D twice: once worn, once finished. Open a service to walk around inside it and try the finishes yourself.</p></Reveal><div className="mt-14"><ServiceCards /></div></div></section>
    <section className="bg-night text-white"><div className="grid lg:grid-cols-2"><div className="relative min-h-[320px] lg:min-h-[640px]"><Pic name="living-detail-a" alt="Walnut shelving with concealed lighting (3D demonstration)" sizes="(max-width:1024px) 100vw, 50vw" className="absolute inset-0 h-full w-full object-cover" /><span className="demo left-4 top-4">3D demonstration</span></div>
      <div className="px-[max(1.25rem,5vw)] py-20 lg:py-28"><h2 className="h2 max-w-[14ch]">Wrap, rebuild or renovate?</h2><dl className="mt-10 max-w-xl">{WHICH.map(([h, p, x]) => <div key={h} className="border-t border-white/20 py-6"><dt className="font-display text-2xl text-champagne">{h}</dt><dd className="mt-2">{p}</dd><dd className="mt-1 text-white/70">{x}</dd></div>)}</dl><Link href="/quote" className="btn btn-gold mt-4">Send photos, get an answer</Link></div></div></section>
    <section className="sec"><div className="wrap"><Reveal className="flex flex-wrap items-end justify-between gap-6"><h2 className="h2 max-w-[16ch]">{projects.length ? "Recent transformations" : "Drag the line. Same room, new surface."}</h2><Link href="/projects" className="link flex items-center gap-2 text-lg">All transformations <Arrow /></Link></Reveal>
      <div className="mt-12 grid gap-x-6 gap-y-14 lg:grid-cols-2">{projects.length ? projects.slice(0, 4).map((p) => <ProjectCard key={p.id} p={p} />) : <><div className="lg:col-span-2"><Compare name="kitchen-hero" label="Kitchen" sizes="90vw" /></div><Compare name="wardrobe-hero" label="Wardrobe" /><Compare name="villa-pool" label="Villa pool" /></>}</div></div></section>
    <Offers /><QuoteBand />
  </>;
}
