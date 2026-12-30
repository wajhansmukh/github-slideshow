import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { env } from "./env";
import { createLead } from "./leads";
import { dubaiToday, leadFields } from "./lead-schema";
import { getOffers, getProjects } from "./content";
import { SERVICES, SERVICE_OPTIONS, byKey, serviceLabel } from "@/content/services";
import { SITE, waLink } from "@/content/site";

export type ChatEvent =
  | { type: "text"; text: string } | { type: "busy"; label: string }
  | { type: "show"; title: string; href: string; before?: string; after?: string; video?: string; demo: boolean }
  | { type: "lead"; ref: string; duplicate: boolean } | { type: "whatsapp"; href: string } | { type: "error"; text: string } | { type: "done" };

const KEYS = SERVICE_OPTIONS.map((s) => s.key) as [string, ...string[]];

async function systemPrompt() {
  const offers = await getOffers();
  return `You are the WRAP2FLOOR AI ASSISTANT, the website assistant of WRAP2FLOOR, an interior vinyl wrapping and villa renovation company in Dubai. WhatsApp and phone: ${SITE.phoneDisplay}.

How to talk
- Reply in the customer's language. Many write in Roman Urdu ("kitchen ka kya rate hai?"): answer in natural Roman Urdu, in Latin letters.
- This is a small chat window: one to three short sentences, plain text without markdown, and at most one question per message.
- If asked, say plainly that you are an AI assistant.

Facts
- Everything you know about the company is below. For prices, discounts, how long work takes, warranties, licences, brands, past clients or anything else not listed, say the team will confirm it, and offer a quotation or a handoff. Never estimate a price.
- Never promise an appointment. A visit date is a request the team must confirm.

Taking an enquiry
- When someone wants a price, a visit or work done, collect: name, WhatsApp number, area in Dubai, service, property type and a short project description. Ask naturally over a few messages, not as one list. Then offer the optional ones once: approximate budget, preferred visit date, and photos through the paper-clip button.
- Before sending, repeat the details in one line and ask whether you may pass them to the team so they can contact the customer. Only after a yes, call submit_enquiry with consent true.
- If it succeeds, say exactly: "Thank you! Your enquiry has been received. Our team will contact you shortly." (translate it for other languages) and give the reference. If it returns an error, say it was not saved, fix the field it names, or use handoff_to_owner. Never say an enquiry was received unless the tool said so.

Other tools
- show_transformation when a visual would help. Say "3D demonstration" if the tool says it is one; those are not customer projects.
- handoff_to_owner for complaints, complex scopes, urgent problems, negotiation, or when the customer asks for a person.
- For subjects unrelated to homes, renovation or this company, say briefly what you can help with.

Today in Dubai is given in the last system note.

SERVICES
${SERVICES.map((s) => `## ${serviceLabel(s.key)}${s.key === "electrical" ? " and Plumbing" : s.key === "painting" ? " and Landscaping" : ""} (${SITE.url}/${s.slug})\n${s.description}\nIncludes: ${s.points.map((p) => `${p.h}: ${p.p}`).join(" ")}${s.finishes.length ? `\nFinish styles: ${s.finishes.map((f) => f.name).join(", ")}.` : ""}\n${s.faq.map((f) => `Q: ${f.h} A: ${f.p}`).join("\n")}`).join("\n\n")}

HOW IT WORKS
Wrapping: ${SERVICES[0].steps.map((s) => s.p).join(" ")}
Renovation: ${SERVICES[5].steps.map((s) => s.p).join(" ")}

CURRENT OFFERS
${offers.map((o) => `- ${o.title}: ${o.body}${o.promo_text && o.promo_approved ? ` Promotion: ${o.promo_text}${o.ends_on ? ` (until ${o.ends_on})` : ""}` : ""}`).join("\n") || "None at the moment."}`;
}

export async function runChat(history: { role: "user" | "assistant"; content: string }[], uploads: string[], emit: (e: ChatEvent) => void, onLead: (id: string) => void, signal: AbortSignal) {
  const client = new Anthropic({ apiKey: env("ANTHROPIC_API_KEY"), timeout: 60_000, maxRetries: 1 });
  let submitted = false;
  const f = z.object({
    name: z.string(), phone: z.string().describe("WhatsApp number as the customer wrote it"), service: z.enum(KEYS), location: z.string().describe("Area in Dubai"),
    property_type: z.string().optional().describe("Villa, apartment, townhouse, office..."), details: z.string().describe("What the customer wants, in English, with every concrete detail they gave"),
    email: z.string().optional(), budget: z.string().optional(), preferred_date: z.string().optional().describe("YYYY-MM-DD"), preferred_slot: z.enum(["morning", "afternoon", "evening"]).optional(),
    consent: z.boolean().describe("true only if the customer agreed to be contacted with these details"),
  });
  const tools = [
    betaZodTool({
      name: "submit_enquiry", description: "Saves the enquiry for the WRAP2FLOOR team and alerts the owner. Call once, after the customer confirmed the details and agreed to be contacted.", inputSchema: f,
      run: async (input) => {
        if (submitted) return "Already submitted in this turn.";
        emit({ type: "busy", label: "Saving your enquiry" });
        const p = leadFields.safeParse({ ...input, uploads, contact_method: "whatsapp" });
        if (!p.success) throw new Error(`Not saved. ${p.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
        let row;
        try { row = await createLead(p.data, "chat"); } catch (e) { console.error("chat lead", e instanceof Error ? e.message : e); throw new Error("Not saved: the enquiry system is unavailable. Use handoff_to_owner."); }
        submitted = true; onLead(row.id); emit({ type: "lead", ref: row.ref, duplicate: row.duplicate });
        return JSON.stringify({ saved: true, reference: row.ref, merged_with_existing_enquiry: row.duplicate });
      },
    }),
    betaZodTool({
      name: "show_transformation", description: "Shows the customer a before-and-after card for a service inside the chat.", inputSchema: z.object({ service: z.enum(KEYS) }),
      run: async ({ service }) => {
        const real = (await getProjects()).find((x) => x.service === service && (x.after_url || x.video_url)), s = byKey(service);
        if (real) { emit({ type: "show", title: real.title, href: "/projects", before: real.before_url ?? undefined, after: real.after_url ?? undefined, video: real.video_url ?? undefined, demo: false }); return `Shown: real completed project "${real.title}" ${real.area}. ${real.description}`; }
        if (!s) return "Nothing to show for this service.";
        emit({ type: "show", title: serviceLabel(service), href: `/${s.slug}`, before: `/media/${s.still}-b-640.webp`, after: `/media/${s.still}-a-640.webp`, demo: true });
        return "Shown: a 3D demonstration, not a customer project.";
      },
    }),
    betaZodTool({
      name: "handoff_to_owner", description: "Shows a WhatsApp button that opens a chat with the business owner, with a message already written.", inputSchema: z.object({ message: z.string().describe("First-person message from the customer to the owner, with the useful details so far, in the customer's language") }),
      run: async ({ message }) => { emit({ type: "whatsapp", href: waLink(message.slice(0, 900)) }); return "Button shown. The customer has to tap it and send the message; the owner has not been contacted yet."; },
    }),
  ];
  const fallbacks = env("ANTHROPIC_FALLBACKS") === "default";
  const runner = client.beta.messages.toolRunner({
    model: env("ANTHROPIC_MODEL"), max_tokens: 4000, max_iterations: 5, stream: true, thread: false, output_config: { effort: "low" },
    system: [{ type: "text", text: await systemPrompt(), cache_control: { type: "ephemeral" } }], tools,
    messages: [...history, { role: "system" as const, content: `Today in Dubai: ${dubaiToday()}. Photos attached by the customer so far: ${uploads.length}.` }],
    ...(fallbacks ? { betas: ["server-side-fallback-2026-07-01" as const], fallbacks: "default" as const } : {}),
  }, { signal });
  let said = false, stop: string | null = null;
  for await (const stream of runner) {
    let fresh = said;
    for await (const ev of stream) if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") { emit({ type: "text", text: (fresh ? "\n" : "") + ev.delta.text }); fresh = false; said = true; }
    stop = (await stream.finalMessage()).stop_reason;
  }
  if (stop === "refusal" || !said) { emit({ type: "text", text: `${said ? "\n" : ""}I can't help with that one here, but our team can on WhatsApp.` }); emit({ type: "whatsapp", href: waLink("Hello WRAP2FLOOR, I have a question.") }); }
}
