"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { IfcAPI, IFCPLATE, IFCMECHANICALFASTENER, IFCFOOTING, IFCSLAB, IFCCOVERING } from "web-ifc";
import { sanitizeFreestyle, type FreestyleModel, type FreestyleSystem } from "@/lib/freestyle/schema";
import { FREESTYLE_TEMPLATES } from "@/lib/freestyle/templates";
import { FREESTYLE_BLOCKS, type BlockParams } from "@/lib/freestyle/blocks";
import { freestyleToIfc } from "@/lib/freestyle/ifc";
import { checkFreestyle } from "@/lib/freestyle/check";
import { freestyleTakeoff } from "@/lib/freestyle/takeoff";
import { freestyleProjections, type Projection2D } from "@/lib/freestyle/views";
import { COLOMBIAN_CITIES, quoteFreestyle, type ColombianCity } from "@/lib/prices/colombia";
import { calcularAiuIva } from "@/lib/prices/aiu-iva";

type View3DMode = "realista" | "estructura" | "uniones";

const MAT_STROKE: Record<string, string> = {
  guadua: "#d99b43",
  madera: "#b87333",
  acero: "#7dd3fc",
};

/** Cambia el material de todas las barras de un modelo al sistema elegido. */
function applyMaterialToModel(m: FreestyleModel, sys: FreestyleSystem): FreestyleModel {
  if (sys === "mixto") return m;
  const mat = sys === "timberframe" ? "madera" : sys === "steelframe" ? "acero" : "guadua";
  const prof =
    mat === "guadua" ? { kind: "guadua_hueca" as const, d: 0.12, t: 0.015 }
    : mat === "madera" ? { kind: "madera_rect" as const, w: 0.14, h: 0.22 }
    : { kind: "acero_i" as const, d: 0.18, b: 0.12, tw: 0.007, tf: 0.011 };
  return sanitizeFreestyle({
    ...m,
    system: sys,
    joints: [], // regenerar uniones acordes al nuevo material
    members: m.members.map((mb) => ({ ...mb, material: mat, profile: prof })),
  });
}

function InteractiveProjectionSvg({
  proj,
  onDragNode,
}: {
  proj: Projection2D;
  onDragNode: (nodeId: string, a: number, b: number) => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const pad = 0.7;
  const vbX = proj.minX - pad;
  const vbY = proj.minY - pad;
  const vbW = proj.width + pad * 2;
  const vbH = proj.height + pad * 2;
  const flipY = (y: number) => proj.minY + proj.height - (y - proj.minY);

  const clientToModel = (clientX: number, clientY: number): [number, number] | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const scale = Math.min(rect.width / vbW, rect.height / vbH);
    const offX = (rect.width - vbW * scale) / 2;
    const offY = (rect.height - vbH * scale) / 2;
    const sx = (clientX - rect.left - offX) / scale + vbX;
    const sy = (clientY - rect.top - offY) / scale + vbY;
    const modelY = proj.minY + proj.height - (sy - proj.minY);
    return [Math.round(sx * 20) / 20, Math.round(modelY * 20) / 20];
  };

  return (
    <svg
      ref={svgRef}
      viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
      className="h-full w-full select-none"
      onPointerMove={(e) => {
        if (!dragging) return;
        const pt = clientToModel(e.clientX, e.clientY);
        if (pt) onDragNode(dragging, pt[0], pt[1]);
      }}
      onPointerUp={() => setDragging(null)}
      onPointerLeave={() => setDragging(null)}
    >
      {proj.lines.map((l) => (
        <line
          key={l.id}
          x1={l.x1} y1={flipY(l.y1)}
          x2={l.x2} y2={flipY(l.y2)}
          stroke={MAT_STROKE[l.material] ?? "#94a3b8"}
          strokeWidth={Math.max(0.055, vbW * 0.0085)}
          strokeLinecap="round"
        />
      ))}
      {proj.nodes.map((n) => (
        <circle
          key={n.id}
          cx={n.x} cy={flipY(n.y)}
          r={Math.max(0.09, vbW * 0.014)}
          fill={dragging === n.id ? "#38bdf8" : n.role === "apoyo" ? "#f59e0b" : n.hasJoint ? "#34d399" : "#94a3b8"}
          stroke="#060b16"
          strokeWidth={Math.max(0.02, vbW * 0.003)}
          style={{ cursor: "grab" }}
          onPointerDown={(e) => { e.stopPropagation(); setDragging(n.id); }}
        >
          <title>{n.id} ({n.role}) — arrastra para mover</title>
        </circle>
      ))}
    </svg>
  );
}

function FreestyleIfc3D({ ifcText, viewMode }: { ifcText: string; viewMode: View3DMode }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<{
    api?: IfcAPI;
    scene?: THREE.Scene;
    root?: THREE.Group;
    cam?: THREE.PerspectiveCamera;
    ren?: THREE.WebGLRenderer;
    ctl?: any;
    mid?: number;
    meshes?: Array<{ mesh: THREE.Mesh; baseColor: THREE.Color; kind: "joint" | "surface" | "member" }>;
    rafId?: number;
  }>({});

  // Inicializar escena una sola vez (el loop RAF nunca muere al cambiar de modelo)
  useEffect(() => {
    let alive = true;
    (async () => {
      if (!boxRef.current || !canvasRef.current) return;
      const st = stateRef.current;
      if (!st.scene) {
        const scene = new THREE.Scene();
        scene.background = new THREE.Color(0x09101f);
        scene.add(new THREE.HemisphereLight(0xffffff, 0x223044, 0.8));
        const d1 = new THREE.DirectionalLight(0xffffff, 1.35); d1.position.set(15, 25, 15); scene.add(d1);
        const d2 = new THREE.DirectionalLight(0x99bbff, 0.5); d2.position.set(-15, 10, -10); scene.add(d2);
        const root = new THREE.Group();
        root.scale.set(1, 1, -1);
        scene.add(root);
        scene.add(new THREE.GridHelper(30, 30, 0x1e3a5f, 0x11203a));
        const { clientWidth: w, clientHeight: h } = boxRef.current;
        const cam = new THREE.PerspectiveCamera(45, w / Math.max(h, 1), 0.1, 500);
        cam.position.set(8, 6, 8);
        const ren = new THREE.WebGLRenderer({ canvas: canvasRef.current, antialias: true });
        ren.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        ren.setSize(w, h);
        const { OrbitControls } = await import("three/examples/jsm/controls/OrbitControls.js");
        const ctl = new OrbitControls(cam, ren.domElement);
        ctl.enableDamping = true;
        st.scene = scene; st.root = root; st.cam = cam; st.ren = ren; st.ctl = ctl;
        const ro = new ResizeObserver(() => {
          if (!boxRef.current || !st.cam || !st.ren) return;
          st.cam.aspect = boxRef.current.clientWidth / Math.max(boxRef.current.clientHeight, 1);
          st.cam.updateProjectionMatrix();
          st.ren.setSize(boxRef.current.clientWidth, boxRef.current.clientHeight);
        });
        ro.observe(boxRef.current);
        const tick = () => {
          if (!alive) return;
          st.ctl?.update();
          st.ren?.render(scene, cam);
          st.rafId = requestAnimationFrame(tick);
        };
        tick();
      }
    })();
    return () => {
      alive = false;
      if (stateRef.current.rafId) cancelAnimationFrame(stateRef.current.rafId);
    };
  }, []);

  // Cargar / recargar IFC cuando cambia ifcText
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const st = stateRef.current;
      // Esperar a que la escena exista
      for (let i = 0; i < 30 && !st.root; i++) await new Promise((r) => setTimeout(r, 50));
      if (cancelled || !st.root) return;
      if (!st.api) {
        const api = new IfcAPI();
        await api.Init((fn: string) => `/wasm/${fn}`);
        st.api = api;
      }
      if (cancelled) return;
      const api = st.api;
      const root = st.root;
      for (const c of [...root.children]) {
        root.remove(c);
        ((c as THREE.Mesh).geometry as THREE.BufferGeometry)?.dispose?.();
      }
      if (st.mid != null && st.mid >= 0) { try { api.CloseModel(st.mid); } catch {} }
      const mid = api.OpenModel(new TextEncoder().encode(ifcText), { COORDINATE_TO_ORIGIN: false });
      st.mid = mid;
      const list: Array<{ mesh: THREE.Mesh; baseColor: THREE.Color; kind: "joint" | "surface" | "member" }> = [];
      api.StreamAllMeshes(mid, (mesh: any) => {
        if (cancelled) return;
        const g0 = mesh.geometries.get(0);
        const geom = api.GetGeometry(mid, g0.geometryExpressID);
        const verts = (api as any).GetVertexArray(geom.GetVertexData(), geom.GetVertexDataSize());
        const idx = (api as any).GetIndexArray(geom.GetIndexData(), geom.GetIndexDataSize());
        const pos = new Float32Array((verts.length / 6) * 3);
        const nor = new Float32Array((verts.length / 6) * 3);
        for (let k = 0, j = 0; k < verts.length; k += 6, j += 3) {
          pos[j] = verts[k]; pos[j + 1] = verts[k + 1]; pos[j + 2] = verts[k + 2];
          nor[j] = verts[k + 3]; nor[j + 1] = verts[k + 4]; nor[j + 2] = verts[k + 5];
        }
        const bg = new THREE.BufferGeometry();
        bg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        bg.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
        bg.setIndex(new THREE.BufferAttribute(idx, 1));
        let tId = 0;
        try { tId = api.GetLineType(mid, mesh.expressID); } catch {}
        const kind: "joint" | "surface" | "member" =
          tId === IFCPLATE || tId === IFCMECHANICALFASTENER ? "joint"
          : tId === IFCSLAB || tId === IFCCOVERING ? "surface"
          : tId === IFCFOOTING ? "member"
          : "member";
        const baseColor = g0.color ? new THREE.Color(g0.color.x, g0.color.y, g0.color.z) : new THREE.Color(0xc28c4a);
        const m3 = new THREE.Mesh(bg, new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.65, metalness: 0.15, side: THREE.DoubleSide }));
        m3.matrixAutoUpdate = false;
        m3.matrix.fromArray(g0.flatTransformation);
        root.add(m3);
        list.push({ mesh: m3, baseColor, kind });
        geom.delete?.();
      });
      st.meshes = list;
      root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(root, true);
      if (!box.isEmpty() && st.cam && st.ctl) {
        const c = box.getCenter(new THREE.Vector3());
        const sz = box.getSize(new THREE.Vector3()).length() || 8;
        st.ctl.target.copy(c);
        st.cam.position.set(c.x + sz * 0.85, c.y + sz * 0.55, c.z + sz * 0.85);
        st.ctl.update();
      }
    })();
    return () => { cancelled = true; };
  }, [ifcText]);

  // Aplicar modo de vista (Realista · Estructura · Uniones & Grout)
  useEffect(() => {
    const list = stateRef.current.meshes;
    if (!list) return;
    for (const it of list) {
      if (viewMode === "realista") {
        it.mesh.visible = true;
        it.mesh.material = new THREE.MeshStandardMaterial({ color: it.baseColor, roughness: 0.65, metalness: 0.15, side: THREE.DoubleSide });
      } else if (viewMode === "estructura") {
        it.mesh.visible = it.kind !== "surface";
        it.mesh.material = new THREE.MeshStandardMaterial({ color: it.baseColor, roughness: 0.55, metalness: 0.25, side: THREE.DoubleSide });
      } else {
        // uniones: herrajes y pernos en naranja/cobre brillante, barras fantasma
        it.mesh.visible = it.kind !== "surface";
        it.mesh.material = it.kind === "joint"
          ? new THREE.MeshStandardMaterial({ color: 0xff8c2b, emissive: 0xcc5500, emissiveIntensity: 0.65, roughness: 0.3, metalness: 0.7, side: THREE.DoubleSide })
          : new THREE.MeshStandardMaterial({ color: 0x9db8cc, transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide });
      }
    }
  }, [viewMode, ifcText]);

  return (
    <div ref={boxRef} className="relative h-full w-full overflow-hidden rounded-xl bg-[#09101f]">
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}

export function FreestyleTool() {
  const [materialSys, setMaterialSys] = useState<FreestyleSystem>("guadua");
  const [selectedId, setSelectedId] = useState<string>("umbral-v");
  const [blockParams, setBlockParams] = useState<BlockParams>({ span: 8, height: 3.2, bays: 6 });
  const [model, setModel] = useState<FreestyleModel>(() => FREESTYLE_TEMPLATES[0].build());
  const [externalIfc, setExternalIfc] = useState<{ name: string; text: string } | null>(null);
  const [locked, setLocked] = useState(false);

  const [prompt, setPrompt] = useState("");
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [tab2d, setTab2d] = useState<"planta" | "frontal" | "lateral" | "uniones">("frontal");
  const [view3d, setView3d] = useState<View3DMode>("realista");
  const [city, setCity] = useState<ColombianCity>("Bogotá");
  const [overrides, setOverrides] = useState<Record<string, { qty?: number; unitCop?: number; source?: string; verified?: boolean }>>({});
  const [priceMsg, setPriceMsg] = useState<string | null>(null);

  const ifcText = useMemo(() => externalIfc?.text ?? freestyleToIfc(model), [externalIfc, model]);
  const check = useMemo(() => checkFreestyle(model), [model]);
  const takeoff = useMemo(() => freestyleTakeoff(model), [model]);
  const baseBudget = useMemo(() => quoteFreestyle(takeoff, city), [takeoff, city]);
  const budget = useMemo(() => {
    const rows = baseBudget.rows.map((r) => {
      const ov = overrides[r.item];
      const qty = ov?.qty ?? r.qty;
      const unitCop = ov?.unitCop ?? r.unitCop;
      return { ...r, qty, unitCop, subtotalCop: Math.round(qty * unitCop), source: ov?.source ?? r.source, verified: ov?.verified ?? false };
    });
    const directCop = rows.reduce((s, r) => s + r.subtotalCop, 0);
    // Única fórmula del producto (IVA 19 % sólo sobre utilidad)
    const tot = calcularAiuIva(directCop);
    return { ...baseBudget, rows, directCop: tot.costosDirectos, adminCop: tot.valorAdministracion, imprevCop: tot.valorImprevistos, utilCop: tot.valorUtilidad, ivaUtilCop: tot.valorIVA, totalCop: tot.total };
  }, [baseBudget, overrides]);
  const proj = useMemo(() => freestyleProjections(model), [model]);

  const pickPreset = (id: string, sys = materialSys, params = blockParams) => {
    setExternalIfc(null);
    setSelectedId(id);
    setLocked(false);
    const tpl = FREESTYLE_TEMPLATES.find((t) => t.id === id);
    if (tpl) {
      setModel(applyMaterialToModel(tpl.build(), sys));
      return;
    }
    const blk = FREESTYLE_BLOCKS.find((b) => b.id === id);
    if (blk) {
      setModel(applyMaterialToModel(blk.build(params), sys));
    }
  };

  const onDragNode = (nodeId: string, a: number, b: number) => {
    if (locked || tab2d === "uniones") return;
    setModel((prev) => sanitizeFreestyle({
      ...prev,
      nodes: prev.nodes.map((n) => {
        if (n.id !== nodeId) return n;
        if (tab2d === "planta") return { ...n, x: a, y: b };
        if (tab2d === "frontal") return { ...n, x: a, z: n.role === "apoyo" ? 0 : Math.max(0.5, b) };
        return { ...n, y: a, z: n.role === "apoyo" ? 0 : Math.max(0.5, b) };
      }),
    }));
  };

  const onGenerate = async (iterate: boolean) => {
    if (!prompt.trim() && !imageDataUrl) return;
    setBusy(true); setErr(null);
    try {
      const r = await fetch("/api/freestyle/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, currentModel: iterate ? model : undefined, imageDataUrl }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "Error generando modelo");
      setExternalIfc(null);
      setModel(data.model);
      setPrompt("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(false);
    }
  };

  const applyOfficialList = (items: Array<{ description: string; totalCop: number; source: string }>, label: string) => {
    let matched = 0;
    const next = { ...overrides };
    for (const r of baseBudget.rows) {
      const words = r.item.toLowerCase().split(/\s+/).filter((w) => w.length > 3);
      const hit = items.find((it) => words.some((w) => it.description.toLowerCase().includes(w)));
      if (hit) { next[r.item] = { ...next[r.item], unitCop: hit.totalCop, source: hit.source, verified: true }; matched++; }
    }
    setOverrides(next);
    setPriceMsg(`${label}: ${matched}/${baseBudget.rows.length} ítems actualizados.`);
  };

  const onSyncDatosGov = async () => {
    setPriceMsg("Consultando datos.gov.co…");
    try {
      const r = await fetch("/api/prices/official?q=concreto&limit=60");
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "Error");
      applyOfficialList(data.items ?? [], "datos.gov.co");
    } catch (e) { setPriceMsg(e instanceof Error ? e.message : "Error"); }
  };

  const onUploadPriceList = async (file: File | null) => {
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file); fd.append("sourceLabel", file.name);
    const r = await fetch("/api/prices/official", { method: "POST", body: fd });
    const data = await r.json();
    if (r.ok) applyOfficialList(data.items ?? [], file.name);
  };

  const onExportOfficialXlsx = async () => {
    const r = await fetch("/api/budgets/official-export", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectName: model.name,
        city,
        normNotes: check.findings.slice(0, 6).map((f) => `[${f.severity.toUpperCase()}] ${f.norm} — ${f.target}: ${f.metric}`),
        rows: budget.rows.map((row) => ({ category: row.category, item: row.item, unit: row.unit, qty: row.qty, unitCop: row.unitCop, source: row.source, verified: row.verified })),
      }),
    });
    if (!r.ok) return;
    const blob = await r.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${model.name.replace(/[^a-zA-Z0-9_-]+/g, "_")}_Presupuesto_5D.xlsx`;
    a.click();
  };

  const downloadIfc = () => {
    const blob = new Blob([ifcText], { type: "application/octet-stream" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${model.name.replace(/[^a-zA-Z0-9_-]+/g, "_")}.ifc`;
    a.click();
  };

  const isBlock = FREESTYLE_BLOCKS.some((b) => b.id === selectedId);

  return (
    <div className="flex h-full flex-col gap-2 overflow-hidden bg-[#060b16] p-3 text-slate-100">
      {/* BARRA GUIADA PASO A PASO: 1. Material → 2. Tipo/Cercha → 3. Medidas → 4. Fijar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0a1224] px-3 py-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-2">
          {/* Paso 1: Material */}
          <label className="flex items-center gap-1.5">
            <span className="font-bold text-emerald-300">1. Material:</span>
            <select
              value={materialSys}
              onChange={(e) => {
                const sys = e.target.value as FreestyleSystem;
                setMaterialSys(sys);
                setModel((m) => applyMaterialToModel(m, sys));
              }}
              className="rounded-lg bg-[#060b16] px-2 py-1 font-semibold text-slate-100 ring-1 ring-white/15 outline-none"
            >
              <option value="guadua">🌿 Guadua (NSR-10 G.12)</option>
              <option value="timberframe">🪵 Timberframe (Título G)</option>
              <option value="steelframe">🔩 Steelframe (Título F)</option>
            </select>
          </label>

          {/* Paso 2: Tipo / Cercha */}
          <label className="flex items-center gap-1.5">
            <span className="font-bold text-amber-300">2. Diseño / Cercha:</span>
            <select
              value={selectedId}
              onChange={(e) => pickPreset(e.target.value)}
              className="rounded-lg bg-[#060b16] px-2 py-1 font-semibold text-slate-100 ring-1 ring-white/15 outline-none"
            >
              <optgroup label="Tipologías completas">
                {FREESTYLE_TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </optgroup>
              <optgroup label="Cerchas y bloques paramétricos">
                {FREESTYLE_BLOCKS.map((b) => <option key={b.id} value={b.id}>🧩 {b.label}</option>)}
              </optgroup>
            </select>
          </label>

          {/* Paso 3: Medidas si es bloque paramétrico */}
          {isBlock && (
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-sky-300">3. Medidas:</span>
              <input type="number" step="0.5" min={3} max={18} value={blockParams.span} title="Luz (m)"
                onChange={(e) => { const p = { ...blockParams, span: Number(e.target.value) || 6 }; setBlockParams(p); pickPreset(selectedId, materialSys, p); }}
                className="w-14 rounded bg-[#060b16] px-1.5 py-0.5 font-mono text-sky-200 ring-1 ring-white/15" />
              <span className="text-slate-500">×</span>
              <input type="number" step="0.2" min={2.2} max={8} value={blockParams.height} title="Altura (m)"
                onChange={(e) => { const p = { ...blockParams, height: Number(e.target.value) || 3 }; setBlockParams(p); pickPreset(selectedId, materialSys, p); }}
                className="w-14 rounded bg-[#060b16] px-1.5 py-0.5 font-mono text-sky-200 ring-1 ring-white/15" />
            </div>
          )}

          <label className="cursor-pointer rounded-lg bg-sky-500/15 px-2.5 py-1 font-semibold text-sky-200 ring-1 ring-sky-400/30 hover:bg-sky-500/25">
            📥 .IFC
            <input type="file" accept=".ifc" className="hidden" onChange={async (e) => {
              const f = e.target.files?.[0]; if (!f) return;
              setExternalIfc({ name: f.name, text: await f.text() });
            }} />
          </label>
        </div>

        <div className="flex items-center gap-2">
          <span className={`rounded-lg px-2 py-1 text-[10.5px] font-bold ${check.status === "critico" ? "bg-rose-500/20 text-rose-300" : check.status === "revisar" ? "bg-amber-500/20 text-amber-200" : "bg-emerald-500/20 text-emerald-300"}`}>
            NSR-10: {check.summary.ok} OK · {check.summary.revisar} rev · {check.summary.critico} crit
          </span>
          <button type="button" onClick={() => setLocked((v) => !v)}
            className={`rounded-lg px-2.5 py-1 font-bold ring-1 transition ${locked ? "bg-emerald-500/25 text-emerald-200 ring-emerald-400/40" : "bg-white/[0.06] text-slate-200 ring-white/15 hover:bg-white/10"}`}>
            {locked ? "🔒 Diseño fijado" : "🔓 Fijar diseño"}
          </button>
          <button type="button" onClick={downloadIfc} className="rounded-lg bg-emerald-500/25 px-2.5 py-1 font-bold text-emerald-200 ring-1 ring-emerald-400/40 hover:bg-emerald-500/35">
            ⬇ IFC ({Math.round(ifcText.length / 1024)} KB)
          </button>
        </div>
      </div>

      {/* Área principal 2D interactivo + 3D IFC vivo */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-2 lg:grid-cols-12">
        <div className="flex min-h-0 flex-col gap-2 rounded-xl bg-[#0a1224] p-2.5 ring-1 ring-white/10 lg:col-span-5">
          <div className="flex items-center justify-between">
            <div className="flex gap-1">
              {(["planta", "frontal", "lateral", "uniones"] as const).map((k) => (
                <button key={k} type="button" onClick={() => setTab2d(k)}
                  className={`rounded-md px-2 py-1 text-[10.5px] font-semibold capitalize ${tab2d === k ? "bg-emerald-500/25 text-emerald-200" : "bg-white/[0.04] text-slate-400 hover:text-slate-200"}`}>
                  {k === "uniones" ? `Uniones & Grout (${proj.jointDetails.length})` : k}
                </button>
              ))}
            </div>
            <span className="text-[10px] text-slate-400">{locked ? "🔒 Fijado" : "✋ Arrastra nodos verdes"}</span>
          </div>

          <div className="min-h-0 flex-1 overflow-auto rounded-lg bg-[#060b16] p-2">
            {tab2d === "uniones" ? (
              <div className="space-y-2">
                {proj.jointDetails.map((jd) => (
                  <div key={jd.spec.type} className="rounded-lg bg-white/[0.04] p-2.5 text-[11px] ring-1 ring-white/10">
                    <div className="flex items-center justify-between font-bold text-emerald-300">
                      <span>{jd.spec.label}</span>
                      <span className="text-[10px] text-slate-400">{jd.spec.norm}</span>
                    </div>
                    <p className="mt-1 text-slate-300">{jd.spec.summary}</p>
                    <p className="mt-1 text-[10px] text-amber-200">
                      ×{jd.count} uniones · {jd.totalBolts} pernos{jd.totalGroutL > 0 ? ` · ${jd.totalGroutL} L grout 1:3` : ""}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <InteractiveProjectionSvg proj={proj[tab2d]} onDragNode={onDragNode} />
            )}
          </div>

          {/* 5D Costos */}
          <div className="max-h-48 overflow-auto rounded-lg bg-[#060b16] p-2 text-[10.5px]">
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1">
              <p className="font-bold text-slate-200">💰 5D Costos ({budget.rows.filter((r) => r.verified).length}/{budget.rows.length} verificados)</p>
              <div className="flex flex-wrap items-center gap-1">
                <select value={city} onChange={(e) => setCity(e.target.value as ColombianCity)} className="rounded bg-white/[0.08] px-1.5 py-0.5 text-[10px] text-emerald-200 outline-none">
                  {COLOMBIAN_CITIES.map((c) => <option key={c} value={c} className="bg-[#0a1224]">{c}</option>)}
                </select>
                <button type="button" onClick={onSyncDatosGov} className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[9.5px] font-semibold text-sky-200 hover:bg-sky-500/30">🏛️ datos.gov.co</button>
                <label className="cursor-pointer rounded bg-white/[0.08] px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-200 hover:bg-white/15">
                  📂 CSV/XLSX
                  <input type="file" accept=".csv,.xlsx" className="hidden" onChange={(e) => onUploadPriceList(e.target.files?.[0] ?? null)} />
                </label>
                <button type="button" onClick={onExportOfficialXlsx} className="rounded bg-emerald-500/25 px-1.5 py-0.5 text-[9.5px] font-bold text-emerald-200 hover:bg-emerald-500/35">📊 Excel</button>
              </div>
            </div>
            {priceMsg && <p className="mb-1 text-[9.5px] text-sky-300">{priceMsg}</p>}
            <div className="space-y-1">
              {budget.rows.map((r, i) => (
                <div key={i} className="flex items-center justify-between gap-1.5 text-slate-300" title={r.source}>
                  <span className="min-w-0 flex-1 truncate"><span className={r.verified ? "text-emerald-400" : "text-amber-400"}>{r.verified ? "✓" : "~"}</span> {r.item}</span>
                  <input type="number" step="0.1" value={r.qty} onChange={(e) => setOverrides((o) => ({ ...o, [r.item]: { ...o[r.item], qty: Math.max(0, Number(e.target.value) || 0) } }))} className="w-14 rounded bg-white/[0.06] px-1 py-0.5 text-right font-mono text-[10px] text-slate-100 outline-none" />
                  <span className="w-7 text-[9.5px] text-slate-400">{r.unit}</span>
                  <input type="number" step="500" value={r.unitCop} onChange={(e) => setOverrides((o) => ({ ...o, [r.item]: { ...o[r.item], unitCop: Math.max(0, Number(e.target.value) || 0), source: "Editado por usuario", verified: true } }))} className="w-20 rounded bg-white/[0.06] px-1 py-0.5 text-right font-mono text-[10px] text-emerald-200 outline-none" />
                </div>
              ))}
            </div>
            <div className="mt-1.5 flex items-center justify-between border-t border-white/10 pt-1 text-[11px] font-bold text-amber-200">
              <span>Total c/ AIU + IVA ({budget.city})</span>
              <span className="font-mono">${budget.totalCop.toLocaleString("es-CO")} COP</span>
            </div>
          </div>
        </div>

        {/* Visor 3D IFC vivo con selector de vistas */}
        <div className="relative min-h-0 lg:col-span-7">
          <FreestyleIfc3D ifcText={ifcText} viewMode={view3d} />
          <div className="absolute bottom-2.5 right-2.5 z-20 flex gap-1 rounded-xl bg-[#070d1a]/90 p-1.5 ring-1 ring-white/10 backdrop-blur">
            {([["realista", "🎨 Realista"], ["estructura", "🏗️ Solo Estructura"], ["uniones", "🔩 Uniones & Pernos"]] as const).map(([m, label]) => (
              <button key={m} type="button" onClick={() => setView3d(m)}
                className={`rounded-lg px-2.5 py-1 text-[10.5px] font-semibold transition ${view3d === m ? "bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/40" : "bg-white/[0.04] text-slate-300 hover:bg-white/10"}`}>
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Paso 5: Calibración con Prompt + Imagen de referencia */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[#0a1224] p-2 ring-1 ring-white/10">
        <span className="text-[10.5px] font-bold text-emerald-300">5. Calibrar:</span>
        <label className="cursor-pointer rounded-lg bg-white/[0.06] px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:bg-white/10">
          {imageDataUrl ? "🖼️ Imagen lista" : "📷 Referencia"}
          <input type="file" accept="image/*" className="hidden" onChange={(e) => {
            const f = e.target.files?.[0];
            if (!f) { setImageDataUrl(null); return; }
            const rd = new FileReader();
            rd.onload = () => setImageDataUrl(typeof rd.result === "string" ? rd.result : null);
            rd.readAsDataURL(f);
          }} />
        </label>
        <input
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !busy && onGenerate(true)}
          placeholder="Ej: 'abre las columnas en V 15°', 'sube la cumbrera 60cm', 'agrega 2 módulos más'…"
          className="min-w-[200px] flex-1 rounded-lg bg-[#060b16] px-3 py-1.5 text-[12px] text-slate-100 outline-none ring-1 ring-white/10 focus:ring-emerald-400/50"
        />
        <button type="button" disabled={busy || locked} onClick={() => onGenerate(true)}
          className="rounded-lg bg-emerald-500/25 px-3 py-1.5 text-[11px] font-bold text-emerald-200 ring-1 ring-emerald-400/40 hover:bg-emerald-500/35 disabled:opacity-50">
          {busy ? "Generando…" : "✨ Calibrar actual"}
        </button>
        <button type="button" disabled={busy || locked} onClick={() => onGenerate(false)}
          className="rounded-lg bg-sky-500/25 px-3 py-1.5 text-[11px] font-bold text-sky-200 ring-1 ring-sky-400/40 hover:bg-sky-500/35 disabled:opacity-50">
          🆕 Nuevo desde cero
        </button>
        {err && <span className="text-[11px] text-rose-400">{err}</span>}
      </div>
    </div>
  );
}
