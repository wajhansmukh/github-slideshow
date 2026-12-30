"use client";
import { useEffect, useRef, useState } from "react";
/** Looping clip: loads and plays only while on screen, with a visible pause control. */
export default function Reel({ src, poster, label, demo = true, className = "aspect-[8/5]" }: { src: string; poster?: string; label: string; demo?: boolean; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null), user = useRef<boolean | null>(null), [on, setOn] = useState(false);
  useEffect(() => {
    const v = ref.current!, calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const io = new IntersectionObserver(([e]) => { if (!e.isIntersecting) v.pause(); else if (user.current ?? !calm) v.play().catch(() => {}); }, { threshold: 0.35 });
    io.observe(v);
    return () => io.disconnect();
  }, []);
  return (
    <div className={`relative overflow-hidden bg-ink ${className}`}>
      <video ref={ref} src={src} poster={poster} muted loop playsInline preload="none" aria-label={label} onPlay={() => setOn(true)} onPause={() => setOn(false)} className="h-full w-full object-cover" />
      {demo && <span className="demo right-3 top-3">3D demonstration</span>}
      <button type="button" aria-label={`${on ? "Pause" : "Play"}: ${label}`} onClick={() => { const v = ref.current!; user.current = v.paused; if (v.paused) void v.play(); else v.pause(); }} className="glass absolute bottom-3 left-3 grid size-11 place-items-center rounded-full"><svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">{on ? <path d="M2 1h3.500v12H2zM8.500 1H12v12H8.500z" /> : <path d="M3 1l10 6-10 6z" />}</svg></button>
    </div>
  );
}
