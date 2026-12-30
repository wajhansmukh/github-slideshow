import Link from "next/link";
import { Logo } from "@/components/ui";
export const metadata = { title: "Page not found", robots: { index: false } };
export default function NotFound() { return <main className="grid min-h-dvh place-content-center gap-8 bg-night p-8 text-white"><Logo /><h1 className="h1">This room does not exist</h1><p className="text-lg text-white/80">The page may have moved. Try one of these instead.</p><p className="flex flex-wrap gap-3"><Link href="/" className="btn btn-gold">Home</Link><Link href="/quote" className="btn btn-glass">Free quotation</Link></p></main>; }
