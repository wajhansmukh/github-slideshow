"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { getConfig, track } from "@/lib/client";
/** Google Analytics loads only after the visitor accepts. */
export default function Analytics() {
  const [ask, setAsk] = useState(false), path = usePathname();
  const load = (id: string) => {
    if (document.querySelector("#ga")) return;
    const w = window as unknown as { dataLayer: unknown[]; gtag: (...a: unknown[]) => void };
    w.dataLayer = w.dataLayer || []; w.gtag = function () { w.dataLayer.push(arguments); }; // eslint-disable-line prefer-rest-params
    w.gtag("js", new Date()); w.gtag("config", id, { send_page_view: false });
    const s = document.createElement("script"); s.id = "ga"; s.async = true; s.src = `https://www.googletagmanager.com/gtag/js?id=${id}`; document.head.append(s);
  };
  useEffect(() => { void getConfig().then((c) => { if (!c.ga) return; const v = localStorage.getItem("w2f-ga"); if (v === "yes") load(c.ga); else if (!v) setAsk(true); track("page_view", { page_path: path }); }); }, [path]);
  const answer = (v: "yes" | "no") => { localStorage.setItem("w2f-ga", v); setAsk(false); if (v === "yes") void getConfig().then((c) => { if (c.ga) { load(c.ga); track("page_view", { page_path: path }); } }); };
  if (!ask) return null;
  return <div role="region" aria-label="Analytics choice" className="fixed bottom-20 left-4 right-4 z-40 bg-white p-5 text-[15px] text-ink shadow-2xl lg:bottom-6 lg:right-auto lg:w-96"><p>May we use Google Analytics to see which pages help visitors? <Link href="/privacy" className="link">Privacy notice</Link></p><div className="mt-4 flex gap-3"><button type="button" onClick={() => answer("yes")} className="btn btn-ink !min-h-11 flex-1">Accept</button><button type="button" onClick={() => answer("no")} className="btn btn-line !min-h-11 flex-1">Decline</button></div></div>;
}
