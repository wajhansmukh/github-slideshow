"use client";
import { domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
/** Content is visible in the server HTML; it only slides, so nothing is hidden if scripts fail. */
export default function Reveal({ children, delay = 0, className }: { children: React.ReactNode; delay?: number; className?: string }) {
  const still = useReducedMotion();
  return <LazyMotion features={domAnimation} strict><m.div className={className} initial={still ? false : { y: 34 }} whileInView={{ y: 0 }} viewport={{ once: true, margin: "0px 0px -8% 0px" }} transition={{ duration: 0.9, delay, ease: [0.2, 0.7, 0.2, 1] }}>{children}</m.div></LazyMotion>;
}
