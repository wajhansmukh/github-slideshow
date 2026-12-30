"use client";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { SERVICES } from "@/content/services";
import { waFor, waLink } from "@/content/site";
import { track } from "@/lib/client";
import { WaIcon } from "./ui";
const Chat = dynamic(() => import("./Chat"), { ssr: false });
export default function Dock() {
  const path = usePathname(), s = SERVICES.find((x) => `/${x.slug}` === path), [open, setOpen] = useState(false), [used, setUsed] = useState(false), [hi, setHi] = useState(false);
  useEffect(() => {
    const show = () => { setUsed(true); setOpen(true); };
    addEventListener("w2f:chat", show);
    let t = 0;
    try { if (!sessionStorage.getItem("w2f-hi")) t = window.setTimeout(() => setHi(true), 7000); } catch {}
    return () => { removeEventListener("w2f:chat", show); clearTimeout(t); };
  }, []);
  // the greeting shows once, for a few seconds, and never over a form
  const form = path === "/quote" || path === "/contact";
  useEffect(() => { if (!hi) return; const t = setTimeout(() => { setHi(false); try { sessionStorage.setItem("w2f-hi", "1"); } catch {} }, 9000); return () => clearTimeout(t); }, [hi]);
  const quiet = () => { setHi(false); try { sessionStorage.setItem("w2f-hi", "1"); } catch {} };
  const start = () => { quiet(); setUsed(true); setOpen(true); track("chat_open"); };
  return <>
    {used && <Chat open={open} close={() => setOpen(false)} />}
    {hi && !open && !form && <div className="fixed bottom-[5.6rem] right-4 z-40 w-[min(20rem,calc(100vw-2rem))] bg-white p-5 text-[15px] text-ink shadow-[0_18px_50px_rgb(0_0_0/.28)] lg:bottom-[9.6rem] lg:right-6">
      <button type="button" onClick={quiet} aria-label="Dismiss" className="absolute right-1 top-1 grid size-10 place-items-center text-xl">×</button>
      <p className="pr-7">Welcome to WRAP2FLOOR! Looking to transform your kitchen, doors, wardrobe or villa?</p><button type="button" onClick={start} className="link mt-3 font-medium">Ask the assistant</button></div>}
    <div className={`fixed z-40 flex max-lg:inset-x-0 max-lg:bottom-0 max-lg:pb-[env(safe-area-inset-bottom)] max-lg:bg-night lg:bottom-6 lg:right-6 lg:flex-col lg:gap-3 ${open ? "max-lg:hidden" : ""}`}>
      <button type="button" onClick={start} aria-label="Open the WRAP2FLOOR AI assistant" className="flex min-h-14 items-center justify-center gap-2 text-white max-lg:flex-1 lg:size-14 lg:rounded-full lg:border lg:border-champagne/60 lg:bg-night lg:shadow-xl"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M4 5h16v11H11l-4.500 3.500V16H4z M8.500 10.500h.01M12 10.500h.01M15.500 10.500h.01" strokeLinecap="round" /></svg><span className="lg:hidden">Ask AI</span></button>
      <a href={s ? waFor(s.waName) : waLink("Hello WRAP2FLOOR, I would like to get a quotation.")} target="_blank" rel="noopener" onClick={() => track("whatsapp_click", { page: path })} aria-label="Chat with WRAP2FLOOR on WhatsApp" className="flex min-h-14 items-center justify-center gap-2 bg-[#128c4b] text-white max-lg:flex-1 lg:size-14 lg:rounded-full lg:shadow-xl"><WaIcon size={26} /><span className="lg:hidden">WhatsApp</span></a>
    </div></>;
}
