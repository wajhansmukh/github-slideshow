import Link from "next/link";
import PageHead from "@/components/PageHead";
import { QuoteBand, Stats } from "@/components/blocks";
import { Pic } from "@/components/ui";
import { getSettings } from "@/lib/content";
import { meta } from "@/lib/seo";
export const revalidate = 300;
export const metadata = meta("/about", "About WRAP2FLOOR, Interior Renovation Dubai", "WRAP2FLOOR is a Dubai company for interior vinyl wrapping and villa renovation. How we work, what we take on, and how we decide between wrapping and replacing.", "living-joinery");
const HOW = [["We look before we quote", "Film only looks as good as the surface under it. We check condition first and say so if something should be repaired or replaced instead."], ["You get it in writing", "Scope, finish and price are written down before work starts, so there is one version of what was agreed."], ["One point of contact", "For larger projects the trades are coordinated for you. You do not have to pass messages between the electrician and the painter."], ["We only publish real work as real", "Photos marked as projects are completed projects. Everything else on this website is labelled as a 3D demonstration."]];
export default async function About() {
  const s = await getSettings();
  return <><PageHead crumb="About" h="We renew homes, surface by surface" />
    <div className="relative h-[46vw] max-h-[640px] min-h-[280px]"><Pic name="living-joinery-a" alt="Living room with walnut and marble-effect media wall (3D demonstration)" eager className="h-full w-full object-cover" /><span className="demo right-4 top-4">3D demonstration</span></div>
    <section className="sec"><div className="wrap grid gap-x-20 gap-y-12 lg:grid-cols-[minmax(0,6fr)_minmax(0,6fr)]"><p className="whitespace-pre-line text-[clamp(1.2rem,1.9vw,1.55rem)] leading-normal">{s.about}</p><dl className="space-y-8">{HOW.map(([h, p]) => <div key={h} className="border-t border-line pt-6"><dt className="font-display text-2xl">{h}</dt><dd className="mt-2 text-ash">{p}</dd></div>)}<Link href="/projects" className="link font-medium">See transformations</Link></dl></div></section>
    <Stats /><QuoteBand /></>;
}
