import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

/** Rooms are lit offline by a path tracer. At runtime each surface blends between its "before" and "after"
 *  material and light map along a moving front, so one draw of the room holds both states. No live shadows. */
type Spec = { c: string; t: string | null; s: number; r: number; m: number; e: number; o: number };
type Key = { p: number[]; t: number[]; f: number };
export type SceneData = { id: string; range: number; eye: number[]; slide: number; path: Key[]; pathPool: Key[]; cams: Record<string, Key>; mats: Record<string, { b: Spec; a: Spec }> };
export type FinishSpec = { t?: string; c: string; s: number; r: number };
type U = Record<string, THREE.IUniform>;
export type Room = { data: SceneData; root: THREE.Group; env: THREE.Texture; uniforms: { sweep: THREE.IUniform<number>; time: THREE.IUniform<number> }; bounds: [number, number]; slide: THREE.Object3D[]; setFinish: (f: FinishSpec | null) => Promise<void>; curve: (pool?: boolean) => (t: number, pos: THREE.Vector3, aim: THREE.Vector3) => number };

const texLoader = new THREE.TextureLoader();
const textures = new Map<string, Promise<THREE.Texture>>();
let blank: THREE.DataTexture | null = null;
const white = () => { if (!blank) { blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); blank.colorSpace = THREE.SRGBColorSpace; blank.needsUpdate = true; } return blank; };
function finish(name: string | null | undefined): Promise<THREE.Texture> {
  if (!name) return Promise.resolve(white());
  let p = textures.get(name);
  if (!p) {
    p = texLoader.loadAsync(`/textures/${name}.webp`).then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.flipY = false; return t; });
    p.catch(() => textures.delete(name));
    textures.set(name, p);
  }
  return p;
}
async function light(url: string) {
  const t = await texLoader.loadAsync(url);
  t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
  return t;
}
const linear = (hex: string) => new THREE.Color(`#${hex}`);

function material(name: string, group: string, spec: { b: Spec; a: Spec }, tb: THREE.Texture, ta: THREE.Texture, shared: U) {
  const { b, a } = spec, set = group.slice(-1), sky = group.startsWith("sky"), leaf = group.startsWith("leaf");
  const own: U = {
    tB: { value: tb }, tA: { value: ta }, cB: { value: linear(b.c) }, cA: { value: linear(a.c) },
    pB: { value: new THREE.Vector4(b.r, b.m, b.e, 1 / b.s) }, pA: { value: new THREE.Vector4(a.r, a.m, a.e, 1 / a.s) }, texE: { value: new THREE.Vector2(b.t && b.e ? 1 : 0, a.t && a.e ? 1 : 0) },
  };
  const m = new THREE.MeshStandardMaterial({ side: leaf || name === "curtain" ? THREE.DoubleSide : THREE.FrontSide, transparent: a.o < 1, opacity: a.o, envMapIntensity: 1 });
  m.name = name;
  m.userData.own = own;
  const water = name === "water";
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, own, shared);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\n#ifndef USE_UV1\nattribute vec2 uv1;\n#endif\nvarying vec2 wU; varying vec2 wL; varying vec3 wP;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nwU = uv; wL = uv1; wP = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>
varying vec2 wU; varying vec2 wL; varying vec3 wP;
uniform sampler2D tB, tA, lB, lA; uniform vec3 cB, cA; uniform vec4 pB, pA; uniform vec2 texE; uniform float uSweep, uRange, uTime, uFloor; uniform vec2 uBounds;
float wM = 0.0; float wEdge = 0.0; float wGlow = 0.0; vec4 wPar; vec3 wLight = vec3(0.0);
vec3 lm(sampler2D t) { return pow(texture2D(t, wL).rgb, vec3(2.2)) * uRange; }`)
      .replace("#include <map_fragment>", `
float front = mix(uBounds.x - 0.6, uBounds.y + 0.6, uSweep);
float along = wP.x + wP.y * 0.28 + sin(wP.y * 2.1 + wP.z * 1.3) * 0.12;
wM = smoothstep(-0.05, 0.05, front - along);
wEdge = (uSweep > 0.001 && uSweep < 0.999) ? exp(-abs(front - along) * 26.0) : 0.0;
${set === "A" ? "if (wM < 0.5) discard;" : set === "B" ? "if (wM > 0.5) discard;" : ""}
vec2 uA = wU * pA.w; ${water ? "uA += vec2(sin(uTime * 0.35 + wP.z * 0.9), cos(uTime * 0.3 + wP.x * 0.8)) * 0.035;" : ""}
vec3 kB = texture2D(tB, wU * pB.w).rgb * cB, kA = texture2D(tA, uA).rgb * cA;
diffuseColor.rgb = mix(kB, kA, wM);
wPar = mix(pB, pA, wM); wGlow = wPar.z;`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = wPar.x;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = wPar.y;")
      .replace("#include <emissivemap_fragment>", `totalEmissiveRadiance = diffuseColor.rgb * wGlow + vec3(1.0, 0.74, 0.36) * wEdge * 1.6;
diffuseColor.rgb *= 1.0 - mix(texE.x, texE.y, wM);`)
      .replace("#include <lights_fragment_maps>", `#include <lights_fragment_maps>
${sky ? "wLight = vec3(0.0); radiance = vec3(0.0);" : leaf ? "wLight = mix(vec3(0.42), vec3(0.62, 0.58, 0.5), wM) * (0.55 + 0.45 * abs(geometryNormal.y)); radiance *= 0.25;" : "wLight = max(mix(lm(lB), lm(lA), wM), vec3(1.0, 0.86, 0.7) * uFloor); radiance *= clamp(dot(wLight, vec3(0.4)) * 1.5 + 0.08, 0.0, 1.0);"}
irradiance = wLight * PI;`)
      // a gentle contrast curve on top of AgX, to match the look of the offline renders
      .replace("#include <colorspace_fragment>", "#include <colorspace_fragment>\ngl_FragColor.rgb = mix(gl_FragColor.rgb, smoothstep(vec3(0.0), vec3(1.0), gl_FragColor.rgb), 0.5);\ngl_FragColor.rgb = max(vec3(0.0), mix(vec3(dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114))), gl_FragColor.rgb, 1.14));");
  };
  m.customProgramCacheKey = () => `w2f-${set}-${sky}-${leaf}-${water}`;
  return m;
}

function pathFn(keys: Key[]) {
  const v = (a: number[]) => new THREE.Vector3(...(a as [number, number, number]));
  const P = new THREE.CatmullRomCurve3(keys.map((k) => v(k.p)), false, "centripetal"), T = new THREE.CatmullRomCurve3(keys.map((k) => v(k.t)), false, "centripetal");
  return (t: number, pos: THREE.Vector3, aim: THREE.Vector3) => { const x = THREE.MathUtils.clamp(t, 0, 1); P.getPoint(x, pos); T.getPoint(x, aim); const i = Math.min(keys.length - 2, Math.floor(x * (keys.length - 1))), f = x * (keys.length - 1) - i; return THREE.MathUtils.lerp(keys[i].f, keys[i + 1].f, f); };
}

const rooms = new Map<string, Promise<Room>>();
const MAX = 4;
export function loadRoom(id: string): Promise<Room> {
  const hit = rooms.get(id);
  if (hit) { rooms.delete(id); rooms.set(id, hit); return hit; }
  const p = build(id);
  rooms.set(id, p);
  p.catch(() => rooms.delete(id));
  return p;
}
/** Frees the least recently used rooms; never the ones in `keep`. */
export function trimRooms(keep: string[]) {
  for (const id of [...rooms.keys()]) {
    if (rooms.size <= MAX) return;
    if (keep.includes(id)) continue;
    const p = rooms.get(id)!; rooms.delete(id);
    p.then((r) => { r.env.dispose(); r.root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }); (r.root.userData.maps as THREE.Texture[]).forEach((t) => t.dispose()); }).catch(() => {});
  }
}
async function build(id: string): Promise<Room> {
  const base = `/scenes/${id}`, loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const [data, gltf, lB, lA, env] = await Promise.all([fetch(`${base}.json`).then((r) => { if (!r.ok) throw new Error(`${id}: ${r.status}`); return r.json() as Promise<SceneData>; }), loader.loadAsync(`${base}.glb`), light(`${base}-b.webp`), light(`${base}-a.webp`), texLoader.loadAsync(`${base}-env.webp`)]);
  env.mapping = THREE.EquirectangularReflectionMapping; env.colorSpace = THREE.SRGBColorSpace;
  const sweep = { value: 0 }, time = { value: 0 }, bounds: [number, number] = [-3, 3];
  const shared: U = { lB: { value: lB }, lA: { value: lA }, uSweep: sweep, uTime: time, uRange: { value: data.range }, uFloor: { value: data.id === "wardrobe" ? 0.42 : 0.03 }, uBounds: { value: new THREE.Vector2() } };
  const mats = new Map<string, Promise<THREE.MeshStandardMaterial>>(), jobs: Promise<void>[] = [], slide: THREE.Object3D[] = [], box = new THREE.Box3();
  const wrapMats: THREE.MeshStandardMaterial[] = [];
  gltf.scene.updateMatrixWorld(true);
  for (const node of [...gltf.scene.children]) {
    const group = node.name;
    if (group.startsWith("slide")) { const holder = new THREE.Group(); gltf.scene.add(holder); holder.attach(node); slide.push(holder); }
    if (group.startsWith("main")) box.expandByObject(node);
    node.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const name = (mesh.material as THREE.Material).name.replace(/^X_/, "").split(".")[0], spec = data.mats[name];
      if (!spec) return;
      const key = `${group}/${name}`;
      let m = mats.get(key);
      if (!m) { m = Promise.all([finish(spec.b.t), finish(spec.a.t)]).then(([tb, ta]) => { const x = material(name, group, spec, tb, ta, shared); if (name === "wrap") wrapMats.push(x); return x; }); mats.set(key, m); }
      jobs.push(m.then((x) => { mesh.material = x; }));
      mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    });
  }
  await Promise.all(jobs);
  if (id === "villa") { bounds[0] = -11; bounds[1] = 15; } else { bounds[0] = box.min.x; bounds[1] = box.max.x + 0.8; }
  (shared.uBounds.value as THREE.Vector2).set(bounds[0], bounds[1]);
  gltf.scene.userData.maps = [lB, lA];
  let want = 0;
  return {
    data, root: gltf.scene, env, uniforms: { sweep, time }, bounds, slide,
    curve: (pool) => pathFn(pool && data.pathPool.length ? data.pathPool : data.path),
    async setFinish(f) {
      const turn = ++want, d = data.mats.wrap?.a;
      if (!d) return;
      const n = f ?? { t: d.t ?? undefined, c: d.c, s: d.s, r: d.r }, t = await finish(n.t);
      if (turn !== want) return;
      for (const m of wrapMats) { const o = m.userData.own as U; o.tA.value = t; o.cA.value = linear(n.c); (o.pA.value as THREE.Vector4).set(n.r, 0, 0, 1 / n.s); }
    },
  };
}
/** The scenes store a horizontal angle for a 16:10 frame. Narrow screens see less width but never a fisheye. */
export const fitFov = (h: number, aspect: number) => {
  const half = Math.tan((h * Math.PI) / 360), v = Math.atan(half / Math.max(aspect, 1.25)) * 2 * (180 / Math.PI);
  return aspect >= 1.25 ? v : Math.min(72, v * (1 + (1.25 - aspect) * 0.42));
};
export function canRender3D() {
  if (typeof window === "undefined" || matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (c?.saveData || /2g/.test(c?.effectiveType ?? "")) return false;
  try { const x = document.createElement("canvas").getContext("webgl2"); if (!x) return false; x.getExtension("WEBGL_lose_context")?.loseContext(); return true; } catch { return false; }
}
