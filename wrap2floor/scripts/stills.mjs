// Captures every before/after still from the live 3D scenes and writes the responsive files the site uses.
// Usage (with `npm run dev -- -p 3100` running): node scripts/stills.mjs [scene ...]   Needs Playwright.
import { createRequire } from "node:module"; import sharp from "sharp"; import { mkdirSync, readFileSync } from "node:fs";
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || "/opt/")("playwright");
const ids = process.argv.length > 2 ? process.argv.slice(2) : ["kitchen", "living", "doors", "villa", "washroom", "wardrobe", "furniture", "works"]; mkdirSync("public/media", { recursive: true });
const ARGS = { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--disable-dev-shm-usage"] };
for (const id of ids) {
  const cams = Object.keys(JSON.parse(readFileSync(`public/scenes/${id}.json`, "utf8")).cams), b = await chromium.launch(ARGS), p = await b.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1.25 });
  await p.goto(`${process.env.BASE || "http://localhost:3100"}/dev-stage?s=${id}&cam=hero&w=0`); await p.addStyleTag({ content: "nextjs-portal{display:none}" });
  await p.waitForSelector("body[data-ready]", { timeout: 120000, state: "attached" }); await p.waitForTimeout(2500);
  for (const cam of cams) for (const [k, w] of [["b", 0], ["a", 1]]) {
    await p.evaluate(([c, w]) => new Promise((r) => { window.drive.cam = c; window.drive.sweep = w; let n = 0; const f = () => (++n > 3 ? r() : requestAnimationFrame(f)); f(); }), [cam, w]);
    const png = await p.screenshot({ timeout: 120000 }), name = `public/media/${id}-${cam}-${k}`;
    await Promise.all([640, 1200, ...(cam === "hero" ? [1600] : [])].map((x) => sharp(png).resize(x).webp({ quality: x === 640 ? 76 : 80 }).toFile(`${name}-${x}.webp`)));
    if (k === "a") await sharp(png).resize(1200, 630, { fit: "cover" }).jpeg({ quality: 82 }).toFile(`public/media/${id}-${cam}-og.jpg`);
  }
  await b.close(); console.log("stills", id, cams.join(" "));
}
