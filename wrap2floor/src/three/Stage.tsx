"use client";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { fitFov, loadRoom, trimRooms, type FinishSpec, type Room } from "./engine";

/** Mutable state written by scroll / pointer handlers and read once per frame, without React re-renders. */
export type Drive = { scene: string; next?: string; t: number; sweep: number; pool?: boolean; mode: "path" | "look"; yaw: number; pitch: number; slide?: number; finish?: FinishSpec | null; /** named still camera, used by scripts/stills.mjs */ cam?: string };
const damp = THREE.MathUtils.damp;

function Rig({ drive, onReady, snap }: { drive: React.RefObject<Drive>; onReady: (id: string) => void; snap?: boolean }) {
  const { scene, camera, size } = useThree(), cur = useRef<Room | null>(null), curId = useRef(""), wanted = useRef(""), cb = useRef(onReady);
  const path = useRef<{ key: string; fn: ReturnType<Room["curve"]> } | null>(null), st = useRef({ t: 0, sweep: 0, yaw: 0, pitch: 0, slide: 0, look: 0, px: 0, py: 0 }), ptr = useRef({ x: 0, y: 0 });
  const pos = useRef(new THREE.Vector3()), aim = useRef(new THREE.Vector3()), fin = useRef<FinishSpec | null | undefined>(undefined), dead = useRef(false);
  useEffect(() => { cb.current = onReady; }, [onReady]);
  useEffect(() => {
    dead.current = false;
    const mv = (e: PointerEvent) => { if (e.pointerType === "mouse") ptr.current = { x: e.clientX / innerWidth - 0.5, y: e.clientY / innerHeight - 0.5 }; };
    addEventListener("pointermove", mv, { passive: true });
    return () => { dead.current = true; removeEventListener("pointermove", mv); if (cur.current) scene.remove(cur.current.root); };
  }, [scene]);
  useFrame((state, dtRaw) => {
    const d = drive.current, dt = Math.min(dtRaw, 0.1), s = st.current;
    if (d.scene !== wanted.current) {
      const id = (wanted.current = d.scene);
      if (id !== curId.current) loadRoom(id).then((r) => {
        if (dead.current || wanted.current !== id) return;
        if (cur.current) scene.remove(cur.current.root);
        cur.current = r; curId.current = id; path.current = null; fin.current = undefined;
        scene.add(r.root); scene.environment = r.env;
        s.t = drive.current.t; s.sweep = drive.current.sweep; s.slide = 0;
        cb.current(id);
        const n = drive.current.next;
        if (n) loadRoom(n).then(() => trimRooms([id, n])).catch(() => {});
      }).catch((e) => { console.warn("3D room failed to load", e); if (wanted.current === id) curId.current = ""; });
    }
    const r = cur.current;
    if (!r) return;
    if (curId.current !== d.scene) return; // hold the last frame; the page covers the change with the still image
    const k = snap ? 1000 : 5;
    s.t = damp(s.t, d.t, k, dt); s.sweep = damp(s.sweep, d.sweep, k * 1.4, dt); s.yaw = damp(s.yaw, d.yaw, 9, dt); s.pitch = damp(s.pitch, d.pitch, 9, dt); s.look = damp(s.look, d.mode === "look" ? 1 : 0, 5, dt); s.slide = damp(s.slide, d.slide ?? 0, snap ? 1000 : 3, dt); s.px = damp(s.px, ptr.current.x, 3, dt); s.py = damp(s.py, ptr.current.y, 3, dt);
    if (Math.abs(s.sweep - d.sweep) < 0.0005) s.sweep = d.sweep;
    if (d.finish !== fin.current) { fin.current = d.finish; void r.setFinish(d.finish ?? null); }
    r.uniforms.sweep.value = s.sweep; r.uniforms.time.value = state.clock.elapsedTime;
    for (const o of r.slide) { const x = r.data.slide * s.slide * 0.92; if (o.position.x !== x) o.position.x = x; }
    const key = `${curId.current}${d.pool ? "p" : ""}`;
    if (path.current?.key !== key) path.current = { key, fn: r.curve(d.pool) };
    const f = path.current.fn(s.t, pos.current, aim.current), cam = camera as THREE.PerspectiveCamera, e = r.data.eye, still = d.cam ? r.data.cams[d.cam] : null;
    if (still) { cam.position.fromArray(still.p); cam.lookAt(...(still.t as [number, number, number])); cam.fov = fitFov(still.f, size.width / size.height); cam.updateProjectionMatrix(); return; }
    // blend from the filmed path to standing in the middle of the room
    pos.current.x += (e[0] - pos.current.x) * s.look; pos.current.y += (e[1] - pos.current.y) * s.look; pos.current.z += (e[2] - pos.current.z) * s.look;
    if (s.look > 0.002) { const base = Math.PI, a = base + s.yaw; aim.current.lerp(new THREE.Vector3(pos.current.x + Math.sin(a) * Math.cos(s.pitch) * 5, pos.current.y + Math.sin(s.pitch) * 5, pos.current.z + Math.cos(a) * Math.cos(s.pitch) * 5), s.look); }
    else { aim.current.x += s.px * 0.35; aim.current.y -= s.py * 0.2; }
    cam.position.copy(pos.current); cam.lookAt(aim.current);
    const v = fitFov(THREE.MathUtils.lerp(f, 78, s.look), size.width / size.height);
    if (Math.abs(cam.fov - v) > 0.01) { cam.fov = v; cam.updateProjectionMatrix(); }
  });
  return null;
}
/** Lowers resolution when the device cannot hold ~40 fps, and raises it back once if there is headroom. */
function Adaptive({ max }: { max: number }) {
  const set = useThree((s) => s.setDpr), a = useRef({ n: 0, t: 0, dpr: max, warm: 0 });
  useFrame((_, dt) => {
    const s = a.current;
    if (dt > 0.25) return; // tab switch or asset upload
    if ((s.warm += dt) < 1.5) return;
    s.n++; s.t += dt;
    if (s.t < 1.2) return;
    const fps = s.n / s.t; s.n = s.t = 0;
    if (fps < 40 && s.dpr > 0.75) { s.dpr = Math.max(0.75, s.dpr * 0.8); set(s.dpr); s.warm = 0; }
  });
  return null;
}
export default function Stage({ drive, onReady, active = true, snap, label }: { drive: React.RefObject<Drive>; onReady: (id: string) => void; active?: boolean; snap?: boolean; label: string }) {
  const [max] = useState(() => (snap ? devicePixelRatio : Math.min(devicePixelRatio, matchMedia("(max-width: 800px)").matches ? 1.5 : 1.75)));
  return (
    <Canvas role="img" aria-label={label} frameloop={active ? "always" : "never"} dpr={max} camera={{ fov: 50, near: 0.05, far: 140 }}
      gl={{ antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: !!snap }} onCreated={({ gl }) => { gl.toneMapping = THREE.AgXToneMapping; gl.toneMappingExposure = 1; gl.setClearColor("#151313"); }}>
      <Rig drive={drive} onReady={onReady} snap={snap} />
      {!snap && <Adaptive max={max} />}
    </Canvas>
  );
}
