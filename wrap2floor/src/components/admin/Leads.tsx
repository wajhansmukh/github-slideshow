"use client";
import { useCallback, useEffect, useState } from "react";
import { serviceLabel } from "@/content/services";
import { F, useAdmin, when } from "./shared";
type Lead = Record<"id" | "ref" | "created_at" | "source" | "name" | "phone" | "service" | "location" | "details" | "contact_method" | "appointment_status" | "status" | "admin_notes", string> & { email: string | null; property_type: string | null; budget: string | null; preferred_date: string | null; preferred_slot: string | null; photos: string[]; ai_category: string | null; ai_summary: string | null; ai_intent: "high" | "medium" | "low" | null; ai_reason: string | null; ai_next_step: string | null; analysis_source: string | null; notifications?: { channel: string; status: string; error: string | null; updated_at: string }[] };
const STATUS = ["new", "contacted", "quoted", "booked", "won", "lost"], APPT = ["none", "requested", "confirmed", "declined"], PAGE = 30;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " ");
const NOTE: Record<string, string> = { accepted: "Accepted by provider, delivery not confirmed", delivered: "Delivered", failed: "Failed", not_configured: "Not set up" };

function Detail({ lead, onChange, onGone }: { lead: Lead; onChange: () => void; onGone: () => void }) {
  const { db, role, api, say } = useAdmin(), [pics, setPics] = useState<string[]>([]), [events, setEvents] = useState<{ id: number; at: string; actor: string; detail: string }[]>([]), [notes, setNotes] = useState(lead.admin_notes), [busy, setBusy] = useState(false);
  useEffect(() => {
    let on = true;
    if (lead.photos.length) db.storage.from("lead-photos").createSignedUrls(lead.photos, 3600).then(({ data }) => on && setPics((data ?? []).flatMap((d) => d.signedUrl ? [d.signedUrl] : [])));
    db.from("lead_events").select("id,at,actor,detail").eq("lead_id", lead.id).order("at", { ascending: false }).then(({ data }) => on && setEvents(data ?? []));
    return () => { on = false; };
  }, [db, lead]);
  const save = async (v: Partial<Lead>) => { const { error } = await db.from("leads").update(v).eq("id", lead.id); say(error ? `Not saved: ${error.message}` : "Saved", !!error); if (!error) onChange(); };
  const run = async (path: string) => { setBusy(true); try { await api(path, { id: lead.id }); return true; } catch (e) { say((e as Error).message, true); return false; } finally { setBusy(false); } };
  const digits = lead.phone.slice(1), row = (k: string, v?: string | null) => v ? <div><dt className="text-sm text-ash">{k}</dt><dd className="break-words">{v}</dd></div> : null;
  return <div className="space-y-7">
    <div><p className="text-ash">{lead.ref}, {when(lead.created_at)}, from the {lead.source === "chat" ? "AI assistant" : "website form"}</p><h2 className="h2 mt-1">{lead.name}</h2>
      <div className="mt-4 flex flex-wrap gap-2"><a className="btn bg-[#128c4b] text-white" target="_blank" rel="noopener" href={`https://wa.me/${digits}?text=${encodeURIComponent(`Hello ${lead.name}, this is WRAP2FLOOR about your enquiry ${lead.ref} (${serviceLabel(lead.service)}).`)}`}>WhatsApp</a><a className="btn btn-line" href={`tel:${lead.phone}`}>{lead.phone}</a>{lead.email && <a className="btn btn-line" href={`mailto:${lead.email}`}>Email</a>}</div></div>
    {lead.ai_summary && <section className={`p-5 ${lead.ai_intent === "high" ? "bg-champagne" : "bg-stone"}`}><h3 className="h3">{cap(lead.ai_intent ?? "unknown")} intent</h3><p className="mt-2">{lead.ai_summary}</p>{lead.ai_reason && <p className="mt-2 text-[15px]">{lead.ai_reason}</p>}{lead.ai_next_step && <p className="mt-2 font-medium">Next: {lead.ai_next_step}</p>}<p className="mt-3 text-sm">{lead.analysis_source === "ai" ? "Written by AI. Check it against the enquiry below." : "Sorted by simple rules, because the AI was not available."}</p></section>}
    <dl className="grid gap-4 sm:grid-cols-2">{row("Service", serviceLabel(lead.service))}{row("Location", lead.location)}{row("Property", lead.property_type)}{row("Budget", lead.budget)}{row("Prefers", cap(lead.contact_method))}{row("Preferred visit", [lead.preferred_date, lead.preferred_slot].filter(Boolean).join(", "))}{row("Email", lead.email)}</dl>
    <div><h3 className="h3">Project details</h3><p className="mt-2 whitespace-pre-line break-words">{lead.details || "None given."}</p></div>
    {lead.photos.length > 0 && <div><h3 className="h3">Photos</h3><div className="mt-3 grid grid-cols-3 gap-2">{pics.map((u, i) => <a key={u} href={u} target="_blank" rel="noopener">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={u} alt={`Customer photo ${i + 1}`} className="aspect-square w-full object-cover" /></a>)}</div></div>}
    <div className="grid gap-4 sm:grid-cols-2"><F label="Status"><select className="field" value={lead.status} onChange={(e) => save({ status: e.target.value })}>{STATUS.map((s) => <option key={s} value={s}>{cap(s)}</option>)}</select></F><F label="Appointment"><select className="field" value={lead.appointment_status} onChange={(e) => save({ appointment_status: e.target.value })}>{APPT.map((s) => <option key={s} value={s}>{cap(s)}</option>)}</select></F>
      <F label="Visit date"><input key={lead.id} type="date" className="field" defaultValue={lead.preferred_date ?? ""} onBlur={(e) => (e.target.value || null) !== lead.preferred_date && save({ preferred_date: e.target.value || null })} /></F><F label="Visit time"><select className="field" value={lead.preferred_slot ?? ""} onChange={(e) => save({ preferred_slot: e.target.value || null })}><option value="">Not set</option>{["morning", "afternoon", "evening"].map((s) => <option key={s} value={s}>{cap(s)}</option>)}</select></F></div>
    <div><F label="Team notes"><textarea className="field" rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} /></F><button className="btn btn-ink mt-3" disabled={notes === lead.admin_notes} onClick={() => save({ admin_notes: notes })}>Save notes</button></div>
    <div><h3 className="h3">Owner notifications</h3><ul className="mt-2 space-y-1">{(lead.notifications ?? []).map((n) => <li key={n.channel}><span className="font-medium">{n.channel === "whatsapp" ? "WhatsApp" : cap(n.channel)}:</span> {NOTE[n.status]}{n.status === "failed" && n.error ? ` (${n.error})` : ""}</li>)}{!lead.notifications?.length && <li>Nothing sent yet.</li>}</ul><button disabled={busy} className="btn btn-line mt-3" onClick={async () => { if (await run("retry")) { say("Checked again"); onChange(); } }}>{busy ? "Working…" : "Send again if it failed"}</button></div>
    <div><h3 className="h3">History</h3><ul className="mt-2 space-y-1 text-[15px]">{events.map((e) => <li key={e.id}><span className="text-ash">{when(e.at)}, {e.actor}:</span> {e.detail}</li>)}</ul></div>
    {role === "admin" && <button disabled={busy} className="min-h-11 text-[#a4262c] underline" onClick={async () => { if (confirm(`Delete the enquiry from ${lead.name} and all of its photos? This cannot be undone.`) && await run("delete-lead")) { say("Enquiry deleted"); onGone(); } }}>Delete this enquiry</button>}
  </div>;
}
export default function Leads() {
  const { db, say } = useAdmin(), [rows, setRows] = useState<Lead[] | null>(null), [total, setTotal] = useState(0), [page, setPage] = useState(0), [status, setStatus] = useState(""), [intent, setIntent] = useState(""), [q, setQ] = useState(""), [open, setOpen] = useState<string>();
  const load = useCallback(async () => {
    let r = db.from("leads").select("*,notifications(channel,status,error,updated_at)", { count: "exact" }).order("created_at", { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1);
    if (status) r = r.eq("status", status);
    if (intent) r = r.eq("ai_intent", intent);
    const t = q.replace(/[^\p{L}\p{N}@.+ -]/gu, "").trim();
    if (t) r = r.or(["name", "phone", "ref", "location", "email"].map((c) => `${c}.ilike."%${t}%"`).join(","));
    const { data, count, error } = await r;
    if (error) { say(`Enquiries could not be loaded: ${error.message}`, true); setRows([]); } else { setRows(data as Lead[]); setTotal(count ?? 0); }
  }, [db, page, status, intent, q, say]);
  useEffect(() => { const t = setTimeout(load, q ? 300 : 0), i = setInterval(() => document.visibilityState === "visible" && load(), 60000); return () => { clearTimeout(t); clearInterval(i); }; }, [load, q]);
  const csv = async () => {
    const { data, error } = await db.from("leads").select("ref,created_at,name,phone,email,service,location,property_type,budget,preferred_date,status,ai_intent,source,details").order("created_at", { ascending: false }).limit(1000);
    if (error || !data.length) return say(error ? error.message : "There is nothing to export yet.", !!error);
    // a leading = + - @ would run as a formula in Excel
    const cell = (v: unknown) => { const s = String(v ?? ""); return `"${(/^[=+\-@\t\r]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`; }, k = Object.keys(data[0]) as (keyof (typeof data)[0])[];
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + [k.join(","), ...data.map((d) => k.map((x) => cell(d[x])).join(","))].join("\r\n")], { type: "text/csv" })); a.download = "wrap2floor-enquiries.csv"; a.click(); URL.revokeObjectURL(a.href);
  };
  const lead = rows?.find((r) => r.id === open);
  return <div className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]"><div className={lead ? "max-lg:hidden" : ""}>
    <div className="flex items-end justify-between gap-4"><h1 className="h2">Enquiries</h1><button className="link" onClick={csv}>Export CSV</button></div>
    <div className="mt-6 grid gap-3 sm:grid-cols-3"><input aria-label="Search enquiries" placeholder="Name, phone, reference" className="field" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} /><select aria-label="Status" className="field" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }}><option value="">Every status</option>{STATUS.map((s) => <option key={s} value={s}>{cap(s)}</option>)}</select><select aria-label="Intent" className="field" value={intent} onChange={(e) => { setIntent(e.target.value); setPage(0); }}><option value="">Any intent</option>{["high", "medium", "low"].map((s) => <option key={s} value={s}>{cap(s)}</option>)}</select></div>
    <ul className="mt-5 divide-y divide-line border-y border-line">{rows?.map((r) => <li key={r.id}><button onClick={() => { setOpen(r.id); scrollTo(0, 0); }} className={`w-full px-3 py-4 text-left hover:bg-stone ${open === r.id ? "bg-stone" : ""}`}><span className="flex justify-between gap-3"><span className={r.status === "new" ? "font-semibold" : ""}>{r.name}</span><span className="shrink-0 text-sm text-ash">{when(r.created_at)}</span></span><span className="mt-1 block text-[15px] text-ash">{serviceLabel(r.service)}, {r.location}</span><span className="mt-2 flex flex-wrap gap-2 text-sm"><span className="border border-ink px-2">{cap(r.status)}</span>{r.ai_intent === "high" && <span className="bg-champagne px-2">High intent</span>}{r.appointment_status === "requested" && <span className="bg-ink px-2 text-white">Visit requested</span>}{r.notifications?.some((n) => n.status === "failed") && <span className="bg-[#a4262c] px-2 text-white">Notification failed</span>}</span></button></li>)}</ul>
    {rows === null ? <p className="py-8">Loading…</p> : !rows.length && <p className="py-8">{q || status || intent ? "Nothing matches these filters." : "No enquiries yet. New ones appear here as soon as they are sent."}</p>}
    {total > PAGE && <div className="mt-5 flex items-center justify-between"><button className="btn btn-line" disabled={!page} onClick={() => setPage(page - 1)}>Newer</button><span>{page * PAGE + 1} to {Math.min(total, (page + 1) * PAGE)} of {total}</span><button className="btn btn-line" disabled={(page + 1) * PAGE >= total} onClick={() => setPage(page + 1)}>Older</button></div>}
  </div><div>{lead ? <div className="lg:border-l lg:border-line lg:pl-8"><button className="mb-6 min-h-11 underline lg:hidden" onClick={() => setOpen(undefined)}>Back to the list</button><Detail key={lead.id} lead={lead} onChange={load} onGone={() => { setOpen(undefined); load(); }} /></div> : <p className="hidden pt-24 text-ash lg:block">Choose an enquiry to see the details.</p>}</div></div>;
}
