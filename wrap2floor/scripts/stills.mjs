// Turns the Blender PNGs into the responsive files the site uses. Usage: node scripts/stills.mjs <folder with PNGs>
import sharp from "sharp"; import { mkdirSync, readdirSync } from "node:fs"; import { join } from "node:path";
const dir = process.argv[2]; mkdirSync("public/media", { recursive: true });
for (const f of readdirSync(dir).filter((f) => /-[AB]\.png$/.test(f))) {
  const n = f.replace(/-([AB])\.png$/, (_, s) => `-${s.toLowerCase()}`), src = join(dir, f), { width } = await sharp(src).metadata();
  for (const w of [640, 1200, 1600]) if (w <= width) await sharp(src).resize(w).webp({ quality: w === 640 ? 74 : 78 }).toFile(`public/media/${n}-${w}.webp`);
  if (n.endsWith("-a")) await sharp(src).resize(1200, 630, { fit: "cover" }).jpeg({ quality: 80 }).toFile(`public/media/${n.slice(0, -2)}-og.jpg`);
}
