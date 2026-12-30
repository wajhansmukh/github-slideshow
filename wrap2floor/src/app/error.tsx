"use client";
import { waLink } from "@/content/site";
export default function Error({ reset }: { error: Error; reset: () => void }) { return <main className="grid min-h-dvh place-content-center gap-6 bg-night p-8 text-white"><h1 className="h1">Something went wrong</h1><p className="text-lg text-white/80">Please try again. If it keeps happening, message us on WhatsApp.</p><p className="flex flex-wrap gap-3"><button onClick={reset} className="btn btn-gold">Try again</button><a className="btn btn-glass" href={waLink()}>WhatsApp</a></p></main>; }
