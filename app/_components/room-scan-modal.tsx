"use client";

/**
 * 📐 LEVANTAMIENTO RÁPIDO DEL ESPACIO (paso 2 de Costos).
 *
 * Se camina el espacio muro por muro y se anota largo y alto — a mano o
 * midiéndolo con la cámara donde el teléfono lo deja (ArMeasure). Mientras
 * tanto el espacio aparece en 3D con sus áreas reales, se puede "entrar" a
 * escala 1:1, se descarga como modelo 3D y se manda al presupuesto.
 */

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { scanAreas, scanPolygon, scanIsClosed, scanToBudgetLines, scanToObj, type RoomScan, type ScanWall, type ScanOpening, type Pt } from "@/lib/design/room-scan";
import { paintedTex } from "@/lib/design/render-scene";
import { ArMeasure } from "./ar-measure";

let seq = 0;
const uid = (p: string) => `${p}${Date.now().toString(36)}${++seq}`;
const newWall = (length = 3): ScanWall => ({ id: uid("w"), length, height: 2.5, turn: 90, openings: [] });
const num = (v: number) => (Number.isFinite(v) ? v.toString().replace(".", ",") : "0");
const QUICK = [0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.4, 3.0, 3.6, 4.2, 5.0];
const TURNS: Array<[number, string]> = [[90, "Giro izq. 90°"], [-90, "Giro der. 90°"], [45, "Giro izq. 45°"], [-45, "Giro der. 45°"], [135, "Giro izq. 135°"], [-135, "Giro der. 135°"]];

/** Da vuelta los triángulos si la cara no mira hacia donde debe (no depende del sentido del recorrido). */
function faceToward(geo: THREE.BufferGeometry, want: THREE.Vector3) {
  geo.computeVertexNormals();
  if (new THREE.Vector3().fromBufferAttribute(geo.getAttribute("normal"), 0).dot(want) >= 0) return;
  const ix = geo.getIndex();
  if (!ix) return;
  for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i + 1); ix.setX(i + 1, ix.getX(i + 2)); ix.setX(i + 2, a); }
  geo.computeVertexNormals();
}

/** Piso, techo y muros del espacio, con coordenadas de textura en metros. */
function buildRoom(scan: RoomScan): THREE.Group {
  const g = new THREE.Group();
  const poly = scanPolygon(scan);
  const hMax = Math.max(...scan.walls.map((w) => w.height), 0);
  if (poly.length < 4) return g;
  // centro del espacio: hacia él miran las caras de los muros, y desde la esquina inicial se lo mira en diagonal
  const cx = poly.slice(0, -1).reduce((a, p) => a + p.x, 0) / (poly.length - 1);
  const cy = poly.slice(0, -1).reduce((a, p) => a + p.y, 0) / (poly.length - 1);
  const inside = new THREE.Vector3(cx, 0, cy);
  g.userData = { start: poly[0], center: { x: cx, y: cy } };

  const shape = new THREE.Shape(poly.slice(0, -1).map((p) => new THREE.Vector2(p.x, p.y)));
  // techo (cara hacia abajo) y piso (cara hacia arriba) solo se ven desde adentro: desde afuera el espacio se mira como una maqueta
  const plate = (y: number, tex: "loseta" | "estuco", color: number) => {
    const geo = new THREE.ShapeGeometry(shape);
    // coordenadas de textura = metros del piso (se toman antes de acostar la placa)
    const pos = geo.getAttribute("position") as THREE.BufferAttribute;
    geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(pos.array as Float32Array), 2));
    geo.rotateX(Math.PI / 2); // el plano de la figura queda horizontal: figura y → mundo z
    faceToward(geo, new THREE.Vector3(0, y > 0 ? -1 : 1, 0));
    geo.translate(0, y, 0);
    const t = paintedTex(tex, 1);
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, map: t.map, bumpMap: t.bump, bumpScale: 0.2, roughness: 0.85 }));
    m.receiveShadow = true;
    return m;
  };
  g.add(plate(0, "loseta", 0xd9d4c8), plate(hMax, "estuco", 0xf4f1ea));

  const tw = paintedTex("estuco", 1);
  // muros de una sola cara (la de adentro): los que quedan entre la cámara y el espacio no lo tapan
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xf2eee6, map: tw.map, bumpMap: tw.bump, bumpScale: 0.1, roughness: 0.92, side: THREE.FrontSide });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x7a5533, roughness: 0.7 });
  const winMat = new THREE.MeshStandardMaterial({ color: 0xbfe0ee, roughness: 0.08, transparent: true, opacity: 0.5 });
  const gap = Math.hypot(poly[poly.length - 1].x, poly[poly.length - 1].y);
  const segs: Array<{ p: Pt; q: Pt; h: number; openings: ScanOpening[] }> = scan.walls.map((w, i) => ({ p: poly[i], q: poly[i + 1], h: w.height, openings: w.openings }));
  if (gap >= 0.02) segs.push({ p: poly[poly.length - 1], q: poly[0], h: scan.walls[scan.walls.length - 1].height, openings: [] });

  for (const s of segs) {
    const len = Math.hypot(s.q.x - s.p.x, s.q.y - s.p.y);
    if (len < 1e-4) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array([s.p.x, 0, s.p.y, s.q.x, 0, s.q.y, s.q.x, s.h, s.q.y, s.p.x, s.h, s.p.y]), 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array([0, 0, len, 0, len, s.h, 0, s.h]), 2));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    faceToward(geo, inside.clone().sub(new THREE.Vector3((s.p.x + s.q.x) / 2, 0, (s.p.y + s.q.y) / 2)));
    const m = new THREE.Mesh(geo, wallMat);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    // vanos: marco saliente sobre el muro, repartidos a lo largo
    const dx = (s.q.x - s.p.x) / len, dy = (s.q.y - s.p.y) / len;
    s.openings.forEach((o, k) => {
      const off = (len / (s.openings.length + 1)) * (k + 1);
      const oh = Math.min(o.height, s.h);
      const box = new THREE.Mesh(new THREE.BoxGeometry(Math.min(o.width, Math.max(len - 0.1, 0.2)), oh, 0.12), o.kind === "puerta" ? doorMat : winMat);
      box.position.set(s.p.x + dx * off, oh / 2 + (o.kind === "ventana" ? 0.9 : 0), s.p.y + dy * off);
      box.rotation.y = -Math.atan2(dy, dx);
      box.castShadow = true;
      g.add(box);
    });
  }
  return g;
}

type ScanApi = { rebuild: (s: RoomScan) => void; frame: (inside: boolean) => void };
type OrbitCtl = { update: () => void; target: THREE.Vector3; dispose: () => void };

export function RoomScanModal({ open, onClose, onApply }: {
  open: boolean;
  onClose: () => void;
  /** Recibe SOLO los renglones de este levantamiento: la pantalla los suma a los demás pasos. */
  onApply: (budgetLines: string) => void;
}) {
  const [scan, setScan] = useState<RoomScan>({ name: "Espacio", walls: [newWall(3), newWall(4), newWall(3), newWall(4)] });
  const [inside, setInside] = useState(false);
  const [arFor, setArFor] = useState<string | null>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<ScanApi | null>(null);
  const latest = useRef({ scan, inside });
  latest.current = { scan, inside };

  const areas = scan.walls.length >= 3 ? scanAreas(scan) : null;
  const closed = scanIsClosed(scan);

  // la escena se crea UNA vez por apertura; el espacio se reconstruye aparte
  useEffect(() => {
    if (!open) return;
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let controls: OrbitCtl | null = null;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1324);
    const cam = new THREE.PerspectiveCamera(55, 1, 0.05, 200);
    scene.add(new THREE.HemisphereLight(0xdfeaff, 0x3a3327, 1.15));
    const sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
    sun.position.set(6, 12, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    scene.add(sun, new THREE.AmbientLight(0xffffff, 0.25));
    let root: THREE.Group | null = null;
    const frame = (ins: boolean) => {
      if (!root) return;
      const box = new THREE.Box3().setFromObject(root);
      const c = box.getCenter(new THREE.Vector3());
      if (ins) {
        // de pie en la primera esquina del recorrido, mirando el espacio en diagonal: ojos a 1,60 m
        const { start, center } = root.userData as { start: Pt; center: Pt };
        const eye = new THREE.Vector3(start.x, 1.6, start.y).lerp(new THREE.Vector3(center.x, 1.6, center.y), 0.12);
        const at = new THREE.Vector3(center.x, 1.2, center.y);
        cam.fov = 72;
        cam.position.copy(eye);
        cam.lookAt(at);
        if (controls) { controls.target.copy(at); controls.update(); cam.position.copy(eye); cam.lookAt(at); }
      } else {
        cam.fov = 55;
        // a la distancia justa para que quepa el espacio entero en el encuadre (el lado corto del lienzo manda)
        const r = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 2);
        const half = Math.min(cam.fov / 2, (Math.atan(Math.tan((cam.fov * Math.PI) / 360) * cam.aspect) * 180) / Math.PI);
        const d = (r / Math.sin((half * Math.PI) / 180)) * 1.06;
        cam.position.set(c.x + d * 0.62, c.y + d * 0.55, c.z + d * 0.62);
        cam.updateProjectionMatrix();
        cam.lookAt(c.x, 0.9, c.z);
      }
      const ctl = controls;
      if (ctl) { ctl.target.copy(ins ? new THREE.Vector3(c.x, 1.45, c.z - 1) : new THREE.Vector3(c.x, 0.9, c.z)); ctl.update(); }
    };
    (async () => {
      const { OrbitControls } = await import("three/examples/jsm/controls/OrbitControls.js");
      if (disposed) return;
      const renderer = new THREE.WebGLRenderer({ antialias: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.domElement.style.touchAction = "none";
      host.appendChild(renderer.domElement);
      const ctl = new OrbitControls(cam, renderer.domElement) as unknown as OrbitCtl;
      controls = ctl;
      ctl.target.set(0, 1, 0);
      const resize = () => {
        const w = host.clientWidth || 320, h = host.clientHeight || 260;
        renderer.setSize(w, h, false);
        cam.aspect = w / h;
        cam.updateProjectionMatrix();
      };
      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(host);
      renderer.setAnimationLoop(() => renderer.render(scene, cam));
      apiRef.current = {
        rebuild: (s) => {
          if (root) { scene.remove(root); root.traverse((o) => (o as THREE.Mesh).geometry?.dispose?.()); }
          root = buildRoom(s);
          scene.add(root);
          frame(latest.current.inside);
        },
        frame,
      };
      apiRef.current.rebuild(latest.current.scan);
    })();
    return () => {
      disposed = true;
      apiRef.current = null;
      controls?.dispose();
      root?.traverse((o) => (o as THREE.Mesh).geometry?.dispose?.());
      host.querySelector("canvas")?.remove();
    };
  }, [open]);

  useEffect(() => { apiRef.current?.rebuild(scan); }, [scan, open]);
  useEffect(() => { apiRef.current?.frame(inside); }, [inside, open]);

  if (!open) return null;

  const patchWall = (id: string, fn: (w: ScanWall) => ScanWall) => setScan((s) => ({ ...s, walls: s.walls.map((w) => (w.id === id ? fn(w) : w)) }));

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-[#050b14] sm:items-center sm:justify-center sm:bg-black/75 sm:p-4">
      <div className="flex h-full w-full max-w-3xl flex-col overflow-hidden bg-[#050b14] rounded-none sm:rounded-2xl sm:border sm:border-white/15">
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <div>
            <h3 className="text-sm font-bold text-white">📐 Paso 2 · Levantamiento rápido del espacio</h3>
            <p className="text-[11px] text-slate-400">Camina el espacio muro por muro y anota largo y alto. Lo que salga aquí <strong className="text-emerald-300">se suma</strong> al oficio del paso 1.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg bg-white/10 px-2.5 py-1 text-xs font-bold text-slate-300 hover:bg-white/20 hover:text-white">✕</button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3 sm:flex-row">
          <section className="flex h-[36vh] min-h-[210px] flex-col gap-2 sm:h-auto sm:w-1/2 sm:flex-1">
            <div ref={hostRef} className="relative min-h-0 flex-1 overflow-hidden rounded-xl border border-white/10" />
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setInside((v) => !v)} className={`rounded-lg px-3 py-1.5 text-xs font-bold ring-1 ${inside ? "bg-emerald-500/30 text-emerald-100 ring-emerald-400/60" : "bg-white/10 text-white ring-white/15"}`}>
                {inside ? "👁 Salir del espacio" : "👁 Entrar al espacio (1:1)"}
              </button>
              <button type="button" onClick={() => apiRef.current?.frame(inside)} className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-bold text-white ring-1 ring-white/15">↺ Reencuadrar</button>
            </div>
            <p className="text-[11px] text-slate-400">Arrastra para girar. Pellizca o usa la rueda para acercar.</p>
          </section>

          <section className="flex flex-col gap-2 sm:w-1/2">
            <input value={scan.name} onChange={(e) => setScan((s) => ({ ...s, name: e.target.value }))} className="w-full rounded-lg border border-white/10 bg-[#0d162a] px-3 py-2 text-sm font-bold text-white" placeholder="Nombre del espacio" aria-label="Nombre del espacio" />
            {scan.walls.length >= 3 && !closed && areas && (
              <p className="rounded-lg bg-amber-500/15 px-3 py-2 text-[11px] text-amber-200 ring-1 ring-amber-400/40">
                ⚠️ El recorrido no cierra: falta un muro de <strong>{num(areas.missingWallM)} m</strong>. Revísalo en sitio o ajusta una medida.
              </p>
            )}
            <ol className="flex flex-col gap-2">
              {scan.walls.map((w, i) => (
                <li key={w.id} className="rounded-xl border border-white/10 bg-[#0a1120] p-2.5">
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sky-500/25 text-[11px] font-bold text-sky-200">{i + 1}</span>
                    <label className="flex flex-1 items-center gap-1 text-[11px] text-slate-300">
                      Largo
                      <input type="number" inputMode="decimal" step={0.01} min={0.1} value={w.length} onChange={(e) => patchWall(w.id, (x) => ({ ...x, length: Math.max(0.1, Number(e.target.value) || 0.1) }))} className="w-16 rounded bg-white/[0.05] px-1.5 py-1 text-right text-sm font-bold text-white" />
                      m
                    </label>
                    <label className="flex items-center gap-1 text-[11px] text-slate-300">
                      Alto
                      <input type="number" inputMode="decimal" step={0.05} min={0.5} value={w.height} onChange={(e) => patchWall(w.id, (x) => ({ ...x, height: Math.max(0.5, Number(e.target.value) || 0.5) }))} className="w-14 rounded bg-white/[0.05] px-1.5 py-1 text-right text-sm font-bold text-white" />
                      m
                    </label>
                    <button type="button" onClick={() => setArFor(w.id)} title="Medir este muro con la cámara" className="shrink-0 rounded-md bg-emerald-500/20 px-2 py-1 text-[10.5px] font-bold text-emerald-200 ring-1 ring-emerald-400/40">📷 medir</button>
                    <button type="button" onClick={() => setScan((s) => ({ ...s, walls: s.walls.filter((x) => x.id !== w.id) }))} title="Quitar este muro" className="shrink-0 text-slate-500 hover:text-rose-400">✕</button>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {QUICK.map((q) => (
                      <button key={q} type="button" onClick={() => patchWall(w.id, (x) => ({ ...x, length: q }))} className={`rounded-md px-2 py-0.5 text-[10.5px] font-semibold ${Math.abs(w.length - q) < 0.001 ? "bg-sky-500/40 text-white ring-1 ring-sky-400/70" : "bg-white/[0.05] text-slate-300 hover:bg-white/10"}`}>{num(q)}</button>
                    ))}
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    {i < scan.walls.length - 1 && (
                      <select value={w.turn ?? 90} onChange={(e) => patchWall(w.id, (x) => ({ ...x, turn: Number(e.target.value) }))} aria-label={`Giro después del muro ${i + 1}`} className="rounded bg-[#0d162a] px-1.5 py-1 text-[11px] text-white">
                        {TURNS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                      </select>
                    )}
                    <button type="button" onClick={() => patchWall(w.id, (x) => ({ ...x, openings: [...x.openings, { id: uid("o"), kind: "puerta", width: 0.8, height: 2.1 }] }))} className="rounded-md bg-amber-500/20 px-2 py-1 text-[10.5px] font-semibold text-amber-200 ring-1 ring-amber-400/40">＋ Puerta</button>
                    <button type="button" onClick={() => patchWall(w.id, (x) => ({ ...x, openings: [...x.openings, { id: uid("o"), kind: "ventana", width: 1.2, height: 1.1 }] }))} className="rounded-md bg-sky-500/20 px-2 py-1 text-[10.5px] font-semibold text-sky-200 ring-1 ring-sky-400/40">＋ Ventana</button>
                  </div>
                  {w.openings.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {w.openings.map((o) => (
                        <span key={o.id} className="flex items-center gap-1 rounded-md bg-white/[0.05] px-1.5 py-0.5 text-[10.5px] text-slate-300">
                          {o.kind === "puerta" ? "🚪" : "🪟"} {num(o.width)} × {num(o.height)} m
                          <button type="button" onClick={() => patchWall(w.id, (x) => ({ ...x, openings: x.openings.filter((y) => y.id !== o.id) }))} className="text-slate-500 hover:text-rose-400">✕</button>
                        </span>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ol>
            <button type="button" onClick={() => setScan((s) => ({ ...s, walls: [...s.walls, newWall()] }))} className="rounded-xl border border-dashed border-emerald-400/50 bg-emerald-500/10 px-3 py-2.5 text-sm font-bold text-emerald-200 hover:bg-emerald-500/20">＋ Muro siguiente</button>
            <button type="button" onClick={() => setScan({ name: scan.name, walls: [] })} className="self-start text-[11px] text-slate-500 hover:text-rose-300">Empezar de cero</button>
            <p className="text-[11px] text-slate-500">Camina en un solo sentido y anota cada muro en orden. En una esquina que gira hacia el otro lado cambia el giro.</p>
          </section>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#09101f] px-4 py-3">
          <div className="text-[11px] text-slate-300">
            {areas ? (
              <span>
                <strong className="text-white">{scan.name}</strong> · piso <strong className="text-emerald-300">{num(areas.floorM2)} m²</strong> · muro neto <strong className="text-emerald-300">{num(areas.wallNetM2)} m²</strong> · perímetro {num(areas.perimeterM)} m
              </span>
            ) : "Agrega al menos 3 muros para calcular áreas."}
          </div>
          <div className="flex gap-2">
            <button type="button" disabled={!areas} onClick={() => {
              const a = document.createElement("a");
              a.href = URL.createObjectURL(new Blob([scanToObj(scan)], { type: "text/plain" }));
              a.download = `${scan.name.trim().replace(/[^\w\-]+/g, "-") || "espacio"}.obj`;
              a.click();
              setTimeout(() => URL.revokeObjectURL(a.href), 5000);
            }} className="rounded-lg bg-white/10 px-3 py-2 text-xs font-bold text-white ring-1 ring-white/15 hover:bg-white/20 disabled:opacity-40">⬇ Modelo 3D</button>
            <button type="button" disabled={!areas} onClick={() => { onApply(scanToBudgetLines(scan)); onClose(); }} className="rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-4 py-2 text-xs font-bold text-slate-950 shadow-lg hover:brightness-110 disabled:opacity-40">
              Usar en el presupuesto →
            </button>
          </div>
        </div>
      </div>
      {arFor && (
        <ArMeasure
          onClose={() => setArFor(null)}
          onDistance={(m) => { patchWall(arFor, (x) => ({ ...x, length: m })); setArFor(null); }}
        />
      )}
    </div>
  );
}
