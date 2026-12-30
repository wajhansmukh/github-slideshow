import Link from "next/link";
import Compare from "@/components/Compare";
import PageHead from "@/components/PageHead";
import ProjectFilter from "@/components/ProjectFilter";
import Reel from "@/components/Reel";
import { ProjectCard, QuoteBand, Stats } from "@/components/blocks";
import { byKey } from "@/content/services";
import { waFor } from "@/content/site";
import { getProjects } from "@/lib/content";
import { meta } from "@/lib/seo";
export const revalidate = 300;
export const metadata = meta("/projects", "Before & After Projects Dubai", "Before and after transformations by category: kitchen, door, washroom, wardrobe and furniture wrapping, villa renovation, carpentry and joinery in Dubai.", "kitchen-hero");
const CATS = [["kitchen-wrapping", "Kitchen wrapping", ["kitchen-wrapping"]], ["door-wrapping", "Door wrapping", ["door-wrapping"]], ["washroom-wrapping", "Washroom wrapping", ["washroom-wrapping"]], ["wardrobe-wrapping", "Wardrobe wrapping", ["wardrobe-wrapping"]], ["furniture-wrapping", "Furniture wrapping", ["furniture-wrapping"]], ["villa-renovation", "Villa renovation", ["villa-renovation", "electrical", "plumbing", "painting", "landscaping", "pool", "other"]], ["carpentry", "Carpentry and joinery", ["carpentry"]]] as const;
export default async function Projects() {
  const all = await getProjects();
  const body = Object.fromEntries(CATS.map(([key, label, keys], i) => {
    const mine = all.filter((p) => (keys as readonly string[]).includes(p.service)), s = byKey(key)!;
    return [key, <section key={key} className={`py-16 lg:py-24 ${i % 2 ? "bg-stone" : ""}`}><div className="wrap"><h2 className="h2">{label} projects</h2>
      {mine.length > 0 ? <div className="mt-10 grid gap-x-6 gap-y-14 lg:grid-cols-2">{mine.map((p) => <ProjectCard key={p.id} p={p} />)}</div>
        : <><p className="mt-4 max-w-[60ch] text-ash">Customer photos for this category are being prepared. Until then, this 3D demonstration shows what the work changes: {s.before.toLowerCase()}, then {s.after.charAt(0).toLowerCase() + s.after.slice(1)}.</p>
          <div className="mt-10 grid gap-5 lg:grid-cols-12"><div className="lg:col-span-8"><Compare name={s.still} label={label} /></div><Reel src={`/media/${s.reel}.mp4`} poster={`/media/${s.still}-b-640.webp`} label={`${label} clip`} className="aspect-[8/5] lg:col-span-4 lg:aspect-auto" /></div>
          <div className="on-light mt-7 flex flex-wrap items-center gap-6"><Link href={`/quote?service=${key}`} className="btn btn-ink">Get similar transformation</Link><Link href={`/${s.slug}`} className="link font-medium">Explore it in 3D</Link><a href={waFor(s.waName)} target="_blank" rel="noopener" className="link font-medium">WhatsApp</a></div></>}</div></section>];
  }));
  return <><PageHead crumb="Projects" h="Before, and after">Move the line across each picture. Choose a category to narrow the list.</PageHead><Stats /><ProjectFilter cats={CATS.map(([key, label]) => ({ key, label }))}>{body}</ProjectFilter><QuoteBand /></>;
}
