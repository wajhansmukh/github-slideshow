// Test double for Supabase (REST goes to a real PostgREST), Anthropic and a CRM webhook. Tests only.
import http from "node:http"; import { createHmac, randomUUID } from "node:crypto"; import { writeFileSync } from "node:fs";
const SECRET = "test-secret-test-secret-test-secret-00", b64 = (o) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
export const jwt = (c) => { const h = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ exp: 4e9, ...c })}`; return `${h}.${createHmac("sha256", SECRET).update(h).digest("base64url")}`; };
const claims = (r) => { try { const [h, c, s] = (r.headers.authorization || "").replace("Bearer ", "").split("."); return createHmac("sha256", SECRET).update(`${h}.${c}`).digest("base64url") === s ? JSON.parse(Buffer.from(c, "base64url")) : {}; } catch { return {}; } };
const users = { "admin@test.dev": "00000000-0000-4000-8000-000000000001", "staff@test.dev": "00000000-0000-4000-8000-000000000002", "nobody@test.dev": "00000000-0000-4000-8000-000000000003" }, files = new Map(), log = { webhook: [], ai: [] }; let failHook = false, failAi = false;
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "*" };
const srv = http.createServer(async (q, r) => {
  const chunks = []; for await (const c of q) chunks.push(c); const raw = Buffer.concat(chunks), u = new URL(q.url, "http://x"), p = u.pathname, js = () => { try { return JSON.parse(raw); } catch { return {}; } };
  const send = (s, o, h = {}) => { r.writeHead(s, { "content-type": "application/json", ...cors, ...h }); r.end(typeof o === "string" || Buffer.isBuffer(o) ? o : JSON.stringify(o)); };
  if (q.method === "OPTIONS") return send(200, "");
  if (p.startsWith("/rest/v1")) { const h = { ...q.headers }; delete h.host; const x = http.request({ port: 3001, path: q.url.slice(8), method: q.method, headers: h }, (y) => { r.writeHead(y.statusCode, { ...y.headers, ...cors }); y.pipe(r); }); x.on("error", (e) => send(502, { message: e.message })); return x.end(raw); }
  const user = (e) => ({ id: users[e], email: e, aud: "authenticated", role: "authenticated" });
  if (p === "/auth/v1/token") { const { email, password } = js(); return users[email] && password === "pw" ? send(200, { access_token: jwt({ role: "authenticated", sub: users[email], email }), token_type: "bearer", expires_in: 360000, expires_at: 4e9, refresh_token: "r", user: user(email) }) : send(400, { code: "invalid_credentials", message: "Invalid login credentials" }); }
  if (p === "/auth/v1/user") { const c = claims(q); return c.email ? send(200, user(c.email)) : send(401, { message: "bad" }); }
  if (p === "/auth/v1/logout") return send(204, "");
  if (p === "/auth/v1/invite") return claims(q).role === "service_role" && !users[js().email] ? send(500, { message: "SMTP not configured" }) : send(422, { message: "exists" });
  if (p === "/auth/v1/admin/users") return send(200, { users: Object.keys(users).map(user) });
  if (p.startsWith("/storage/v1")) {
    const c = claims(q), team = c.role === "service_role" || c.role === "authenticated";
    if (p === "/storage/v1/object/move") { const { bucketId, sourceKey, destinationKey } = js(), a = `${bucketId}/${sourceKey}`; if (!files.has(a)) return send(404, { message: "not found" }); files.set(`${bucketId}/${destinationKey}`, files.get(a)); files.delete(a); return send(200, { message: "ok" }); }
    let m; if ((m = p.match(/^\/storage\/v1\/object\/list\/(.+)$/))) { const { prefix, search = "" } = js(); return send(200, [...files.keys()].filter((k) => k.startsWith(`${m[1]}/${prefix}/`) && k.includes(search)).map((k) => ({ name: k.split("/").pop() }))); }
    if ((m = p.match(/^\/storage\/v1\/object\/sign\/([^/]+)$/)) && q.method === "POST") return send(200, js().paths.map((x) => ({ path: x, signedURL: `/object/public/${m[1]}/${x}?token=t`, error: null })));
    if ((m = p.match(/^\/storage\/v1\/object\/public\/(.+)$/))) return files.has(m[1]) ? send(200, files.get(m[1]).b, { "content-type": files.get(m[1]).t }) : send(404, {});
    if ((m = p.match(/^\/storage\/v1\/object\/(.+)$/)) && q.method === "POST" && team) { let b = raw, t = q.headers["content-type"]; if (/multipart/.test(t)) { const f = [...(await new Response(raw, { headers: { "content-type": t } }).formData()).values()].find((v) => typeof v !== "string"); b = Buffer.from(await f.arrayBuffer()); t = f.type; } files.set(decodeURIComponent(m[1]), { b, t }); return send(200, { Key: m[1], Id: randomUUID() }); }
    if ((m = p.match(/^\/storage\/v1\/object\/([^/]+)$/)) && q.method === "DELETE") { for (const x of js().prefixes) files.delete(`${m[1]}/${x}`); return send(200, []); }
    return send(403, { message: "denied" });
  }
  if (p === "/hook") { if (failHook) return send(500, { no: 1 }); log.webhook.push({ headers: q.headers, body: raw.toString() }); return send(200, {}); }
  if (p === "/_log") return send(200, { ...log, files: [...files.keys()] });
  if (p === "/_set") { failHook = u.searchParams.has("hook"); failAi = u.searchParams.has("ai"); return send(200, {}); }
  if (p === "/v1/messages") {
    const b = js(); log.ai.push(b); if (failAi) return send(529, { type: "error", error: { type: "overloaded_error", message: "busy" } });
    const base = { id: "msg_1", type: "message", role: "assistant", model: b.model, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } };
    if (!b.stream) return send(200, { ...base, stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ category: "kitchen-wrapping", summary: "AI SUMMARY", intent: "high", reason: "Has a date.", next_step: "Call today." }) }] });
    const ms = b.messages, last = ms.findLast((m) => m.role !== "system"), said = JSON.stringify(last.content), tool = Array.isArray(last.content) && last.content.find((c) => c.type === "tool_result");
    let blocks; const use = (name, input) => [{ type: "tool_use", id: "toolu_" + randomUUID().slice(0, 8), name, input }];
    if (tool) blocks = [{ type: "text", text: `RESULT ${tool.is_error ? "ERROR " : ""}${JSON.stringify(tool.content)}` }];
    else if (/BOOK/.test(said)) blocks = use("submit_enquiry", { name: "Chat Person", phone: "0551112223", service: "door-wrapping", location: "JVC", details: "Six doors to wrap", consent: true });
    else if (/BADPHONE/.test(said)) blocks = use("submit_enquiry", { name: "Chat Person", phone: "12", service: "door-wrapping", location: "JVC", details: "Six doors to wrap", consent: true });
    else if (/SHOW/.test(said)) blocks = use("show_transformation", { service: "kitchen-wrapping" });
    else if (/OWNER/.test(said)) blocks = use("handoff_to_owner", { message: "Hello, I need help" });
    else blocks = [{ type: "text", text: "Ji, kitchen wrapping ke liye photos bhej dein." }];
    r.writeHead(200, { "content-type": "text/event-stream" }); const ev = (type, d) => r.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`);
    ev("message_start", { message: { ...base, content: [], stop_reason: null } });
    blocks.forEach((x, index) => { ev("content_block_start", { index, content_block: x.type === "text" ? { type: "text", text: "" } : { ...x, input: {} } }); if (x.type === "text") for (const w of x.text.match(/.{1,12}/gs)) ev("content_block_delta", { index, delta: { type: "text_delta", text: w } }); else ev("content_block_delta", { index, delta: { type: "input_json_delta", partial_json: JSON.stringify(x.input) } }); ev("content_block_stop", { index }); });
    ev("message_delta", { delta: { stop_reason: blocks[0].type === "text" ? "end_turn" : "tool_use", stop_sequence: null }, usage: { output_tokens: 5 } }); ev("message_stop", {}); return r.end();
  }
  send(404, { message: `stub: ${q.method} ${p}` }); console.log("unhandled", q.method, p);
});
if (process.argv[2] === "env") writeFileSync(process.argv[3], `SUPABASE_URL=http://localhost:54321\nSUPABASE_ANON_KEY=${jwt({ role: "anon" })}\nSUPABASE_SERVICE_ROLE_KEY=${jwt({ role: "service_role" })}\nANTHROPIC_API_KEY=test\nANTHROPIC_MODEL=test-model\nANTHROPIC_BASE_URL=http://localhost:54321\nLEAD_WEBHOOK_URL=http://localhost:54321/hook\nLEAD_WEBHOOK_SECRET=hooksecret\nCRON_SECRET=cronsecret\nWHATSAPP_APP_SECRET=appsecret\nWHATSAPP_VERIFY_TOKEN=verifyme\n`);
else srv.listen(54321, () => console.log("backend up"));
