"use client";

/**
 * 📏 MEDIR CON LA CÁMARA — realidad aumentada en el navegador (sin app).
 *
 * Se abre la cámara, se apoya un aro en el piso y se toca la pantalla en los
 * dos extremos del muro: la distancia sale en metros, sin flexómetro. Usa la
 * prueba de impacto de WebXR (ARCore en Android); cuando el teléfono trae
 * profundidad, el navegador la usa para apoyar mejor el aro. Donde no se
 * puede (iPhone, teléfonos sin ARCore) la pantalla dice la verdad.
 */

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { checkArSupport, distanceM, isSaneWallLength, arSupportMessage, type ArSupport } from "@/lib/design/ar-support";

type ArSession = XRSession & { requestHitTestSource?: (o: { space: XRReferenceSpace }) => Promise<{ cancel?: () => void }> };
type XRCam = THREE.PerspectiveCamera & { updateProjectionMatrix: () => void };

export function ArMeasure({ onDistance, onClose }: {
  /** Largo medido, en metros. */
  onDistance: (meters: number) => void;
  onClose: () => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [support, setSupport] = useState<ArSupport | null>(null);
  const [picked, setPicked] = useState(0);
  const [meters, setMeters] = useState<number | null>(null);
  const [live, setLive] = useState(0);
  const endRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    let disposed = false;
    let renderer: THREE.WebGLRenderer | null = null;
    let session: ArSession | null = null;
    let hitSource: { cancel?: () => void } | null = null;

    (async () => {
      const s = await checkArSupport();
      if (disposed) return;
      setSupport(s);
      if (!s.ok) return;
      try {
        const host = hostRef.current;
        if (!host) return;
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.setSize(window.innerWidth, window.innerHeight);
        renderer.xr.enabled = true;
        host.prepend(renderer.domElement);

        const scene = new THREE.Scene();
        const cam = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.01, 60) as XRCam;
        // aro que se apoya en el piso
        const reticle = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.085, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x34d399 }));
        (reticle as unknown as { matrixAutoUpdate: boolean }).matrixAutoUpdate = false;
        reticle.visible = false;
        scene.add(reticle);
        const dot = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 12), new THREE.MeshBasicMaterial({ color: 0xfbbf24 }));
        const dot2 = dot.clone();
        dot.visible = dot2.visible = false;
        scene.add(dot, dot2);
        const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0xfbbf24 }));
        line.visible = false;
        scene.add(line);

        session = (await navigator.xr!.requestSession("immersive-ar", {
          requiredFeatures: ["hit-test"],
          // profundidad y suelo: si el teléfono los tiene, el aro se apoya mejor
          optionalFeatures: ["dom-overlay", "depth-sensing", "local-floor"],
          domOverlay: { root: host },
        })) as unknown as ArSession;
        if (!session) return;
        renderer.xr.setReferenceSpaceType("local");
        await renderer.xr.setSession(session);
        let refSpace: XRReferenceSpace | null = null;
        try { refSpace = await session.requestReferenceSpace("local"); } catch { refSpace = null; }
        try {
          const viewer = await session.requestReferenceSpace("viewer");
          hitSource = (await session.requestHitTestSource?.({ space: viewer })) ?? null;
        } catch { hitSource = null; }
        const p1 = new THREE.Vector3(), p2 = new THREE.Vector3(), cur = new THREE.Vector3();
        let has1 = false;
        let lastLive = -1;
        const place = (m: THREE.Matrix4, v: THREE.Vector3) => v.setFromMatrixPosition(m);
        session.addEventListener("select", () => {
          if (!reticle.visible) return;
          if (!has1) {
            place(reticle.matrix, p1); dot.position.copy(p1); dot.visible = true; has1 = true;
            setPicked(1); setMeters(null);
          } else {
            place(reticle.matrix, p2); dot2.position.copy(p2); dot2.visible = true;
            const m = distanceM(p1, p2);
            setMeters(isSaneWallLength(m) ? m : -1);
          }
        });
        endRef.current = () => { dot.visible = dot2.visible = line.visible = false; has1 = false; setPicked(0); setMeters(null); setLive(0); };
        session.addEventListener("end", () => { if (!disposed) onClose(); });

        renderer.setAnimationLoop((_t, frame) => {
          if (!frame || !refSpace) return;
          const hits = hitSource ? frame.getHitTestResults(hitSource as XRHitTestSource) : [];
          const pose = hits[0]?.getPose(refSpace);
          if (pose) {
            reticle.visible = true;
            reticle.matrix.fromArray(pose.transform.matrix);
            place(reticle.matrix, cur);
            if (has1) {
              line.visible = true;
              line.geometry.setFromPoints([p1, cur]);
              // la cifra en vivo se refresca de a saltos: no hay que redibujar el aviso 60 veces por segundo
              const d = Math.round(p1.distanceTo(cur) * 50) / 50;
              if (d !== lastLive) { lastLive = d; setLive(d); }
            }
          } else reticle.visible = false;
          renderer!.render(scene, cam);
        });
      } catch {
        if (!disposed) setSupport({ ok: false, reason: "unknown" });
      }
    })();
    return () => {
      disposed = true;
      hitSource?.cancel?.();
      try { void session?.end(); } catch { /* */ }
      renderer?.setAnimationLoop(null);
      renderer?.dispose();
      renderer?.domElement?.remove();
    };
  }, [onClose]);

  const ready = support?.ok === true;

  return (
    <div ref={hostRef} className="fixed inset-0 z-[80] flex flex-col bg-black text-white">
      {support && !support.ok && (
        <div className="m-auto max-w-sm rounded-2xl border border-white/15 bg-[#09101f] p-5 text-center">
          <p className="text-2xl">📷</p>
          <p className="mt-2 text-sm font-bold">No se puede medir con la cámara aquí</p>
          <p className="mt-2 text-xs leading-relaxed text-slate-300">{arSupportMessage(support)}</p>
          <button type="button" onClick={onClose} className="mt-4 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950">Volver y anotar a mano</button>
        </div>
      )}
      {!support && <p className="m-auto text-xs text-slate-300">Comprobando el teléfono…</p>}
      {ready && (
        <>
          <div className="pointer-events-none bg-black/55 px-4 py-3 text-center text-xs leading-relaxed">
            {meters == null
              ? picked === 0 ? "Apoya el aro verde en un extremo del muro y toca la pantalla." : "Ahora el otro extremo. Toca la pantalla."
              : meters < 0 ? "Esa medida no parece un muro (quedó fuera de rango). Repite." : `📏 Largo medido: ${meters.toFixed(2).replace(".", ",")} m`}
            {picked === 1 && meters == null && <span className="ml-2 font-mono text-amber-300">→ {live.toFixed(2).replace(".", ",")} m</span>}
          </div>
          <div className="mt-auto flex justify-center gap-2 p-4">
            {picked > 0 && (
              <button type="button" onClick={() => endRef.current?.()} className="rounded-xl bg-white/15 px-4 py-3 text-sm font-bold ring-1 ring-white/25">↺ Repetir</button>
            )}
            {meters != null && meters > 0 && (
              <button type="button" onClick={() => onDistance(meters)} className="rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-slate-950">✓ Usar {meters.toFixed(2).replace(".", ",")} m</button>
            )}
            <button type="button" onClick={onClose} className="rounded-xl bg-white/15 px-4 py-3 text-sm font-bold ring-1 ring-white/25">✕ Salir</button>
          </div>
        </>
      )}
    </div>
  );
}
