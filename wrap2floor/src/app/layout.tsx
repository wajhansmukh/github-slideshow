import type { Metadata, Viewport } from "next";
import { Hanken_Grotesk, Marcellus } from "next/font/google";
import { SITE } from "@/content/site";
import "./globals.css";
const display = Marcellus({ weight: "400", subsets: ["latin"], variable: "--font-marcellus" });
const sans = Hanken_Grotesk({ subsets: ["latin"], variable: "--font-hanken" });
export const metadata: Metadata = {
  metadataBase: new URL(SITE.url), title: { default: "Villa Renovation & Vinyl Wrapping Dubai | WRAP2FLOOR", template: "%s | WRAP2FLOOR" }, applicationName: SITE.name, icons: { icon: "/icon.svg" }, formatDetection: { telephone: false },
  verification: process.env.GOOGLE_SITE_VERIFICATION ? { google: process.env.GOOGLE_SITE_VERIFICATION } : undefined,
};
export const viewport: Viewport = { themeColor: "#0f0d0c", width: "device-width", initialScale: 1, viewportFit: "cover" };
export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="en-AE" className={`${display.variable} ${sans.variable}`}><body>{children}</body></html>;
}
