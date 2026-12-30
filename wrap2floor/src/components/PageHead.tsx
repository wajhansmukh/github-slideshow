import { Crumbs } from "./ui";
export default function PageHead({ crumb, h, children }: { crumb: string; h: string; children?: React.ReactNode }) {
  return <section className="bg-night text-white"><div className="wrap pb-16 pt-32 lg:pb-20 lg:pt-44"><Crumbs items={[["Home", "/"], [crumb]]} /><h1 className="h1 mt-8 max-w-[17ch]">{h}</h1>{children && <div className="mt-6 max-w-[58ch] text-lg text-white/85">{children}</div>}</div></section>;
}
