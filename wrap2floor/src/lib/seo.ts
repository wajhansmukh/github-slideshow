import type { Metadata } from "next";
import { SITE } from "@/content/site";
import type { Service } from "@/content/services";
export function meta(path: string, title: string, description: string, still = "living-hero"): Metadata {
  const img = `/media/${still}-og.jpg`;
  return { title, description, alternates: { canonical: path }, openGraph: { type: "website", locale: "en_AE", siteName: SITE.name, url: path, title: `${title} | ${SITE.name}`, description, images: [{ url: img, width: 1200, height: 630, alt: `${title} - 3D demonstration` }] }, twitter: { card: "summary_large_image", title, description, images: [img] } };
}
const id = `${SITE.url}/#business`;
export const businessLd = (s: { email: string; hours: string; instagram: string; facebook: string; tiktok: string }) => ({
  "@context": "https://schema.org", "@type": "HomeAndConstructionBusiness", "@id": id, name: SITE.name, url: SITE.url, telephone: SITE.phone, ...(s.email ? { email: s.email } : {}), image: `${SITE.url}/media/living-hero-og.jpg`, logo: `${SITE.url}/icon.svg`,
  address: { "@type": "PostalAddress", addressLocality: "Dubai", addressCountry: "AE" }, areaServed: { "@type": "City", name: "Dubai" },
  ...([s.instagram, s.facebook, s.tiktok].some(Boolean) ? { sameAs: [s.instagram, s.facebook, s.tiktok].filter(Boolean) } : {}),
});
export const serviceLd = (s: Service, description: string) => ({
  "@context": "https://schema.org", "@graph": [
    { "@type": "Service", name: s.h1, serviceType: s.waName, description, url: `${SITE.url}/${s.slug}`, image: `${SITE.url}/media/${s.still}-og.jpg`, provider: { "@id": id }, areaServed: { "@type": "City", name: "Dubai" } },
    { "@type": "FAQPage", mainEntity: s.faq.map((f) => ({ "@type": "Question", name: f.h, acceptedAnswer: { "@type": "Answer", text: f.p } })) },
    { "@type": "BreadcrumbList", itemListElement: [["Home", SITE.url], [s.h1, `${SITE.url}/${s.slug}`]].map(([name, item], i) => ({ "@type": "ListItem", position: i + 1, name, item })) },
  ],
});
