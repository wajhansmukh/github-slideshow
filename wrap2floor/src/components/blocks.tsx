import Link from "next/link";
import { byKey, serviceLabel, type Service } from "@/content/services";
import { waFor, waLink } from "@/content/site";
import { getOffers, getStats, type Offer, type Project } from "@/lib/content";
import Compare from "./Compare";
import LeadForm from "./LeadForm";
import Reel from "./Reel";
import { WaButton } from "./ui";

/** Published only when the figures are ticked as confirmed in the dashboard. */
export async function Stats() {
  const s = await getStats();
  if (!s.length) return null;
  return <section aria-label="Experience" className="bg-champagne text-ink"><dl className="wrap grid gap-10 py-16 sm:grid-cols-[repeat(auto-fit,minmax(260px,1fr))]">{s.map((x) => <div key={x.id} className="flex flex-col-reverse"><dt className="mt-2 text-lg">{x.label}</dt><dd className="font-display text-[clamp(3rem,7vw,5.5rem)] leading-none">{x.value}</dd></div>)}</dl></section>;
}
export function OfferCard({ o }: { o: Offer }) {
  const s = byKey(o.service);
  return <article className="flex flex-col bg-white p-8 text-ink sm:p-10"><h3 className="text-[clamp(1.5rem,2.4vw,2.1rem)]">{o.title}</h3><p className="mt-4 text-ash">{o.body}</p>
    {o.promo_text && o.promo_approved && <p className="mt-5 self-start bg-champagne px-4 py-2 font-medium">{o.promo_text}{o.ends_on && <span className="font-normal"> until {new Date(o.ends_on + "T00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</span>}</p>}
    <div className="on-light mt-auto flex flex-wrap items-center gap-x-6 gap-y-3 pt-8"><Link href={/finish/i.test(o.cta) && s ? `/${s.slug}#top` : `/quote?service=${o.service}`} className="btn btn-ink">{o.cta}</Link><a href={waLink(`Hello WRAP2FLOOR, I am interested in your offer: ${o.title}.`)} target="_blank" rel="noopener" className="link font-medium">WhatsApp</a></div></article>;
}
export async function Offers({ title = "Start with something small" }: { title?: string }) {
  const o = await getOffers();
  if (!o.length) return null;
  return <section className="sec bg-stone"><div className="wrap"><h2 className="h2 max-w-[18ch]">{title}</h2><div className="mt-12 grid gap-5 md:grid-cols-2">{o.slice(0, 4).map((x) => <OfferCard key={x.id} o={x} />)}</div></div></section>;
}
export function QuoteBand({ service, title = "Tell us about your space" }: { service?: string; title?: string }) {
  return <section id="quote" className="sec bg-stone"><div className="wrap grid gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-20"><div><h2 className="h2">{title}</h2><p className="mt-5 max-w-[42ch] text-lg text-ash">Send a few details and photos. We reply with questions, honest advice on what is worth doing, and a quotation.</p><p className="mt-8 font-medium">Prefer to talk now?</p><div className="mt-3"><WaButton href={service ? waFor(serviceLabel(service)) : waLink("Hello WRAP2FLOOR, I would like to get a quotation.")} className="btn bg-[#128c4b] text-white">Message us on WhatsApp</WaButton></div></div><div className="relative bg-white p-6 sm:p-10"><LeadForm service={service} /></div></div></section>;
}
export function ProjectCard({ p }: { p: Project }) {
  return <article>{p.before_url && p.after_url ? <Compare before={p.before_url} after={p.after_url} label={p.title} demo={false} /> : p.video_url ? <Reel src={p.video_url} label={p.title} demo={false} /> : p.after_url ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={p.after_url} alt={p.title} loading="lazy" className="aspect-[8/5] w-full object-cover" /> : null}
    {p.before_url && p.after_url && p.video_url && <div className="mt-2"><Reel src={p.video_url} label={`${p.title}, video`} demo={false} /></div>}
    <h3 className="h3 mt-5">{p.title}</h3><p className="mt-1 text-gold">{[serviceLabel(p.service), p.area, p.completed_on && new Date(p.completed_on + "T00:00").toLocaleDateString("en-GB", { month: "long", year: "numeric" })].filter(Boolean).join(", ")}</p><p className="mt-3 max-w-[60ch] whitespace-pre-line text-ash">{p.description}</p>
    <div className="on-light mt-5 flex flex-wrap items-center gap-6"><Link href={`/quote?service=${p.service}`} className="btn btn-ink">Get similar transformation</Link><a href={waLink(`Hello WRAP2FLOOR, I saw your project "${p.title}" and I would like something similar.`)} target="_blank" rel="noopener" className="link font-medium">WhatsApp</a></div></article>;
}
export function Steps({ s }: { s: Service }) {
  return <ol className="mt-12 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">{s.steps.map((x, i) => <li key={x.h} className="border-t border-current/30 pt-5"><span className="font-display text-3xl text-champagne">{i + 1}</span><h3 className="h3 mt-3">{x.h}</h3><p className="mt-2 opacity-85">{x.p}</p></li>)}</ol>;
}
