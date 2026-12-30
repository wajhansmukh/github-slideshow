import PageHead from "@/components/PageHead";
import { QuoteBand } from "@/components/blocks";
import { WaButton } from "@/components/ui";
import { SITE, waLink } from "@/content/site";
import { getSettings } from "@/lib/content";
import { meta } from "@/lib/seo";
export const revalidate = 300;
export const metadata = meta("/contact", "Contact Us in Dubai", `Contact WRAP2FLOOR for vinyl wrapping and villa renovation in Dubai. Call or WhatsApp ${SITE.phoneDisplay}, or send your project details online.`, "doors-hero");
export default async function Contact() {
  const s = await getSettings();
  return <><PageHead crumb="Contact" h="Talk to us"><a href={`tel:${SITE.phone}`} className="font-display text-[clamp(1.9rem,4.6vw,3.6rem)] text-champagne">{SITE.phoneDisplay}</a><div className="mt-6 flex flex-wrap gap-3"><WaButton href={waLink("Hello WRAP2FLOOR, I would like to get a quotation.")} className="btn btn-gold">WhatsApp us now</WaButton><a href={`tel:${SITE.phone}`} className="btn btn-glass">Call</a>{s.email && <a href={`mailto:${s.email}`} className="btn btn-glass">{s.email}</a>}</div><p className="mt-8 text-base">{s.address}{s.hours && <><br />{s.hours}</>}</p></PageHead><QuoteBand title="Or write to us here" /></>;
}
