import PageHead from "@/components/PageHead";
import { OfferCard, QuoteBand } from "@/components/blocks";
import { getOffers } from "@/lib/content";
import { meta } from "@/lib/seo";
export const revalidate = 300;
export const metadata = meta("/offers", "Special Offers on Wrapping & Renovation Dubai", "Current WRAP2FLOOR offers in Dubai: kitchen assessments, door quotations, wardrobe finishes and villa renovation consultations.", "wardrobe-hero");
export default async function OffersPage() {
  const o = await getOffers();
  return <><PageHead crumb="Offers" h="A good place to begin">Pick the one closest to your project. Each starts with a conversation.</PageHead><section className="sec bg-stone"><div className="wrap">{o.length ? <><h2 className="h2 mb-10">Current offers</h2><div className="grid gap-5 md:grid-cols-2">{o.map((x) => <OfferCard key={x.id} o={x} />)}</div></> : <p className="text-lg">There are no special offers at the moment. You can still request a quotation below.</p>}</div></section><div className="border-t border-line"><QuoteBand /></div></>;
}
