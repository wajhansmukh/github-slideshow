import type { MetadataRoute } from "next";
import { SERVICES } from "@/content/services";
import { SITE } from "@/content/site";
export default function sitemap(): MetadataRoute.Sitemap {
  return ["", ...SERVICES.map((s) => s.slug), "projects", "offers", "about", "contact", "quote", "privacy"].map((p) => ({ url: `${SITE.url}${p ? `/${p}` : ""}`, images: SERVICES.filter((s) => s.slug === p).map((s) => `${SITE.url}/media/${s.still}-a-1200.webp`) }));
}
