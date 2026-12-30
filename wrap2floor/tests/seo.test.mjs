// Checks titles, descriptions, headings, alt text, structured data and internal links on every page in the sitemap.
import { existsSync } from "node:fs";
const B = process.env.BASE || "http://localhost:3200", site = "https://wrap2floor.ae"; let bad = 0; const f = (p, m) => { bad++; console.log("FAIL", p, m); }, un = (s) => s.replace(/&amp;/g, "&").replace(/&#x27;/g, "'");
const urls = [...(await (await fetch(B + "/sitemap.xml")).text()).matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1].replace(site, "") || "/"), T = new Set(), D = new Set(), links = new Set(), media = new Set();
for (const p of urls) {
  const r = await fetch(B + p), h = await r.text(); if (r.status !== 200) f(p, r.status);
  const t = un(h.match(/<title>(.*?)<\/title>/)?.[1] || ""), d = un(h.match(/<meta name="description" content="(.*?)"/)?.[1] || ""), c = h.match(/<link rel="canonical" href="(.*?)"/)?.[1];
  if (t.length < 20 || t.length > 65) f(p, `title ${t.length}: ${t}`); if (d.length < 90 || d.length > 165) f(p, `description ${d.length}`); if (T.has(t)) f(p, "same title as another page"); if (D.has(d)) f(p, "same description"); T.add(t); D.add(d);
  if (c?.replace(/\/$/, "") !== (site + p).replace(/\/$/, "")) f(p, `canonical ${c}`); if (!/og:image" content/.test(h)) f(p, "no og image");
  const body = h.replace(/<script[\s\S]*?<\/script>/g, ""), hs = [...body.matchAll(/<h([1-6])/g)].map((m) => +m[1]); if (hs.filter((x) => x === 1).length !== 1) f(p, `h1 count ${hs.filter((x) => x === 1).length}`); hs.forEach((x, i) => i && x > hs[i - 1] + 1 && f(p, `heading jumps h${hs[i - 1]} to h${x}`));
  for (const m of body.matchAll(/<img [^>]*>/g)) { if (!/ alt="/.test(m[0])) f(p, "img without alt"); for (const s of m[0].matchAll(/\/media\/[\w.-]+/g)) media.add(s[0]); } for (const m of h.matchAll(/\/media\/[\w-]+\.(?:mp4|jpg|webp)/g)) media.add(m[0]);
  const ld = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => { try { return JSON.parse(m[1]); } catch { f(p, "bad JSON-LD"); } }); if (!ld.some((x) => x?.["@type"] === "HomeAndConstructionBusiness")) f(p, "no business data"); if (/-dubai$/.test(p) && !ld.some((x) => x?.["@graph"]?.some((g) => g["@type"] === "Service"))) f(p, "no Service data");
  if (!/wa\.me\/971553978628/.test(body)) f(p, "no WhatsApp link"); for (const m of body.matchAll(/href="(\/[^"#?]*)/g)) links.add(m[1]);
}
for (const l of links) if (!l.startsWith("/_next") && (await fetch(B + l)).status !== 200) f(l, "broken link");
for (const m of media) if (!existsSync("public" + m)) f(m, "missing file");
console.log(`${urls.length} pages, ${links.size} links, ${media.size} media files, ${bad} problems`); process.exit(bad ? 1 : 0);
