"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { SERVICE_OPTIONS } from "@/content/services";
import { SITE, waLink } from "@/content/site";
import { getConfig, track } from "@/lib/client";
import { Thumbs, usePhotos } from "./PhotoPicker";
import { WaButton } from "./ui";

type TS = { render: (el: HTMLElement, o: object) => string; reset: (id: string) => void };
const Err = ({ id, text }: { id: string; text?: string }) => (text ? <p id={id} className="mt-1.5 text-sm text-[#a4262c]">{text}</p> : null);
export default function LeadForm({ service }: { service?: string }) {
  const [errs, setErrs] = useState<Record<string, string>>({}), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false), [done, setDone] = useState<{ ref: string; duplicate: boolean; whatsapp: string } | null>(null), [picked, setPicked] = useState(service ?? "");
  const ph = usePhotos(), t0 = useRef(0), form = useRef<HTMLFormElement>(null), ts = useRef<HTMLDivElement>(null), token = useRef(""), wid = useRef(""), ok = useRef<HTMLDivElement>(null);
  useEffect(() => {
    t0.current = Date.now();
    const q = new URLSearchParams(location.search).get("service");
    if (!service && q && SERVICE_OPTIONS.some((s) => s.key === q)) queueMicrotask(() => setPicked(q));
    void getConfig().then((c) => {
      if (!c.turnstile || !ts.current) return;
      const draw = () => { const t = (window as unknown as { turnstile?: TS }).turnstile; if (t && ts.current && !wid.current) wid.current = t.render(ts.current, { sitekey: c.turnstile, callback: (x: string) => (token.current = x), "expired-callback": () => (token.current = "") }); };
      let s = document.querySelector<HTMLScriptElement>("#cf-ts");
      if (!s) { s = document.createElement("script"); s.id = "cf-ts"; s.async = true; s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"; document.head.append(s); }
      s.addEventListener("load", draw); draw();
    });
  }, [service]);
  useEffect(() => { if (!done) return; const r = requestAnimationFrame(() => { ok.current?.focus({ preventScroll: true }); ok.current?.scrollIntoView({ block: "center", behavior: "instant" }); }); return () => cancelAnimationFrame(r); }, [done]);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (ph.busy) { setMsg("Your photos are still uploading. One moment, please."); return; }
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true); setMsg(""); setErrs({});
    try {
      const r = await fetch("/api/leads", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...f, consent: f.consent === "on", uploads: ph.tokens, elapsed: Date.now() - t0.current, turnstile: token.current }) });
      const j = await r.json();
      if (j.ok) { setDone(j); track("generate_lead", { service: f.service }); return; }
      setMsg(j.error || "Something went wrong. Please try again."); setErrs(j.fields ?? {});
      const first = Object.keys(j.fields ?? {})[0];
      if (first) form.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
    } catch { setMsg("We could not reach the server. Check your connection, or send your enquiry on WhatsApp."); }
    finally { setBusy(false); if (wid.current) { token.current = ""; (window as unknown as { turnstile?: TS }).turnstile?.reset(wid.current); } }
  }
  if (done) return (
    <div ref={ok} tabIndex={-1} role="status" className="bg-ink p-8 text-white sm:p-12"><h3 className="h2">Thank you!</h3><p className="mt-4 text-lg">{done.duplicate ? "We already had your enquiry for this service, so we added the new details to it." : "Your enquiry has been received."} Our team will contact you shortly.</p><p className="mt-3 text-white/80">Your reference is <b className="font-medium text-champagne">{done.ref}</b>.</p><div className="mt-8"><WaButton href={done.whatsapp} className="btn btn-gold">Follow up on WhatsApp</WaButton></div></div>);
  const a = (n: string) => ({ name: n, id: `f-${n}`, "aria-invalid": !!errs[n], "aria-describedby": errs[n] ? `e-${n}` : undefined, className: "field" });
  const L = ({ n, children, opt }: { n: string; children: React.ReactNode; opt?: boolean }) => <label htmlFor={`f-${n}`} className="mb-1.5 block text-[15px] font-medium">{children}{opt && <span className="font-normal text-ash"> (optional)</span>}</label>;
  return (
    <form ref={form} onSubmit={submit} noValidate className="on-light grid gap-x-5 gap-y-5 sm:grid-cols-2">
      <div>{L({ n: "name", children: "Full name" })}<input {...a("name")} autoComplete="name" required maxLength={100} /><Err id="e-name" text={errs.name} /></div>
      <div>{L({ n: "phone", children: "Mobile / WhatsApp number" })}<input {...a("phone")} type="tel" inputMode="tel" autoComplete="tel" placeholder="05X XXX XXXX" required /><Err id="e-phone" text={errs.phone} /></div>
      <div>{L({ n: "service", children: "Service required" })}<select {...a("service")} value={picked} onChange={(e) => setPicked(e.target.value)} required><option value="" disabled>Choose a service</option>{SERVICE_OPTIONS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select><Err id="e-service" text={errs.service} /></div>
      <div>{L({ n: "location", children: "Property location" })}<input {...a("location")} placeholder="Area or community in Dubai" required maxLength={160} /><Err id="e-location" text={errs.location} /></div>
      <div className="sm:col-span-2">{L({ n: "details", children: "Project details" })}<textarea {...a("details")} rows={4} required maxLength={3000} placeholder="What would you like to change? Sizes and quantities help, for example: 14 cabinet doors and an island." /><Err id="e-details" text={errs.details} /></div>
      <div>{L({ n: "email", children: "Email address", opt: true })}<input {...a("email")} type="email" autoComplete="email" /><Err id="e-email" text={errs.email} /></div>
      <div>{L({ n: "contact_method", children: "Preferred contact method" })}<select {...a("contact_method")} defaultValue="whatsapp"><option value="whatsapp">WhatsApp</option><option value="phone">Phone call</option><option value="email">Email</option></select></div>
      <details className="sm:col-span-2"><summary className="link inline-block text-[15px] font-medium">Add property type, budget or a preferred visit date</summary>
        <div className="grid gap-5 pt-5 sm:grid-cols-2">
          <div>{L({ n: "property_type", children: "Property type", opt: true })}<select {...a("property_type")} defaultValue=""><option value="">Not specified</option>{["Villa", "Townhouse", "Apartment", "Office", "Shop or restaurant", "Other"].map((x) => <option key={x}>{x}</option>)}</select></div>
          <div>{L({ n: "budget", children: "Approximate budget", opt: true })}<input {...a("budget")} placeholder="AED" maxLength={80} /></div>
          <div>{L({ n: "preferred_date", children: "Preferred visit date", opt: true })}<input {...a("preferred_date")} type="date" /><Err id="e-preferred_date" text={errs.preferred_date} /></div>
          <div>{L({ n: "preferred_slot", children: "Time of day", opt: true })}<select {...a("preferred_slot")} defaultValue=""><option value="">Any time</option><option value="morning">Morning</option><option value="afternoon">Afternoon</option><option value="evening">Evening</option></select></div>
          <p className="text-sm text-ash sm:col-span-2">A visit date is a request. We confirm the time with you first.</p>
        </div></details>
      <div className="sm:col-span-2"><label htmlFor="f-photos" className="flex min-h-20 cursor-pointer items-center justify-between gap-4 border border-dashed border-[#b9b0a3] px-5 py-4 hover:border-ink has-[:focus-visible]:outline-2"><span><b className="block font-medium">Upload photos</b><span className="text-sm text-ash">Up to 6. Straight-on photos in daylight work best.</span></span><span aria-hidden="true" className="link font-medium">Choose</span><input id="f-photos" type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { ph.add(e.target.files); e.target.value = ""; }} /></label><Thumbs photos={ph.photos} remove={ph.remove} /></div>
      <div aria-hidden="true" className="absolute -left-[9999px]"><label>Company website<input name="company_website" tabIndex={-1} autoComplete="off" /></label></div>
      <div className="sm:col-span-2"><label className="flex items-start gap-3 text-[15px]"><input type="checkbox" name="consent" className="mt-1 size-5 shrink-0 accent-gold" aria-invalid={!!errs.consent} aria-describedby={errs.consent ? "e-consent" : undefined} /><span>I agree that WRAP2FLOOR may store these details and contact me about this enquiry. See the <Link href="/privacy" className="link">privacy notice</Link>.</span></label><Err id="e-consent" text={errs.consent} /></div>
      <div ref={ts} className="sm:col-span-2 empty:hidden" />
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 sm:col-span-2"><button className="btn btn-ink min-w-52" disabled={busy}>{busy ? "Sending" : "Send my enquiry"}</button><p role="alert" className="flex-1 basis-60 text-[15px] text-[#a4262c]">{msg && <>{msg} {/WhatsApp/.test(msg) && <a className="link font-medium text-ink" href={waLink("Hello WRAP2FLOOR, I would like to get a quotation.")} target="_blank" rel="noopener">{SITE.phoneDisplay}</a>}</>}</p></div>
    </form>
  );
}
