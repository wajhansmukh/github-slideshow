"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { ChatEvent } from "@/lib/chat";
import { getConfig, track } from "@/lib/client";
import { waLink } from "@/content/site";
import { Thumbs, usePhotos } from "./PhotoPicker";
import { WaButton } from "./ui";

type Card = Extract<ChatEvent, { type: "show" | "lead" | "whatsapp" }>;
type Msg = { role: "user" | "assistant"; content: string; cards?: Card[]; failed?: boolean };
const HELLO: Msg = { role: "assistant", content: "Welcome to WRAP2FLOOR! Looking to transform your kitchen, doors, wardrobe or villa? I am here to help you find the perfect renovation solution." };
const ASK = ["I want a quotation", "Can my kitchen be wrapped?", "Show me a before and after", "Roman Urdu mein baat karein"];
export default function Chat({ open, close }: { open: boolean; close: () => void }) {
  const [on, setOn] = useState<boolean | null>(null), [msgs, setMsgs] = useState<Msg[]>([HELLO]), [text, setText] = useState(""), [busy, setBusy] = useState(""), ph = usePhotos();
  const list = useRef<HTMLDivElement>(null), input = useRef<HTMLTextAreaElement>(null), file = useRef<HTMLInputElement>(null), abort = useRef<AbortController | null>(null);
  useEffect(() => { void getConfig().then((c) => setOn(c.chat)); return () => abort.current?.abort(); }, []);
  useEffect(() => { if (open) input.current?.focus(); }, [open, on]);
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [msgs, busy]);
  async function send(raw: string) {
    const q = raw.trim();
    if (!q || busy) return;
    if (ph.busy) return;
    const past = [...msgs.filter((m) => !m.failed && m.content.trim()), { role: "user" as const, content: q }];
    setMsgs((m) => [...m, { role: "user", content: q }, { role: "assistant", content: "" }]); setText(""); setBusy("Thinking");
    const edit = (f: (m: Msg) => Msg) => setMsgs((m) => [...m.slice(0, -1), f(m[m.length - 1])]);
    const on = (e: ChatEvent) => {
      if (e.type === "text") { setBusy(" "); edit((m) => ({ ...m, content: m.content + e.text })); }
      else if (e.type === "busy") setBusy(e.label);
      else if (e.type === "error") edit((m) => ({ ...m, content: (m.content ? m.content + "\n" : "") + e.text, failed: true }));
      else if (e.type !== "done") { edit((m) => ({ ...m, cards: [...(m.cards ?? []), e] })); if (e.type === "lead") { track("generate_lead", { via: "chat" }); ph.clear(); } }
    };
    try {
      abort.current = new AbortController();
      // long chats: keep the most recent part, which includes everything the customer said lately
      const r = await fetch("/api/chat", { method: "POST", signal: abort.current.signal, headers: { "content-type": "application/json" }, body: JSON.stringify({ messages: past.slice(-40).map(({ role, content }) => ({ role, content: content.trim().slice(0, 3000) })), uploads: ph.tokens }) });
      if (!r.ok || !r.body) { on({ type: "error", text: (await r.json().catch(() => ({}))).error || "The assistant did not answer. Please try again." }); return; }
      const rd = r.body.getReader(), dec = new TextDecoder(); let buf = "", ended = false;
      for (;;) { const { done, value } = await rd.read(); buf += dec.decode(value, { stream: !done }); const lines = buf.split("\n"); buf = lines.pop()!; for (const l of lines) if (l) { const e = JSON.parse(l) as ChatEvent; if (e.type === "done") ended = true; on(e); } if (done) break; }
      if (!ended) on({ type: "error", text: "The connection dropped. Please send that again." });
    } catch (e) { if ((e as Error).name !== "AbortError") on({ type: "error", text: "The connection dropped. Please send that again." }); }
    finally { setBusy(""); input.current?.focus(); }
  }
  return (
    <div role="dialog" aria-label="WRAP2FLOOR AI assistant" hidden={!open} onKeyDown={(e) => e.key === "Escape" && close()} className="fixed inset-0 z-50 flex-col bg-white text-ink shadow-[0_24px_80px_rgb(0_0_0/.4)] [&:not([hidden])]:flex sm:inset-auto sm:bottom-6 sm:right-6 sm:h-[min(680px,calc(100dvh-3rem))] sm:w-[400px]">
      <header className="flex items-center justify-between bg-night px-5 py-3 text-white"><div><p className="font-display text-lg leading-tight">WRAP2FLOOR AI Assistant</p><p className="text-sm text-white/75">English and Roman Urdu</p></div><button type="button" onClick={close} aria-label="Close chat" className="-mr-2 grid size-11 place-items-center text-2xl">×</button></header>
      <div ref={list} className="flex-1 space-y-4 overflow-y-auto overscroll-contain bg-stone p-5 text-[16px] leading-normal" aria-live="polite" aria-busy={!!busy}>
        {msgs.map((m, i) => <div key={i} className={m.role === "user" ? "ml-10" : "mr-6"}>
          {m.content && <p className={`whitespace-pre-wrap px-4 py-3 [overflow-wrap:anywhere] ${m.role === "user" ? "bg-ink text-white" : m.failed ? "border border-[#a4262c] bg-white" : "bg-white"}`}>{m.content}</p>}
          {m.cards?.map((c, j) => c.type === "show" ? (
            <Link key={j} href={c.href} onClick={() => innerWidth < 640 && close()} className="relative mt-2 block bg-white">
              {c.video && !c.after ? <video src={c.video} muted loop autoPlay playsInline className="aspect-[16/10] w-full object-cover" /> : <span className="grid grid-cols-2 gap-px">{[c.before, c.after].map((u, k) => u && <span key={k} className="relative">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={u} alt={`${c.title}, ${k ? "after" : "before"}`} className="aspect-[4/5] w-full object-cover" /><span className="demo bottom-2 left-2">{k ? "After" : "Before"}</span></span>)}</span>}
              <span className="block px-4 py-3 text-[15px]"><b className="font-medium">{c.title}</b><span className="block text-sm text-ash">{c.demo ? "3D demonstration, not a customer project" : "Completed project"}</span></span></Link>)
            : c.type === "lead" ? <p key={j} className="mt-2 border-l-4 border-gold bg-white px-4 py-3 text-[15px]">{c.duplicate ? "Added to your existing enquiry" : "Enquiry saved"}<b className="block font-medium">Reference {c.ref}</b></p>
            : <WaButton key={j} href={c.href} className="btn mt-2 w-full bg-[#128c4b] text-white">Continue on WhatsApp</WaButton>)}
        </div>)}
        {busy.trim() && <p className="animate-pulse text-sm text-ash">{busy}</p>}
        {on && msgs.length === 1 && <div className="flex flex-wrap gap-2">{ASK.map((q) => <button key={q} type="button" onClick={() => void send(q)} className="min-h-11 border border-ink bg-white px-4 text-[15px] hover:bg-ink hover:text-white">{q}</button>)}</div>}
        {on === false && <div className="bg-white p-4 text-[15px]"><p>The AI assistant is offline at the moment. You can reach us directly:</p><WaButton href={waLink("Hello WRAP2FLOOR, I have a question.")} className="btn mt-3 w-full bg-[#128c4b] text-white">Chat on WhatsApp</WaButton><Link href="/quote" onClick={close} className="btn btn-line mt-2 w-full">Fill in the quotation form</Link></div>}
      </div>
      {on && <form onSubmit={(e) => { e.preventDefault(); void send(text); }} className="border-t border-line bg-white p-3 pb-[max(.75rem,env(safe-area-inset-bottom))]">
        <Thumbs photos={ph.photos} remove={ph.remove} />
        <div className="mt-1 flex items-end gap-1">
          <button type="button" aria-label="Attach project photos" onClick={() => file.current?.click()} disabled={ph.photos.length >= 6} className="grid size-12 shrink-0 place-items-center"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="m20 11-8.500 8.500a5 5 0 0 1-7-7L13 4a3.300 3.300 0 0 1 4.700 4.700l-8.400 8.400a1.700 1.700 0 0 1-2.400-2.400L14.500 7" /></svg></button>
          <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => { ph.add(e.target.files); e.target.value = ""; }} />
          <textarea ref={input} id="chat-input" aria-label="Your message" rows={1} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(text); } }} placeholder={ph.photos.length ? "Say something about these photos" : "Type your message"} className="field max-h-32 flex-1 resize-none [field-sizing:content]" />
          <button aria-label="Send" disabled={!!busy || ph.busy || !text.trim()} className="grid size-12 shrink-0 place-items-center bg-ink text-white disabled:opacity-35"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M12 20V5M5 11l7-7 7 7" /></svg></button>
        </div><p className="mt-2 px-1 text-[13px] text-ash">AI answers can be wrong. Details you share are handled under our <Link href="/privacy" className="link">privacy notice</Link>.</p></form>}
    </div>
  );
}
