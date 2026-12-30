import type { Metadata } from "next";
import AdminApp from "@/components/admin/AdminApp";
import { env } from "@/lib/env";
import { SETTING_DEFAULTS } from "@/lib/content";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Dashboard", robots: { index: false, follow: false } };
export default function Admin() {
  const url = env("SUPABASE_URL"), anon = env("SUPABASE_ANON_KEY");
  if (!url || !anon) return <main className="mx-auto max-w-xl p-8 pt-24"><h1 className="h2">Dashboard not connected</h1><p className="mt-5">The dashboard needs the Supabase database. Set <code>SUPABASE_URL</code>, <code>SUPABASE_ANON_KEY</code> and <code>SUPABASE_SERVICE_ROLE_KEY</code>, run the migration, then reload this page. The steps are in the README.</p></main>;
  return <AdminApp url={url} anon={anon} defaults={SETTING_DEFAULTS} />;
}
