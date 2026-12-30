"use client";
import { useEffect, useRef, useState } from "react";
import { uploadPhoto } from "@/lib/client";
export type Photo = { id: number; url: string; token?: string; error?: string };
export function usePhotos(max = 6) {
  const [photos, set] = useState<Photo[]>([]), n = useRef(0), live = useRef<Photo[]>([]);
  useEffect(() => { live.current = photos; }, [photos]);
  useEffect(() => () => live.current.forEach((p) => URL.revokeObjectURL(p.url)), []);
  const add = (files: FileList | null) => {
    for (const f of [...(files ?? [])].slice(0, max - photos.length)) {
      const id = ++n.current;
      set((p) => [...p, { id, url: URL.createObjectURL(f) }]);
      uploadPhoto(f).then((token) => set((p) => p.map((x) => (x.id === id ? { ...x, token } : x))), (e: Error) => set((p) => p.map((x) => (x.id === id ? { ...x, error: e.message } : x))));
    }
  };
  return { photos, add, remove: (id: number) => set((p) => p.filter((x) => x.id !== id)), clear: () => set([]), busy: photos.some((p) => !p.token && !p.error), tokens: photos.flatMap((p) => (p.token ? [p.token] : [])) };
}
export function Thumbs({ photos, remove }: { photos: Photo[]; remove: (id: number) => void }) {
  if (!photos.length) return null;
  return <ul className="mt-3 flex flex-wrap gap-3" aria-live="polite">{photos.map((p, i) => <li key={p.id} className="w-20 text-xs">
    <span className="relative block size-20 overflow-hidden bg-stone">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={p.url} alt={`Photo ${i + 1}`} className={`h-full w-full object-cover ${p.token ? "" : "opacity-45"}`} />
      <button type="button" onClick={() => remove(p.id)} aria-label={`Remove photo ${i + 1}`} className="absolute right-0 top-0 grid size-8 place-items-center bg-ink text-white">×</button></span>
    <span className={p.error ? "text-[#a4262c]" : ""}>{p.error ?? (p.token ? "Added" : "Uploading")}</span></li>)}</ul>;
}
