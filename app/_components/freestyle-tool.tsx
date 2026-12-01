"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { IfcAPI } from "web-ifc";
import type { FreestyleModel } from "@/lib/freestyle/schema";
import { FREESTYLE_TEMPLATES } from "@/lib/freestyle/templates";
import { FREESTYLE_BLOCKS, type BlockParams } from "@/lib/freestyle/blocks";
import { freestyleToIfc } from "@/lib/freestyle/ifc";
import { checkFreestyle } from "@/lib/freestyle/check";
import { freestyleTakeoff } from "@/lib/freestyle/takeoff";
import { freestyleProjections, type Projection2D } from "@/lib/freestyle/views";
import { COLOMBIAN_CITIES, quoteFreestyle, type ColombianCity } from "@/lib/prices/colombia";

const MAT_STROKE: Record<string, string> = {
  guadua: "#d99b43",
  madera: "#b87333",
  acero: "#7dd3fc",
};

function ProjectionSvg({ proj }: { proj: Projection2D }) {
  const pad = 0.6;
  const vbX = proj.minX - pad;
  const vbW = proj.width + pad * 2;
  const vbH = proj.height + pad * 2;
  const flipY = (y: number) => proj.minY + proj.height - (y - proj.minY);
  return (
    <svg viewBox={`${vbX} ${proj.minY - pad} ${vbW} ${vbH}`} className="h-full w-full">
      {proj.lines.map((l) => (
        <line
          key={l.id}
          x1={l.x1} y1={flipY(l.y1)}
          x2={l.x2} y2={flipY(l.y2)}
          stroke={MAT_STROKE[l.material] ?? "#94a3b8"}
          strokeWidth={Math.max(0.05, vbW * 0.008)}
          strokeLinecap="round"
        />
      ))}
      {proj.nodes.map((n) => (
        <circle
          key={n.id}
          cx={n.x} cy={flipY(n.y)}
          r={Math.max(0.06, vbW * 0.01)}
          fill={n.role === "apoyo" ? "#f59e0b" : n.hasJoint ? "#34d399" : "#94a3b8"}
        />
      ))}
    </svg>
  );
}

function FreestyleIfc3D({ ifcText }: { ifcText: string }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<{ api?: IfcAPI; scene?: THREE.Scene; root?: THREE.Group; cam?: THREE.PerspectiveCamera; ctl?: any; mid?: number }>({});

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!boxRef.current || !canvasRef.current) return;
      const st = stateRef.current;
      if (!st.api) {
        const api = new IfcAPI();
        await api.Init((fn: string) => `/wasm/${fn}`);
        st.api = api;
      }
      if (!st.scene) {
        const scene = new THREE.Scene();
        scene.background = new THREE.Color(0x09101f);
        scene.add(new THREE.HemisphereLight(0xffffff, 0x223044, 0.75));
        const d1 = new THREE.DirectionalLight(0xffffff, 1.3); d1.position.set(15, 25, 15); scene.add(d1);
        const d2 = new THREE.DirectionalLight(0x99bbff, 0.45); d2.position.set(-15, 10, -10); scene.add(d2);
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
        st.scene = scene; st.root = root; st.cam = cam; st.ctl = ctl;
        const ro = new ResizeObserver(() => {
          if (!boxRef.current) return;
          cam.aspect = boxRef.current.clientWidth / Math.max(boxRef.current.clientHeight, 1);
          cam.updateProjectionMatrix();
          ren.setSize(boxRef.current.clientWidth, boxRef.current.clientHeight);
        });
        ro.observe(boxRef.current);
        const tick = () => { if (cancelled) return; ctl.update(); ren.render(scene, cam); requestAnimationFrame(tick); };
        tick();
      }
      const api = st.api!;
      const root = st.root!;
      for (const c of [...root.children]) { root.remove(c); ((c as THREE.Mesh).geometry as THREE.BufferGeometry)?.dispose?.(); }
      if (st.mid != null && st.mid >= 0) { try { api.CloseModel(st.mid); } catch {} }
      const mid = api.OpenModel(new TextEncoder().encode(ifcText), { COORDINATE_TO_ORIGIN: false });
      st.mid = mid;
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
        const col = g0.color ? new THREE.Color(g0.color.x, g0.color.y, g0.color.z) : new THREE.Color(0xc28c4a);
        const m3 = new THREE.Mesh(bg, new THREE.MeshStandardMaterial({ color: col, roughness: 0.65, metalness: 0.15, side: THREE.DoubleSide }));
        m3.matrixAutoUpdate = false;
        m3.matrix.fromArray(g0.flatTransformation);
        root.add(m3);
        geom.delete?.();
      });
      root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(root, true);
      if (!box.isEmpty() && st.cam && st.ctl) {
        const c = box.getCenter(new THREE.Vector3());
        const sz = box.getSize(new THREE.Vector3()).length() || 8;
        st.ctl.target.copy(c);
        st.cam.position.set(c.x + sz * 0.9, c.y + sz * 0.55, c.z + sz * 0.9);
        st.ctl.update();
      }
    })();
    return () => { cancelled = true; };
  }, [ifcText]);

  return (
    <div ref={boxRef} className="relative h-full w-full overflow-hidden rounded-xl bg-[#09101f]">
      <canvas ref={canvasRef} className="h-full w-full block" />
    </div>
  );
}

export function FreestyleTool() {
  const [model, setModel] = useState<FreestyleModel>(() => FREESTYLE_TEMPLATES[0].build());
  const [externalIfc, setExternalIfc] = useState<{ name: string; text: string } | null>(null);
  const [activeBlock, setActiveBlock] = useState<string | null>(null);
  const [blockParams, setBlockParams] = useState<BlockParams>({ span: 8, height: 3.2, bays: 6 });
  const [prompt, setPrompt] = useState("");
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [tab2d, setTab2d] = useState<"planta" | "frontal" | "lateral" | "uniones">("frontal");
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
      return {
        ...r,
        qty,
        unitCop,
        subtotalCop: Math.round(qty * unitCop),
        source: ov?.source ?? r.source,
        verified: ov?.verified ?? false,
      };
    });
    const directCop = rows.reduce((s, r) => s + r.subtotalCop, 0);
    const adminCop = Math.round(directCop * 0.10);
    const imprevCop = Math.round(directCop * 0.03);
    const utilCop = Math.round(directCop * 0.10);
    const ivaUtilCop = Math.round(utilCop * 0.19);
    return { ...baseBudget, rows, directCop, adminCop, imprevCop, utilCop, ivaUtilCop, totalCop: directCop + adminCop + imprevCop + utilCop + ivaUtilCop };
  }, [baseBudget, overrides]);
  const proj = useMemo(() => freestyleProjections(model), [model]);

  const applyOfficialList = (items: Array<{ description: string; totalCop: number; source: string }>, label: string) => {
    let matched = 0;
    const next = { ...overrides };
    for (const r of baseBudget.rows) {
      const words = r.item.toLowerCase().split(/\s+/).filter((w) => w.length > 3);
      const hit = items.find((it) => {
        const d = it.description.toLowerCase();
        return words.some((w) => d.includes(w));
      });
      if (hit) {
        next[r.item] = { ...next[r.item], unitCop: hit.totalCop, source: hit.source, verified: true };
        matched++;
      }
    }
    setOverrides(next);
    setPriceMsg(`${label}: ${matched}/${baseBudget.rows.length} ítems actualizados con fuente verificada.`);
  };

  const onSyncDatosGov = async () => {
    setPriceMsg("Consultando datos.gov.co (ae7u-y7m2)…");
    try {
      const r = await fetch("/api/prices/official?q=concreto&limit=60");
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "Error consultando datos.gov.co");
      applyOfficialList(data.items ?? [], "datos.gov.co");
    } catch (e) {
      setPriceMsg(e instanceof Error ? e.message : "Error consultando datos.gov.co");
    }
  };

  const onUploadPriceList = async (file: File | null) => {
    if (!file) return;
    setPriceMsg(`Importando ${file.name}…`);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("sourceLabel", file.name);
      const r = await fetch("/api/prices/official", { method: "POST", body: fd });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "Error importando archivo");
      applyOfficialList(data.items ?? [], file.name);
    } catch (e) {
      setPriceMsg(e instanceof Error ? e.message : "Error importando");
    }
  };

  const onExportOfficialXlsx = async () => {
    const r = await fetch("/api/budgets/official-export", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectName: model.name,
        city,
        normNotes: check.findings.slice(0, 6).map((f) => `[${f.severity.toUpperCase()}] ${f.norm} — ${f.target}: ${f.metric}`),
        rows: budget.rows.map((row) => ({
          category: row.category,
          item: row.item,
          unit: row.unit,
          qty: row.qty,
          unitCop: row.unitCop,
          source: row.source,
          verified: row.verified,
        })),
      }),
    });
    if (!r.ok) return;
    const blob = await r.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${model.name.replace(/[^a-zA-Z0-9_-]+/g, "_")}_Presupuesto_5D.xlsx`;
    a.click();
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
      setModel(data.model);
      setPrompt("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(false);
    }
  };

  const onPickImage = (file: File | null) => {
    if (!file) { setImageDataUrl(null); return; }
    const reader = new FileReader();
    reader.onload = () => setImageDataUrl(typeof reader.result === "string" ? reader.result : null);
    reader.readAsDataURL(file);
  };

  const downloadIfc = () => {
    const blob = new Blob([ifcText], { type: "application/octet-stream" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${model.name.replace(/[^a-zA-Z0-9_-]+/g, "_")}.ifc`;
    a.click();
  };

  return (
    <div className="flex h-full flex-col gap-2 overflow-hidden bg-[#060b16] p-3 text-slate-100">
      {/* Barra de plantillas + bloques paramétricos + importar .IFC externo */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {FREESTYLE_TEMPLATES.map((t) => (
            <button
              key={t.id} type="button" onClick={() => { setExternalIfc(null); setActiveBlock(null); setModel(t.build()); }}
              className="rounded-lg bg-white/[0.05] px-2.5 py-1 text-[11px] font-semibold text-slate-200 ring-1 ring-white/10 hover:bg-emerald-500/20"
            >
              {t.label} <span className="ml-1 text-[9.5px] text-emerald-300">· {t.badge}</span>
            </button>
          ))}
          {FREESTYLE_BLOCKS.map((b) => (
            <button
              key={b.id} type="button"
              onClick={() => {
                setExternalIfc(null);
                setActiveBlock(b.id);
                setBlockParams(b.defaults);
                setModel(b.build(b.defaults));
              }}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ring-1 transition ${activeBlock === b.id ? "bg-amber-500/25 text-amber-200 ring-amber-400/40" : "bg-amber-500/10 text-amber-200/90 ring-amber-400/20 hover:bg-amber-500/20"}`}
            >
              🧩 {b.label}
            </button>
          ))}
          <label className="cursor-pointer rounded-lg bg-sky-500/15 px-2.5 py-1 text-[11px] font-semibold text-sky-200 ring-1 ring-sky-400/30 hover:bg-sky-500/25">
            📥 Importar .IFC
            <input
              type="file"
              accept=".ifc"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const text = await file.text();
                setExternalIfc({ name: file.name, text });
              }}
            />
          </label>
        </div>
        <div className="flex items-center gap-2">
          {externalIfc && (
            <span className="rounded-lg bg-sky-500/20 px-2 py-1 text-[10.5px] font-bold text-sky-200">
              IFC externo: {externalIfc.name}
            </span>
          )}
          <span className={`rounded-lg px-2 py-1 text-[10.5px] font-bold ${check.status === "critico" ? "bg-rose-500/20 text-rose-300" : check.status === "revisar" ? "bg-amber-500/20 text-amber-200" : "bg-emerald-500/20 text-emerald-300"}`}>
            NSR-10: {check.summary.ok} OK · {check.summary.revisar} rev · {check.summary.critico} crit
          </span>
          <button type="button" onClick={downloadIfc} className="rounded-lg bg-emerald-500/25 px-3 py-1 text-[11px] font-bold text-emerald-200 ring-1 ring-emerald-400/40 hover:bg-emerald-500/35">
            ⬇ Descargar IFC ({Math.round(ifcText.length / 1024)} KB)
          </button>
        </div>
      </div>

      {/* Controles paramétricos en vivo cuando hay un bloque activo */}
      {activeBlock && (() => {
        const blk = FREESTYLE_BLOCKS.find((b) => b.id === activeBlock);
        if (!blk) return null;
        const update = (patch: Partial<BlockParams>) => {
          const next = { ...blockParams, ...patch };
          setBlockParams(next);
          setModel(blk.build(next));
        };
        return (
          <div className="flex flex-wrap items-center gap-4 rounded-xl bg-amber-500/[0.07] px-3 py-1.5 text-[11px] ring-1 ring-amber-400/25">
            <span className="font-bold text-amber-200">🧩 {blk.label} paramétrico:</span>
            <label className="flex items-center gap-1.5 text-slate-300">
              Luz (m):
              <input type="number" step="0.5" min={3} max={18} value={blockParams.span} onChange={(e) => update({ span: Number(e.target.value) || 6 })} className="w-16 rounded bg-[#060b16] px-1.5 py-0.5 font-mono text-amber-200 ring-1 ring-white/10" />
            </label>
            <label className="flex items-center gap-1.5 text-slate-300">
              Altura (m):
              <input type="number" step="0.2" min={2.2} max={8} value={blockParams.height} onChange={(e) => update({ height: Number(e.target.value) || 3 })} className="w-16 rounded bg-[#060b16] px-1.5 py-0.5 font-mono text-amber-200 ring-1 ring-white/10" />
            </label>
            <label className="flex items-center gap-1.5 text-slate-300">
              Módulos:
              <input type="number" step="1" min={2} max={12} value={blockParams.bays} onChange={(e) => update({ bays: Number(e.target.value) || 4 })} className="w-14 rounded bg-[#060b16] px-1.5 py-0.5 font-mono text-amber-200 ring-1 ring-white/10" />
            </label>
          </div>
        );
      })()}

      {/* Área principal 2D + 3D */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-2 lg:grid-cols-12">
        {/* Panel 2D + Uniones + Takeoff */}
        <div className="flex min-h-0 flex-col gap-2 rounded-xl bg-[#0a1224] p-2.5 ring-1 ring-white/10 lg:col-span-5">
          <div className="flex items-center justify-between">
            <div className="flex gap-1">
              {(["planta", "frontal", "lateral", "uniones"] as const).map((k) => (
                <button key={k} type="button" onClick={() => setTab2d(k)}
                  className={`rounded-md px-2 py-1 text-[10.5px] font-semibold capitalize ${tab2d === k ? "bg-emerald-500/25 text-emerald-200" : "bg-white/[0.04] text-slate-400 hover:text-slate-200"}`}>
                  {k === "uniones" ? `Uniones (${proj.jointDetails.length})` : k}
                </button>
              ))}
            </div>
            <span className="text-[10px] text-slate-400">{model.members.length} barras · {model.joints.length} uniones</span>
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
                      ×{jd.count} uniones · {jd.totalBolts} pernos{jd.totalGroutL > 0 ? ` · ${jd.totalGroutL} L grout` : ""}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <ProjectionSvg proj={proj[tab2d]} />
            )}
          </div>

          {/* Takeoff + Presupuesto 5D editable + fuentes oficiales + export Excel */}
          <div className="max-h-52 overflow-auto rounded-lg bg-[#060b16] p-2 text-[10.5px]">
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
              <p className="font-bold text-slate-200">
                💰 5D Costos ({budget.rows.filter((r) => r.verified).length}/{budget.rows.length} verificados)
              </p>
              <div className="flex flex-wrap items-center gap-1">
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value as ColombianCity)}
                  className="rounded bg-white/[0.08] px-1.5 py-0.5 text-[10px] text-emerald-200 outline-none"
                >
                  {COLOMBIAN_CITIES.map((c) => <option key={c} value={c} className="bg-[#0a1224]">{c}</option>)}
                </select>
                <button type="button" onClick={onSyncDatosGov} className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[9.5px] font-semibold text-sky-200 hover:bg-sky-500/30">
                  🏛️ datos.gov.co
                </button>
                <label className="cursor-pointer rounded bg-white/[0.08] px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-200 hover:bg-white/15">
                  📂 CSV/XLSX
                  <input type="file" accept=".csv,.xlsx" className="hidden" onChange={(e) => onUploadPriceList(e.target.files?.[0] ?? null)} />
                </label>
                <button type="button" onClick={onExportOfficialXlsx} className="rounded bg-emerald-500/25 px-1.5 py-0.5 text-[9.5px] font-bold text-emerald-200 hover:bg-emerald-500/35">
                  📊 Excel Oficial
                </button>
              </div>
            </div>
            {priceMsg && <p className="mb-1 text-[9.5px] text-sky-300">{priceMsg}</p>}
            <div className="space-y-1">
              {budget.rows.map((r, i) => (
                <div key={i} className="flex items-center justify-between gap-1.5 text-slate-300" title={r.source}>
                  <span className="min-w-0 flex-1 truncate">
                    <span className={r.verified ? "text-emerald-400" : "text-amber-400"}>{r.verified ? "✓" : "~"}</span> {r.item}
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    value={r.qty}
                    onChange={(e) => setOverrides((o) => ({ ...o, [r.item]: { ...o[r.item], qty: Math.max(0, Number(e.target.value) || 0) } }))}
                    className="w-14 rounded bg-white/[0.06] px-1 py-0.5 text-right font-mono text-[10px] text-slate-100 outline-none"
                  />
                  <span className="w-7 text-[9.5px] text-slate-400">{r.unit}</span>
                  <input
                    type="number"
                    step="500"
                    value={r.unitCop}
                    onChange={(e) => setOverrides((o) => ({ ...o, [r.item]: { ...o[r.item], unitCop: Math.max(0, Number(e.target.value) || 0), source: "Editado por usuario", verified: true } }))}
                    className="w-20 rounded bg-white/[0.06] px-1 py-0.5 text-right font-mono text-[10px] text-emerald-200 outline-none"
                  />
                </div>
              ))}
            </div>
            <div className="mt-1.5 flex items-center justify-between border-t border-white/10 pt-1 text-[11px] font-bold text-amber-200">
              <span>Total c/ AIU + IVA ({budget.city})</span>
              <span className="font-mono">${budget.totalCop.toLocaleString("es-CO")} COP</span>
            </div>
          </div>
        </div>

        {/* Visor 3D IFC vivo */}
        <div className="min-h-0 lg:col-span-7">
          <FreestyleIfc3D ifcText={ifcText} />
        </div>
      </div>

      {/* Prompt + Imagen de referencia */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[#0a1224] p-2 ring-1 ring-white/10">
        <label className="cursor-pointer rounded-lg bg-white/[0.06] px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:bg-white/10">
          {imageDataUrl ? "🖼️ Imagen lista" : "📷 Referencia"}
          <input type="file" accept="image/*" className="hidden" onChange={(e) => onPickImage(e.target.files?.[0] ?? null)} />
        </label>
        <input
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !busy && onGenerate(true)}
          placeholder="Ej: Umbral 8x4m en guadua con columnas en V, o 'abre las columnas 15° y pasa a steelframe'…"
          className="min-w-[220px] flex-1 rounded-lg bg-[#060b16] px-3 py-1.5 text-[12px] text-slate-100 outline-none ring-1 ring-white/10 focus:ring-emerald-400/50"
        />
        <button type="button" disabled={busy} onClick={() => onGenerate(true)}
          className="rounded-lg bg-emerald-500/25 px-3 py-1.5 text-[11px] font-bold text-emerald-200 ring-1 ring-emerald-400/40 hover:bg-emerald-500/35 disabled:opacity-50">
          {busy ? "Generando…" : "✨ Editar actual"}
        </button>
        <button type="button" disabled={busy} onClick={() => onGenerate(false)}
          className="rounded-lg bg-sky-500/25 px-3 py-1.5 text-[11px] font-bold text-sky-200 ring-1 ring-sky-400/40 hover:bg-sky-500/35 disabled:opacity-50">
          🆕 Nuevo desde cero
        </button>
        {err && <span className="text-[11px] text-rose-400">{err}</span>}
      </div>
    </div>
  );
}
