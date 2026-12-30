import "server-only";
import { cache } from "react";
import { publicDb } from "./db";

export type Project = { id: string; title: string; service: string; area: string; description: string; completed_on: string | null; before_url: string | null; after_url: string | null; video_url: string | null };
export type Offer = { id: string; title: string; body: string; cta: string; service: string; promo_text: string | null; promo_approved: boolean; ends_on: string | null };
export type Stat = { id: string; value: string; label: string };

/** Offers shown before the database is connected. No prices or percentages by design. */
const OFFERS: Offer[] = [
  ["Give Your Old Kitchen a Luxury New Look", "Request a free kitchen assessment. We look at your cabinet surfaces and tell you honestly which ones will take a wrap.", "Request a free assessment", "kitchen-wrapping"],
  ["Transform Your Doors with Premium Finishes", "Tell us how many doors you have and what condition they are in, and request a free quotation.", "Request a free quotation", "door-wrapping"],
  ["Upgrade Your Wardrobe Without Complete Replacement", "Explore the finishes available for sliding and hinged wardrobes.", "Explore finishes", "wardrobe-wrapping"],
  ["Give Your Villa a Complete Luxury Makeover", "Book a renovation consultation and walk through your villa with us.", "Book a consultation", "villa-renovation"],
].map(([title, body, cta, service], i) => ({ id: `d${i}`, title, body, cta, service, promo_text: null, promo_approved: false, ends_on: null }));

async function read<T>(table: string, cols: string, order?: string): Promise<T[] | null> {
  const db = publicDb();
  if (!db) return null;
  try {
    const q = db.from(table).select(cols);
    const { data, error } = await (order ? q.order(order) : q).abortSignal(AbortSignal.timeout(6000));
    if (error) throw new Error(error.message);
    return data as T[];
  } catch (e) { console.error(`content: ${table}`, e instanceof Error ? e.message : e); return null; }
}
export const getProjects = cache(async () => (await read<Project>("projects", "id,title,service,area,description,completed_on,before_url,after_url,video_url", "sort")) ?? []);
export const getOffers = cache(async () => (await read<Offer>("offers", "id,title,body,cta,service,promo_text,promo_approved,ends_on", "sort")) ?? OFFERS);
export const getStats = cache(async () => (await read<Stat>("stats", "id,value,label", "sort")) ?? []);
export const getOverrides = cache(async () => Object.fromEntries(((await read<{ slug: string; headline: string | null; description: string | null }>("service_content", "slug,headline,description")) ?? []).map((r) => [r.slug, r])));
export const SETTING_DEFAULTS = {
  hero_headline: "TRANSFORM YOUR SPACE. ELEVATE YOUR LIFESTYLE.",
  hero_sub: "Premium Villa Renovation & Interior Vinyl Wrapping Services in Dubai.",
  about: "WRAP2FLOOR is a Dubai company for interior vinyl wrapping and villa renovation. We work on two kinds of project. Sometimes a kitchen, a door or a wardrobe is sound and only looks tired, and a new finish is all it needs. Sometimes the villa itself needs work, from the pipes and cables to the garden. We do both, and we will tell you which one you need.",
  email: "", address: "Dubai, United Arab Emirates", hours: "", instagram: "", facebook: "", tiktok: "",
};
export const getSettings = cache(async () => ({ ...SETTING_DEFAULTS, ...Object.fromEntries(((await read<{ key: string; value: string }>("settings", "key,value")) ?? []).filter((r) => r.value).map((r) => [r.key, r.value])) }) as typeof SETTING_DEFAULTS);
