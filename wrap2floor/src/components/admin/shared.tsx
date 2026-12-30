"use client";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createContext, useContext } from "react";
export type Ctx = { db: SupabaseClient; role: "admin" | "staff"; email: string; api: (path: string, body?: unknown) => Promise<Record<string, unknown>>; say: (m: string, bad?: boolean) => void; publish: () => Promise<void> };
export const AdminCtx = createContext<Ctx>(null!);
export const useAdmin = () => useContext(AdminCtx);
export const when = (s: string) => new Date(s).toLocaleString("en-GB", { timeZone: "Asia/Dubai", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export function F({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) { return <label className="block"><span className="mb-1.5 block text-[15px] font-medium">{label}</span>{children}{hint && <span className="mt-1 block text-sm text-ash">{hint}</span>}</label>; }
export function Check({ label, ...p }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) { return <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="size-5 shrink-0 accent-gold" {...p} />{label}</label>; }
