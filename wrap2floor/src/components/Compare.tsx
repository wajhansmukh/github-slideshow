"use client";
import { useState } from "react";
import { Pic } from "./ui";
/** Before / after slider. Keyboard and screen-reader friendly because it is a real range input. */
export default function Compare({ name, before, after, label, sizes = "(max-width: 900px) 100vw, 60vw", demo = true, eager }: { name?: string; before?: string; after?: string; label: string; sizes?: string; demo?: boolean; eager?: boolean }) {
  const [v, set] = useState(50);
  // eslint-disable-next-line @next/next/no-img-element
  const img = (src: string | undefined, st: "a" | "b", alt: string) => name ? <Pic name={`${name}-${st}`} alt={alt} sizes={sizes} eager={eager} className="absolute inset-0 h-full w-full object-cover" /> : <img src={src} alt={alt} loading="lazy" className="absolute inset-0 h-full w-full object-cover" />;
  return (
    <div className="relative aspect-[8/5] w-full select-none overflow-hidden bg-ink">
      {img(after, "a", `${label}, after`)}
      <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - v}% 0 0)` }}>{img(before, "b", `${label}, before`)}</div>
      <div className="pointer-events-none absolute inset-y-0 z-[2] w-px bg-champagne" style={{ left: `${v}%` }}><span className="absolute left-1/2 top-1/2 grid size-12 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-champagne text-ink"><svg width="22" height="14" viewBox="0 0 22 14" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M7 1 1 7l6 6M15 1l6 6-6 6" /></svg></span></div>
      <span className="demo bottom-3 left-3" style={{ opacity: v > 14 ? 1 : 0 }}>Before</span><span className="demo bottom-3 right-3" style={{ opacity: v < 86 ? 1 : 0 }}>After</span>
      {demo && <span className="demo right-3 top-3">3D demonstration</span>}
      <input type="range" min={0} max={100} value={v} onChange={(e) => set(+e.target.value)} aria-label={`${label}: compare before and after`} aria-valuetext={`${v}% before`} className="compare-range" />
    </div>
  );
}
