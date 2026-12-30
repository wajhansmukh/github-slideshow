import Link from "next/link";
/** Responsive picture from the pre-rendered set in /public/media. */
export function Pic({ name, alt, sizes = "100vw", eager, className = "", style }: { name: string; alt: string; sizes?: string; eager?: boolean; className?: string; style?: React.CSSProperties }) {
  const hero = !/-(detail|b1|joinery|electrical|plumbing|painting|pool|landscape)-/.test(name + "-"), w = hero ? 1600 : 1200;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/media/${name}-1200.webp`} srcSet={`/media/${name}-640.webp 640w, /media/${name}-1200.webp 1200w${hero ? `, /media/${name}-1600.webp 1600w` : ""}`} sizes={sizes} width={w} height={(w * 5) / 8} alt={alt} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : "auto"} decoding="async" className={className} style={style} />;
}
export const WaIcon = ({ size = 20 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2c-1.5 0-3-.4-4.300-1.200l-.3-.2-3 .8.8-2.900-.2-.3A8.200 8.200 0 1 1 12 20.200Zm4.600-6.100c-.3-.1-1.500-.7-1.700-.8-.2-.1-.4-.1-.6.100-.2.300-.6.800-.8 1-.1.200-.3.200-.5.100-1.500-.7-2.500-1.300-3.400-3-.3-.4.300-.4.700-1.300.1-.2 0-.3 0-.5l-.8-1.800c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.5.100-.7.300-.8.800-1.100 1.800-.8 3 .3 1.300 1.300 2.600 1.500 2.800.2.200 2.300 3.600 5.700 4.900 2.100.8 2.900.9 3.900.7.600-.1 1.500-.6 1.700-1.200.2-.6.200-1.100.1-1.200 0-.1-.2-.2-.5-.3Z" /></svg>
);
export const Arrow = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M4 12h15M13 6l6 6-6 6" /></svg>;
export function WaButton({ href, children, className = "btn btn-glass" }: { href: string; children: React.ReactNode; className?: string }) { return <a href={href} target="_blank" rel="noopener" className={className}><WaIcon />{children}</a>; }
export function Faq({ items }: { items: { h: string; p: string }[] }) {
  return <div className="border-t border-line">{items.map((f) => (
    <details key={f.h} className="border-b border-line"><summary className="flex min-h-16 items-center justify-between gap-6 py-5 text-lg font-medium">{f.h}<svg className="plus shrink-0 text-gold" width="20" height="20" viewBox="0 0 20 20" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M10 2v16M2 10h16" /></svg></summary><p className="max-w-[65ch] pb-6 text-ash">{f.p}</p></details>))}</div>;
}
export function Crumbs({ items }: { items: [string, string?][] }) {
  return <nav aria-label="Breadcrumb" className="text-sm"><ol className="flex flex-wrap gap-x-2">{items.map(([n, h], i) => <li key={n} className="flex gap-2">{i > 0 && <span aria-hidden="true" className="opacity-50">/</span>}{h ? <Link href={h} className="link">{n}</Link> : <span aria-current="page" className="opacity-75">{n}</span>}</li>)}</ol></nav>;
}
export const JsonLd = ({ data }: { data: object }) => <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
export const Logo = ({ className = "" }: { className?: string }) => <span className={`font-display text-[1.35rem] leading-none tracking-[.04em] ${className}`}>WRAP<span className="text-[1.75em] leading-[0] align-[-.13em] text-gold">2</span>FLOOR</span>;
