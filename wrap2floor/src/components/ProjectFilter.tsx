"use client";
import { useState } from "react";
/** Filters server-rendered sections by category, so every project stays in the HTML for search engines. */
export default function ProjectFilter({ cats, children }: { cats: { key: string; label: string }[]; children: Record<string, React.ReactNode> }) {
  const [on, set] = useState("");
  return <><div className="sticky top-[76px] z-20 border-b border-line bg-white"><div className="wrap flex gap-2 overflow-x-auto py-3" role="group" aria-label="Filter by category">{[{ key: "", label: "All" }, ...cats].map((c) => <button key={c.key} type="button" aria-pressed={on === c.key} onClick={() => set(c.key)} className="min-h-11 shrink-0 border border-ink px-4 text-[15px] aria-pressed:bg-ink aria-pressed:text-white">{c.label}</button>)}</div></div>
    {cats.map((c) => <div key={c.key} hidden={!!on && on !== c.key}>{children[c.key]}</div>)}</>;
}
