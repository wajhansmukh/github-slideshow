import LeadForm from "@/components/LeadForm";
import PageHead from "@/components/PageHead";
import { Pic, WaButton } from "@/components/ui";
import { waLink } from "@/content/site";
import { meta } from "@/lib/seo";
export const metadata = meta("/quote", "Request a Free Quotation in Dubai", "Request a free quotation for kitchen, door, washroom, wardrobe or furniture wrapping, or a complete villa renovation in Dubai. Upload photos and we will reply.", "kitchen-hero");
export default function Quote() {
  return <><PageHead crumb="Quotation" h="Request a free quotation">It takes about two minutes. Photos help more than long descriptions.</PageHead>
    <section className="sec bg-stone"><div className="wrap grid gap-10 lg:grid-cols-[minmax(0,8fr)_minmax(0,4fr)]"><div className="relative bg-white p-6 sm:p-10"><LeadForm /></div><aside><div className="relative"><Pic name="kitchen-detail-a" alt="Wrapped kitchen cabinets, close view (3D demonstration)" sizes="(max-width:1024px) 92vw, 30vw" className="w-full" /><span className="demo right-3 top-3">3D demonstration</span></div><h2 className="h3 mt-7">Photos we find useful</h2><ul className="mt-3 list-disc space-y-1.5 pl-5 text-ash"><li>The whole wall or room from the doorway</li><li>One door or panel, straight on</li><li>Any damage, swelling or peeling, close up</li><li>Something for scale, such as a tape measure</li></ul><div className="mt-7"><WaButton href={waLink("Hello WRAP2FLOOR, I would like to send photos for a quotation.")} className="btn w-full bg-[#128c4b] text-white">Send photos on WhatsApp</WaButton></div></aside></div></section></>;
}
