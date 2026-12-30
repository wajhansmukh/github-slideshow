// Records the looping before/after clips from the live 3D scenes.
// Usage (with `npm run dev -- -p 3100` running): node scripts/reels.mjs kitchen doors ...   Needs Playwright and ffmpeg.
import { createRequire } from "node:module"; import { spawn } from "node:child_process"; import { mkdirSync } from "node:fs";
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || "/opt/")("playwright");
const R = { kitchen: ["kitchen", 0.15, 0.8], doors: ["doors", 0.1, 0.75], washroom: ["washroom", 0.1, 0.8], wardrobe: ["wardrobe", 0.1, 0.8], furniture: ["furniture", 0.1, 0.8], living: ["living", 0.1, 0.8], works: ["works", 0.1, 0.8], villa: ["villa", 0.05, 0.7], pool: ["villa", 0.1, 0.9, "pool"] };
const N = 66, FPS = 24, ease = (x) => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };
mkdirSync("public/media", { recursive: true });
const ARGS = { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--disable-dev-shm-usage"] };
for (const name of process.argv.slice(2)) {
  const [scene, a, z, pool] = R[name], b = await chromium.launch(ARGS), p = await b.newPage({ viewport: { width: 960, height: 600 } });
  await p.goto(`${process.env.BASE || "http://localhost:3100"}/dev-stage?s=${scene}&t=${a}&w=0${pool ? "&pool=1" : ""}`);
  await p.waitForSelector("body[data-ready]", { timeout: 120000, state: "attached" }); await p.waitForTimeout(1500);
  // forward half is recorded, then mirrored, so the loop has no jump
  const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-", "-filter_complex", "[0]split[f][g];[g]reverse[h];[f][h]concat=n=2:v=1,format=yuv420p", "-c:v", "libx264", "-preset", "slow", "-crf", "27", "-movflags", "+faststart", "-an", `public/media/${name}.mp4`], { stdio: ["pipe", "inherit", "inherit"] });
  for (let i = 0; i < N; i++) {
    const u = i / (N - 1); const f = Buffer.from(await p.evaluate(([t, w]) => new Promise((r) => { window.drive.t = t; window.drive.sweep = w; requestAnimationFrame(() => requestAnimationFrame(() => r(document.querySelector("canvas").toDataURL("image/jpeg", 0.93).split(",")[1]))); }), [a + (z - a) * ease(u), ease((u - 0.22) / 0.5)]), "base64");
    if (!ff.stdin.write(f)) await new Promise((r) => ff.stdin.once("drain", r));
  }
  ff.stdin.end(); await new Promise((r) => ff.on("close", r)); await b.close(); console.log("reel", name);
}
