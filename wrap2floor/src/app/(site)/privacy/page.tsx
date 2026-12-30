import PageHead from "@/components/PageHead";
import { SITE } from "@/content/site";
import { getSettings } from "@/lib/content";
import { meta } from "@/lib/seo";
export const revalidate = 300;
export const metadata = meta("/privacy", "Privacy Notice", "How WRAP2FLOOR handles the details and photos you send through this website, the AI assistant and WhatsApp.");
export default async function Privacy() {
  const s = await getSettings();
  const T: [string, string][] = [
    ["What we collect", "The details you type into the quotation form or tell the AI assistant: your name, phone number, email if you give it, property area, project description, budget, preferred date and photos. We do not ask for identity documents or payment details here."],
    ["Why we use it", "To answer your enquiry, prepare a quotation, arrange a visit and keep a record of what was agreed. We do not sell your details."],
    ["The AI assistant", "Messages you send to the assistant are processed by an AI service provider, Anthropic, to write the reply. Details of a new enquiry are also summarised by AI so our team can answer faster. The name, phone number and photo fields are left out of that summary request. Please do not share sensitive information in the chat."],
    ["Who processes it for us", "Our hosting, database, email and WhatsApp messaging providers store or carry this information on our behalf. Some of them operate outside the UAE."],
    ["Photos", "Your photos are stored privately and seen only by our team. We never publish them as a project without your permission."],
    ["Analytics", "Google Analytics runs only if you accept it. Abuse protection uses a scrambled form of your IP address that is deleted within days."],
    ["How long we keep it", "As long as needed to handle your enquiry and any project that follows, and for as long as the law requires. You can ask us to delete an enquiry at any time."],
    ["Your choices", `You can ask to see, correct or delete your details by contacting us on ${SITE.phoneDisplay}${s.email ? ` or ${s.email}` : ""}. Please include your enquiry reference if you have it.`],
  ];
  return <><PageHead crumb="Privacy" h="Privacy notice" /><section className="sec"><div className="wrap"><dl className="max-w-3xl space-y-9">{T.map(([h, p]) => <div key={h}><dt className="font-display text-2xl">{h}</dt><dd className="mt-2 text-ash">{p}</dd></div>)}</dl></div></section></>;
}
