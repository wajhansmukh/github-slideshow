import { z } from "zod";
import { SERVICE_OPTIONS } from "@/content/services";

/** Accepts 055 397 8628, 971553978628, +971 55 397 8628, 0044..., and returns E.164, or null. */
export function normalizePhone(raw: string) {
  let s = raw.replace(/[^\d+]/g, "");
  if (s.startsWith("00")) s = "+" + s.slice(2);
  if (!s.startsWith("+")) s = s.startsWith("971") ? "+" + s : s.startsWith("0") ? "+971" + s.slice(1) : /^5\d{8}$/.test(s) ? "+971" + s : "+" + s;
  s = s.replace(/^\+9710/, "+971");
  return /^\+[1-9]\d{7,14}$/.test(s) && !(s.startsWith("+971") && !/^\+971\d{8,9}$/.test(s)) ? s : null;
}
const opt = (n: number) => z.string().trim().max(n).optional().transform((v) => v || undefined);
export const dubaiToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(new Date());

export const leadFields = z.object({
  name: z.string().trim().min(2, "Please enter your name").max(100),
  phone: z.string().trim().max(30).transform((v, c) => { const p = normalizePhone(v); if (!p) { c.addIssue({ code: "custom", message: "Please enter a valid mobile or WhatsApp number" }); return z.NEVER; } return p; }),
  email: z.union([z.literal(""), z.email("Please check the email address").max(200)]).optional().transform((v) => v || undefined),
  service: z.enum(SERVICE_OPTIONS.map((s) => s.key) as [string, ...string[]], { error: "Please choose a service" }),
  location: z.string().trim().min(2, "Please tell us the area").max(160),
  property_type: opt(60),
  details: z.string().trim().min(5, "Please describe the project briefly").max(3000),
  budget: opt(80),
  contact_method: z.enum(["whatsapp", "phone", "email"]).default("whatsapp"),
  preferred_date: z.string().optional().transform((v) => v || undefined).refine((v) => !v || (/^\d{4}-\d\d-\d\d$/.test(v) && !isNaN(Date.parse(v)) && v >= dubaiToday()), "Please choose a future date"),
  preferred_slot: z.enum(["morning", "afternoon", "evening"]).optional().or(z.literal("").transform(() => undefined)),
  uploads: z.array(z.string().max(300)).max(6).default([]),
  consent: z.literal(true, { error: "Please accept the privacy notice so we can contact you" }),
}).refine((v) => v.contact_method !== "email" || v.email, { path: ["email"], message: "Please add your email address" });
export type LeadInput = z.output<typeof leadFields>;
