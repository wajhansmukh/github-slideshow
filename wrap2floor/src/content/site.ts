export const SITE = {
  name: "WRAP2FLOOR",
  url: (process.env.NEXT_PUBLIC_SITE_URL || "https://wrap2floor.ae").replace(/\/$/, ""),
  phoneDisplay: "+971 55 397 8628",
  phone: "+971553978628",
  wa: "971553978628",
  city: "Dubai",
};
export const waLink = (text?: string) => `https://wa.me/${SITE.wa}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
export const waFor = (service: string) => waLink(`Hello WRAP2FLOOR, I am interested in ${service}. I would like to get a quotation.`);
