// Run against a server started with the test backend. See README, "Tests".
import { createHmac } from "node:crypto";
const B = process.env.BASE || "http://localhost:3200", BE = "http://localhost:54321"; let ok = 0, bad = 0, ip = 1;
const t = (n, c, x) => { c ? ok++ : (bad++, console.log("FAIL", n, x === undefined ? "" : JSON.stringify(x).slice(0, 400))); };
// WORKERS=1: the Cloudflare runtime cannot load providers.cjs, so WhatsApp and email stay unconfigured there
const W = !!process.env.WORKERS, live = (a) => { const x = a.filter((n) => n.status !== "not_configured"); return x.length === (W ? 1 : 3) ? x : []; }, all = (a, f) => live(a).length > 0 && live(a).every(f);
const post = (p, b, h = {}) => fetch(B + p, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": h.ip || `10.0.0.${ip}`, "x-real-ip": h.ip || `10.0.0.${ip++}`, ...h }, body: typeof b === "string" ? b : JSON.stringify(b) });
const sleep = (n) => new Promise((r) => setTimeout(r, n)), log = async () => (await fetch(BE + "/_log")).json();
const token = async (e) => (await (await fetch(BE + "/auth/v1/token", { method: "POST", body: JSON.stringify({ email: e + "@test.dev", password: "pw" }) })).json()).access_token;
const rest = async (tok, p, o = {}) => { const r = await fetch(`${BE}/rest/v1/${p}`, { ...o, headers: { authorization: `Bearer ${tok}`, "content-type": "application/json", prefer: "return=representation", ...o.headers } }); return { s: r.status, j: await r.json().catch(() => null) }; };
const lead = { name: "Sara Khan", phone: "055 123 4567", service: "kitchen-wrapping", location: "Jumeirah", details: "24 cabinet doors, matte finish", consent: true, elapsed: 9000 }, uniq = (n) => ({ ...lead, phone: "05512300" + String(n).padStart(2, "0") });
const [admin, staff, nobody] = await Promise.all(["admin", "staff", "nobody"].map(token));

// validation and spam protection
let r = await post("/api/leads", { ...lead, phone: "12", consent: false, name: "" }), j = await r.json(); t("validation", r.status === 422 && j.fields.phone && j.fields.consent && j.fields.name, j);
t("honeypot", (await post("/api/leads", { ...lead, company_website: "x" })).status === 422); t("too fast", (await post("/api/leads", { ...lead, elapsed: 100 })).status === 422);
t("cross origin", (await post("/api/leads", lead, { origin: "https://evil.example" })).status === 403); t("bad json", (await post("/api/leads", "{")).status === 400); t("huge", (await post("/api/leads", { ...lead, details: "x".repeat(30000) })).status === 413);
t("past date", (await post("/api/leads", { ...lead, preferred_date: "2020-01-01" })).status === 422);
// photo upload: bytes decide, not the name
const up = async (bytes, name) => { const f = new FormData(); f.set("file", new File([bytes], name)); return fetch(B + "/api/uploads", { method: "POST", body: f, headers: { "x-real-ip": `10.1.0.${ip++}` } }); };
t("svg refused", (await up("<svg onload=alert(1)>", "a.jpg")).status === 415);
const jpg = new Uint8Array([255, 216, 255, 224, ...Array(50).fill(1)]), u = await (await up(jpg, "a.jpg")).json(); t("upload", u.ok && u.token, u);
// happy path
r = await post("/api/leads", { ...lead, uploads: [u.token, "pending/x/forged.jpg.AAAA"], preferred_date: "2099-01-05", preferred_slot: "morning" }); j = await r.json(); t("lead saved", r.status === 200 && /^W2F-/.test(j.ref) && j.duplicate === false && j.whatsapp.includes("wa.me/971553978628"), j);
const ref = j.ref; await sleep(1500);
let L = (await rest(staff, `leads?ref=eq.${ref}&select=*,notifications(*)`)).j[0];
t("stored normalised", L.phone === "+971551234567" && L.appointment_status === "requested", L); t("photos: real kept, forged dropped", L.photos.length === 1 && L.photos[0].startsWith("leads/"), L.photos);
t("ai analysis", L.analysis_source === "ai" && L.ai_intent === "high" && L.ai_summary === "AI SUMMARY", L);
t("every set-up channel notified", all(L.notifications, (n) => n.status === "accepted"), L.notifications);
let g = await log(); const hook = g.webhook.find((w) => w.body.includes(ref) && w.headers["x-w2f-signature"]);
t("webhook signature", hook && hook.headers["x-w2f-signature"] === "sha256=" + createHmac("sha256", "hooksecret").update(`${hook.headers["x-w2f-timestamp"]}.${hook.body}`).digest("hex"));
const wa = g.webhook.map((w) => JSON.parse(w.body).wa).find((x) => x && JSON.stringify(x).includes(ref)); if (!W) t("whatsapp template, 6 params, one line", wa?.template.components[0].parameters.length === 6 && !JSON.stringify(wa).includes("\\n") && wa.to === "971553978628", wa);
t("no name/phone sent to the AI", !JSON.stringify(g.ai).includes("Sara") && !JSON.stringify(g.ai).includes("551234567"));
// duplicates, including a double click
j = await (await post("/api/leads", { ...lead, phone: "+971551234567", details: "also the island" })).json(); t("dedupe", j.duplicate && j.ref === ref, j);
L = (await rest(staff, `leads?ref=eq.${ref}`)).j[0]; t("merged details", L.details.includes("24 cabinet") && L.details.includes("also the island"));
const race = await Promise.all([1, 2, 3, 4, 5].map(() => post("/api/leads", uniq(1)).then((x) => x.json()))); t("race", new Set(race.map((x) => x.ref)).size === 1 && race.filter((x) => !x.duplicate).length === 1, race);
// rate limit
const codes = []; for (let i = 0; i < 8; i++) codes.push((await post("/api/leads", uniq(10 + i), { ip: "10.9.9.9" })).status); t("rate limit", codes.slice(0, 6).every((c) => c === 200) && codes[7] === 429, codes);
// AI and channel outage: the lead is kept, flagged, then retried
await fetch(BE + "/_set?hook&ai"); j = await (await post("/api/leads", uniq(30))).json(); await sleep(4000); L = (await rest(staff, `leads?ref=eq.${j.ref}&select=*,notifications(*)`)).j[0];
t("outage keeps lead", L?.analysis_source === "rules" && all(L.notifications, (n) => n.status === "failed"), L);
await fetch(BE + "/_set"); t("retry", (await post("/api/admin/retry", { id: L.id }, { authorization: `Bearer ${staff}` })).status === 200); L = (await rest(staff, `leads?id=eq.${L.id}&select=*,notifications(*)`)).j[0]; t("retried ok", L.analysis_source === "ai" && all(L.notifications, (n) => n.status === "accepted" && n.attempts === 2), L);
// WhatsApp delivery receipts
const wn = L.notifications.find((n) => n.channel === "whatsapp"); if (W) { wn.provider_id = "wamid.w"; await fetch(`${BE}/rest/v1/notifications?lead_id=eq.${L.id}&channel=eq.whatsapp`, { method: "PATCH", headers: { authorization: `Bearer ${process.env.SERVICE}`, "content-type": "application/json" }, body: '{"provider_id":"wamid.w"}' }); }
const rec = JSON.stringify({ entry: [{ changes: [{ value: { statuses: [{ id: wn.provider_id, status: "delivered" }] } }] }] });
t("receipt forged", (await post("/api/webhooks/whatsapp", rec, { "x-hub-signature-256": "sha256=00" })).status === 403);
await post("/api/webhooks/whatsapp", rec, { "x-hub-signature-256": "sha256=" + createHmac("sha256", "appsecret").update(rec).digest("hex") }); t("receipt", (await rest(staff, `notifications?lead_id=eq.${L.id}&channel=eq.whatsapp`)).j[0].status === "delivered");
t("webhook verify", (await (await fetch(B + "/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=verifyme&hub.challenge=42")).text()) === "42"); t("webhook verify wrong", (await fetch(B + "/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=no&hub.challenge=42")).status === 403);
t("cron needs secret", (await post("/api/cron/leads", {})).status === 401); t("cron", (await post("/api/cron/leads", {}, { authorization: "Bearer cronsecret" })).status === 200);
// chat
const chat = async (m, uploads = []) => { const x = await post("/api/chat", { messages: [{ role: "assistant", content: "Welcome" }, { role: "user", content: m }], uploads }); return x.ok ? (await x.text()).trim().split("\n").map((l) => JSON.parse(l)) : { status: x.status }; }, text = (e) => e.filter((x) => x.type === "text").map((x) => x.text).join("");
let c = await chat("kitchen ka rate?"); t("chat streams", text(c).startsWith("Ji, kitchen") && c.filter((x) => x.type === "text").length > 2 && c.at(-1).type === "done", c);
c = await chat("BOOK it"); t("chat saves lead", c.some((x) => x.type === "lead" && /^W2F-/.test(x.ref)) && text(c).includes("saved"), c); await sleep(1500);
L = (await rest(staff, `leads?ref=eq.${c.find((x) => x.type === "lead")?.ref}&select=*,notifications(*)`)).j[0]; t("chat lead notified", L?.source === "chat" && L.phone === "+971551112223" && L.notifications.length === 3, L);
c = await chat("BADPHONE"); t("chat reports invalid", !c.some((x) => x.type === "lead") && /ERROR.*Not saved.*phone/s.test(text(c)), c);
c = await chat("SHOW me"); t("chat shows demo", c.some((x) => x.type === "show" && x.demo && x.before.startsWith("/media/")), c); c = await chat("OWNER"); t("chat handoff", c.some((x) => x.type === "whatsapp" && x.href.includes("wa.me/971553978628")), c);
await fetch(BE + "/_set?ai"); c = await chat("hi"); t("chat outage is honest", c.some((x) => x.type === "error"), c); await fetch(BE + "/_set"); t("chat bad body", (await post("/api/chat", { messages: [] })).status === 400);
// roles
const anon = process.env.ANON;
for (const [n, k] of [["anon", anon], ["nobody", nobody]]) { const x = await rest(k, "leads"); t(`${n} cannot read leads`, x.s >= 400 || x.j.length === 0, x); t(`${n} cannot call create_lead`, (await rest(k, "rpc/create_lead", { method: "POST", body: '{"p":{}}' })).s >= 400); t(`${n} cannot write offers`, (await rest(k, "offers", { method: "POST", body: '{"title":"x"}' })).s >= 400); t(`${n} sees no unconfirmed figures`, (await rest(k, "stats")).j.length === 0); }
t("nobody cannot promote self", (await rest(nobody, "profiles", { method: "POST", body: JSON.stringify({ user_id: "00000000-0000-4000-8000-000000000003", email: "x", role: "admin" }) })).s >= 400);
let x = await rest(staff, "profiles?user_id=eq.00000000-0000-4000-8000-000000000002", { method: "PATCH", body: '{"role":"admin"}' }); t("staff cannot promote self", x.s >= 400 || !x.j.length, x);
x = await rest(staff, `leads?ref=eq.${ref}`, { method: "PATCH", body: '{"status":"contacted"}' }); t("staff updates status", x.s === 200 && x.j[0].status === "contacted", x); t("audit trail", (await rest(staff, `lead_events?lead_id=eq.${x.j[0].id}&kind=eq.status`)).j[0]?.actor === "staff@test.dev");
t("staff cannot rewrite phone", (await rest(staff, `leads?ref=eq.${ref}`, { method: "PATCH", body: '{"phone":"+971500000000"}' })).s >= 400); x = await rest(staff, "offers?title=neq.x", { method: "PATCH", body: '{"title":"hacked"}' }); t("staff cannot edit offers", x.s >= 400 || !x.j.length, x);
t("promo needs approval", (await rest(admin, "offers", { method: "POST", body: '{"title":"Sale","promo_text":"50% off"}' })).s >= 400); t("project needs consent", (await rest(admin, "projects", { method: "POST", body: '{"title":"Test","service":"pool","published":true,"after_url":"x"}' })).s >= 400);
x = await rest(admin, "stats?value=eq.100%2B", { method: "PATCH", body: '{"confirmed":true}' }); t("admin confirms figure", x.j.length === 1 && (await rest(anon, "stats")).j.length === 1, x);
for (const p of ["status", "revalidate", "retry", "test-notification", "team", "delete-lead"]) { const o = p === "status" ? { method: "GET" } : { method: "POST", body: "{}" }; for (const [n, k] of [["none", ""], ["nobody", nobody], ...(/revalidate|test|team|delete/.test(p) ? [["staff", staff]] : [])]) t(`${p} blocked for ${n}`, (await fetch(`${B}/api/admin/${p}`, { ...o, headers: { authorization: `Bearer ${k}` } })).status === 401); }
// publishing from the dashboard
const A = { authorization: `Bearer ${admin}` }; await post("/api/admin/revalidate", {}, A); let h = await (await fetch(B + "/")).text(); t("confirmed figure appears, other stays hidden", h.includes("100+") && !h.includes("Nearly 150"));
await rest(admin, "service_content", { method: "POST", body: '{"slug":"door-vinyl-wrapping-dubai","headline":"EDITED HEADLINE"}' }); await post("/api/admin/revalidate", {}, A); t("service text appears", (await (await fetch(B + "/door-vinyl-wrapping-dubai")).text()).includes("EDITED HEADLINE"));
await rest(admin, "stats?value=eq.100%2B", { method: "PATCH", body: '{"confirmed":false}' }); await rest(admin, "service_content?slug=eq.door-vinyl-wrapping-dubai", { method: "DELETE" });
const id = (await rest(staff, `leads?ref=eq.${ref}`)).j[0]; t("delete", (await post("/api/admin/delete-lead", { id: id.id }, A)).status === 200 && !(await rest(staff, `leads?ref=eq.${ref}`)).j.length && !(await log()).files.some((f) => f.endsWith(id.photos[0])));
t("team invite failure is reported", (await post("/api/admin/team", { email: "new@test.dev", role: "staff" }, A)).status === 502); t("team role for existing", (await post("/api/admin/team", { email: "nobody@test.dev", role: "staff" }, A)).status === 200); await rest(admin, "profiles?email=eq.nobody@test.dev", { method: "DELETE" }); await post("/api/admin/revalidate", {}, A);
console.log(`${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
