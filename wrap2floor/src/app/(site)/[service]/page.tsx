import Link from "next/link";
import { notFound } from "next/navigation";
import Compare from "@/components/Compare";
import Reel from "@/components/Reel";
import Reveal from "@/components/Reveal";
import ServiceStage from "@/components/ServiceStage";
import VillaStages from "@/components/VillaStages";
import { ProjectCard, QuoteBand, Steps } from "@/components/blocks";
import { Arrow, Crumbs, Faq, JsonLd, Pic, WaButton } from "@/components/ui";
import { SERVICES, VILLA_TRADES, bySlug } from "@/content/services";
import { waFor } from "@/content/site";
import { getOverrides, getProjects } from "@/lib/content";
import { meta, serviceLd } from "@/lib/seo";
export const revalidate = 300;
export const dynamicParams = false;
export const generateStaticParams = () => SERVICES.map((s) => ({ service: s.slug }));
type P = { params: Promise<{ service: string }> };
export async function generateMetadata({ params }: P) { const s = bySlug((await params).service); return s ? meta(`/${s.slug}`, s.title, s.meta, s.still) : {}; }
export default async function Page({ params }: P) {
  const s = bySlug((await params).service);
  if (!s) notFound();
  const [over, all] = await Promise.all([getOverrides(), getProjects()]), headline = over[s.slug]?.headline || s.headline, description = over[s.slug]?.description || s.description, villa = s.slug === "villa-renovation-dubai";
  const keys = s.key === "electrical" ? ["electrical", "plumbing"] : s.key === "painting" ? ["painting", "landscaping"] : [s.key], projects = all.filter((p) => keys.includes(p.service));
  return <>
    <JsonLd data={serviceLd(s, description)} />
    <section id="top" className="text-white" style={{ background: s.tone }}><div className="wrap pb-14 pt-32 lg:pt-40"><Crumbs items={[["Home", "/"], [s.nav]]} />
      <div className="mt-8 grid items-end gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]"><div><h1 className="text-[1.1rem] !font-sans font-medium text-champagne">{s.h1}</h1><p className="h1 mt-4 font-display !leading-[1.05]">{headline}</p></div><div className="flex flex-wrap gap-3 lg:justify-end"><a href="#quote" className="btn btn-gold">{s.cta}</a><WaButton href={waFor(s.waName)}>WhatsApp</WaButton></div></div></div></section>
    <ServiceStage scene={s.scene} still={s.still} name={s.nav} finishes={s.finishes} path={s.path} before={s.before} after={s.after} />
    <section className="sec"><div className="wrap grid gap-x-20 gap-y-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"><p className="text-[clamp(1.2rem,1.8vw,1.5rem)] leading-normal">{description}</p><dl className="grid gap-x-10 gap-y-8 sm:grid-cols-2">{s.points.map((p) => <div key={p.h}><dt className="font-display text-2xl">{p.h}</dt><dd className="mt-2 text-ash">{p.p}</dd></div>)}</dl></div></section>
    {villa && <VillaStages />}
    {villa && <section className="sec bg-stone"><div className="wrap"><h2 className="h2 max-w-[18ch]">Every trade, under one plan</h2><div className="mt-14 space-y-16 lg:space-y-24">{VILLA_TRADES.map((t, i) => <Reveal key={t.h} className={`grid items-center gap-8 lg:grid-cols-12 lg:gap-14`}><div className={`relative lg:col-span-7 ${i % 2 ? "lg:order-2 lg:col-start-6" : ""}`}><Compare name={t.still} label={t.alt} /></div><div className={`lg:col-span-5 ${i % 2 ? "lg:order-1 lg:row-start-1" : ""}`}><h3 className="text-[clamp(1.7rem,2.8vw,2.5rem)]">{t.h}</h3><p className="mt-4 max-w-[46ch] text-lg text-ash">{t.p}</p><p className="mt-6 flex flex-wrap gap-6"><Link href={t.href} className="link flex items-center gap-2 font-medium">{t.key === "villa-renovation" ? "Book a consultation" : "More about this work"} <Arrow /></Link><a href={waFor(t.h)} target="_blank" rel="noopener" className="link font-medium">WhatsApp</a></p></div></Reveal>)}</div></div></section>}
    <section className="sec bg-night text-white"><div className="wrap"><h2 className="h2">How it goes</h2><Steps s={s} /></div></section>
    <section className="sec"><div className="wrap"><div className="flex flex-wrap items-end justify-between gap-5"><h2 className="h2">Before and after</h2>{!projects.length && <p className="max-w-[46ch] text-ash">These are computer-generated demonstrations. Photos of completed customer projects are added here as they are approved for publication.</p>}</div>
      {projects.length > 0 && <div className="mt-12 grid gap-x-6 gap-y-14 lg:grid-cols-2">{projects.map((p) => <ProjectCard key={p.id} p={p} />)}</div>}
      <div className="mt-12 grid gap-5 lg:grid-cols-12"><div className="lg:col-span-8"><Compare name={s.still} label={s.nav} sizes="(max-width:1024px) 92vw, 62vw" /></div><Reel src={`/media/${s.reel}.mp4`} poster={`/media/${s.still}-b-640.webp`} label={`${s.nav} transformation clip`} className="aspect-[4/5] sm:aspect-[8/5] lg:col-span-4 lg:aspect-auto" />
        {s.cams.map((c) => <figure key={c.cam} className={s.cams.length > 1 ? "lg:col-span-6" : "lg:col-span-12"}><div className="relative"><Pic name={`${s.scene}-${c.cam}-a`} alt={`${c.alt} (3D demonstration)`} sizes="(max-width:1024px) 92vw, 46vw" className="w-full" /><span className="demo right-3 top-3">3D demonstration</span></div><figcaption className="mt-2 text-[15px] text-ash">{c.alt}</figcaption></figure>)}</div></div></section>
    <section className="sec border-t border-line"><div className="wrap grid gap-12 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]"><h2 className="h2">Questions people ask</h2><Faq items={s.faq} /></div></section>
    <QuoteBand service={s.key} title={s.cta} />
    <nav aria-label="Related services" className="bg-night text-white"><ul className="wrap grid divide-white/15 max-md:divide-y md:grid-cols-3 md:divide-x">{s.related.map((r) => bySlug(r)!).map((r) => <li key={r.slug}><Link href={`/${r.slug}`} className="group flex h-full items-center justify-between gap-4 py-10 hover:text-champagne md:px-8"><span className="font-display text-2xl">{r.h1}</span><Arrow /></Link></li>)}</ul></nav>
  </>;
}
