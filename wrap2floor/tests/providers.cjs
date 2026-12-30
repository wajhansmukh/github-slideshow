// Preload for tests: answers for the two notification providers whose addresses are fixed.
const real = globalThis.fetch; let n = 0;
globalThis.fetch = async (u, o) => {
  const s = String(u?.url || u);
  if (s.startsWith("https://graph.facebook.com/")) { const b = JSON.parse(o.body); return real("http://localhost:54321/hook?wa", { method: "POST", body: JSON.stringify({ wa: b, url: s }) }).then((r) => r.ok ? Response.json({ messages: [{ id: `wamid.${++n}` }] }) : new Response("no", { status: 500 })); }
  if (s.startsWith("https://api.resend.com/")) return real("http://localhost:54321/hook?mail", { method: "POST", body: JSON.stringify({ mail: JSON.parse(o.body) }) }).then((r) => r.ok ? Response.json({ id: "em_1" }) : new Response("no", { status: 500 }));
  return real(u, o);
};
