"use client";

import { useRef, useState } from "react";
import type { BlueprintResult } from "@/lib/blueprint/reader";
import { formatCOP } from "@/lib/prices";
import { LiveBuildStage } from "./live-build-stage";
import { PlanMapCanvas } from "./plan-map-canvas";
import { type PlanMap, type PlanSpace } from "@/lib/plan-map";

const TRADES = [
  "Electricidad (acometidas, cable, puntos, tableros)",
  "Plomería / Hidrosanitario (tubería, desagües, aparatos)",
  "Mampostería / Obra Negra (ladrillo, bloque, pañete)",
  "Hierro / Armadura / Flejes (varillas, estribos, zapatas)",
  "Obra Blanca / Pintura / Estuco / Enchape",
  "Carpintería (puertas, clósets, muebles de cocina)",
  "Obra Total / Construcción Completa",
];

const MAX_SHEETS = 6;

/** Foto o pantallazo → JPEG data URL (2000 px: las cotas y letras pequeñas necesitan resolución). */
const fileToDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("No se pudo abrir la imagen."));
    reader.onload = () => {
      const im = new Image();
      im.onerror = () => reject(new Error("El archivo no es una imagen."));
      im.onload = () => {
        const sc = Math.min(1, 2000 / Math.max(im.width, im.height));
        const c = document.createElement("canvas");
        c.width = Math.round(im.width * sc);
        c.height = Math.round(im.height * sc);
        c.getContext("2d")?.drawImage(im, 0, 0, c.width, c.height);
        resolve(c.toDataURL("image/jpeg", 0.88));
      };
      im.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });

/** Copia más liviana de una imagen (para guardarla con el presupuesto y verla en el celular). */
const shrink = (src: string, max: number) =>
  new Promise<string>((resolve, reject) => {
    const im = new Image();
    im.onerror = () => reject(new Error("No se pudo reducir el plano."));
    im.onload = () => {
      const sc = Math.min(1, max / Math.max(im.width, im.height));
      const c = document.createElement("canvas");
      c.width = Math.round(im.width * sc);
      c.height = Math.round(im.height * sc);
      c.getContext("2d")?.drawImage(im, 0, 0, c.width, c.height);
      resolve(c.toDataURL("image/jpeg", 0.72));
    };
    im.src = src;
  });

export function BlueprintReaderModal({
  open,
  onClose,
  defaultTrade,
  onApplyToBudget,
}: {
  open: boolean;
  onClose: () => void;
  defaultTrade?: string;
  onApplyToBudget: (promptText: string, plano?: PlanMap | null) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [images, setImages] = useState<string[]>([]);
  const [trade, setTrade] = useState(defaultTrade || TRADES[0]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BlueprintResult | null>(null);
  /** 📍 espacios del plano, editables por el usuario (la IA los ubica aproximados) */
  const [spaces, setSpaces] = useState<PlanSpace[]>([]);
  const [picked, setPicked] = useState<number | null>(null);

  if (!open) return null;

  const handleFiles = async (files: FileList | null) => {
    setError(null);
    for (const file of Array.from(files ?? []).slice(0, MAX_SHEETS - images.length)) {
      try {
        const url = await fileToDataUrl(file);
        setImages((prev) => [...prev, url]);
      } catch (e) {
        setError(e instanceof Error ? e.message : "No se pudo cargar la imagen.");
      }
    }
    if (fileRef.current) fileRef.current.value = "";
  };

  const analyze = async () => {
    if (images.length === 0) { setError("Sube primero la foto o captura del plano."); return; }
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/budgets/read-blueprint", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ images, trade }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo leer el plano");
      const r = data as BlueprintResult;
      setResult(r);
      setSpaces(Array.isArray(r.espacios) ? r.espacios : []);
      setPicked(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error inesperado");
    } finally {
      setLoading(false);
    }
  };

  /** El plano que viaja con el presupuesto: una copia liviana de la lámina (900 px) + los espacios ya corregidos. */
  async function apply() {
    if (!result) return;
    let plano: PlanMap | null = null;
    if (result.laminaPlano != null && spaces.length > 0) {
      try {
        plano = { imagen: await shrink(images[result.laminaPlano], 900), espacios: spaces };
      } catch {
        plano = { imagen: images[result.laminaPlano], espacios: spaces };
      }
    }
    onApplyToBudget(result.promptParaPresupuesto, plano);
    onClose();
  }

  const reset = () => {
    setResult(null);
    setSpaces([]);
    setPicked(null);
    setImages([]);
    setError(null);
  };

  const p = result?.precio;
  const cell = "rounded-xl border p-3";

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm">
      <div className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#09101f] shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-white/10 px-5 py-3.5">
          <div>
            <h3 className="text-sm font-bold text-white">📐 No entiendo este plano, ¿cuánto cobro?</h3>
            <p className="text-[11px] text-slate-400">Sube hasta 6 láminas (foto o pantallazo), elige tu oficio y te decimos qué hay que hacer, cuánto es y cuánto cobrar.</p>
          </div>
          <button type="button" onClick={onClose} className="shrink-0 rounded-lg bg-white/10 px-2.5 py-1 text-xs font-bold text-slate-300 hover:bg-white/20">✕</button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {loading ? (
            <div className="py-8">
              <LiveBuildStage mode="plan" title="Leyendo las láminas y contando lo de tu oficio…" />
              <p className="mt-2 text-center text-[11px] text-slate-400">Tarda entre 10 y 30 segundos. Primero lee lo que dice cada lámina y después lo pasa a cantidades.</p>
            </div>
          ) : !result ? (
            <div className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-200">1. ¿Cuál es tu oficio / qué te pidieron cotizar?</label>
                <select
                  value={trade}
                  onChange={(e) => setTrade(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#0d162a] px-3 py-2.5 text-xs text-white"
                >
                  {TRADES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-200">2. Sube las láminas ({images.length}/{MAX_SHEETS})</label>
                <input ref={fileRef} type="file" accept="image/*" multiple onChange={(e) => handleFiles(e.target.files)} className="hidden" />
                <div
                  onClick={() => fileRef.current?.click()}
                  className="flex min-h-[150px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-sky-400/40 bg-white/[0.03] p-4 text-center hover:bg-white/[0.06]"
                >
                  <span className="text-3xl">📐</span>
                  <p className="mt-2 text-xs font-semibold text-white">Toca aquí para subir (puedes elegir varias a la vez)</p>
                  <p className="mt-1 text-[11px] text-slate-400">Planos eléctricos, hidráulicos, arquitectónicos, armadura o de taller</p>
                </div>
                {images.length > 0 && (
                  <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
                    {images.map((src, i) => (
                      <div key={i} className="relative">
                        <img src={src} alt={`Lámina ${i + 1}`} className="aspect-[4/3] w-full rounded-lg border border-white/10 object-cover" />
                        <button
                          type="button"
                          aria-label="Quitar lámina"
                          onClick={() => setImages((prev) => prev.filter((_, k) => k !== i))}
                          className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/70 text-[10px] text-white"
                        >
                          ✕
                        </button>
                        <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1 text-[10px] text-white">Lámina {i + 1}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              {error && <p className="rounded-lg bg-rose-500/15 px-3 py-2 text-xs text-rose-300">{error}</p>}
              <button
                type="button"
                disabled={images.length === 0}
                onClick={analyze}
                className="w-full rounded-xl bg-sky-500 py-3 text-xs font-bold text-slate-950 transition hover:bg-sky-400 disabled:opacity-40"
              >
                🔍 Explicarme este plano y decirme cuánto cobrar
              </button>
              <p className="text-center text-[10.5px] text-slate-500">Lo que no está escrito en el plano se estima y se marca con ≈. Es una guía para cotizar, no un presupuesto definitivo.</p>
            </div>
          ) : p && !result.sirve ? (
            <div className="space-y-3">
              <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-4">
                <p className="text-sm font-bold text-amber-200">Estas láminas no alcanzan para cotar {trade.toLowerCase()}</p>
                <p className="mt-1 text-xs text-slate-100">{result.resumenSimple}</p>
              </div>
              {result.faltan.length > 0 && (
                <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5 text-xs text-slate-200">
                  <p className="mb-1 font-bold text-white">Pídele al cliente:</p>
                  <ul className="list-disc space-y-1 pl-5">{result.faltan.map((f, i) => <li key={i}>{f}</li>)}</ul>
                </div>
              )}
              {result.advertencias.map((a, i) => <p key={i} className="text-[11px] text-amber-300">⚠️ {a}</p>)}
              <button type="button" onClick={reset} className="w-full rounded-xl bg-sky-500 py-3 text-xs font-bold text-slate-950 hover:bg-sky-400">
                ← Subir las láminas que faltan
              </button>
            </div>
          ) : p ? (
            <div className="space-y-4">
              {/* Respuesta directa: ¿CUÁNTO COBRAR? */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div className={`${cell} border-white/10 bg-white/[0.03]`}>
                  <p className="text-[10.5px] uppercase text-slate-400">Solo tu mano de obra</p>
                  <p className="mt-1 text-base font-bold text-sky-300">{formatCOP(p.manoDeObra)}</p>
                </div>
                <div className={`${cell} border-emerald-400/40 bg-emerald-500/10`}>
                  <p className="text-[10.5px] font-bold uppercase text-emerald-300">💰 Cobrar (con materiales)</p>
                  <p className="mt-1 text-lg font-extrabold text-white">{formatCOP(p.recomendado)}</p>
                  <p className="text-[10px] text-slate-300">ya incluye 25% de administración, imprevistos y utilidad · sin IVA</p>
                </div>
                <div className={`${cell} border-white/10 bg-white/[0.03]`}>
                  <p className="text-[10.5px] uppercase text-slate-400">⏱️ Tiempo</p>
                  <p className="mt-1 text-base font-bold text-amber-300">{result.tiempoDias} días</p>
                  <p className="text-[10px] text-slate-400">{result.cuadrilla} · jornal {formatCOP(result.jornalDiarioCOP)}</p>
                </div>
              </div>
              <p className="text-[10.5px] text-slate-500">
                Costo directo {formatCOP(p.costoDirecto)} = mano de obra {formatCOP(p.manoDeObra)} + materiales {formatCOP(p.materiales)}. Acabados de primera línea: hasta {formatCOP(p.premium)}.
              </p>

              {/* 📍 DÓNDE: el plano con sus espacios numerados, para corregir con un toque */}
              {result.laminaPlano != null && images[result.laminaPlano] && (
                <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/[0.06] p-4">
                  <p className="text-xs font-bold text-emerald-200">📍 ¿Dónde es cada espacio? (mira que las burbujas estén bien puestas)</p>
                  <p className="mt-1 text-[11px] text-slate-300">
                    Toca un espacio para elegirlo, arrástralo para moverlo y estíralo de la esquina. Toca un sitio vacío del plano para agregar uno que falte.
                    Así el cronograma te dirá <b>en cuál espacio</b> se hace cada actividad.
                  </p>
                  <div className="mt-2.5 flex flex-col gap-3 md:flex-row">
                    <div className="min-w-0 flex-1">
                      <PlanMapCanvas
                        imagen={images[result.laminaPlano]}
                        espacios={spaces}
                        selectedId={picked}
                        onSelect={setPicked}
                        onAdd={(x, y) => {
                          const s: PlanSpace = { id: Math.max(0, ...spaces.map((e) => e.id)) + 1, nombre: `ESPACIO ${Math.max(0, ...spaces.map((e) => e.id)) + 1}`, x: Math.max(0, Math.min(0.88, x - 0.06)), y: Math.max(0, Math.min(0.88, y - 0.06)), w: 0.12, h: 0.12 };
                          setSpaces((prev) => [...prev, s]);
                          setPicked(s.id);
                        }}
                        onMove={(id, x, y) => setSpaces((prev) => prev.map((e) => (e.id === id ? { ...e, x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 } : e)))}
                        onResize={(id, w, h) => setSpaces((prev) => prev.map((e) => (e.id === id ? { ...e, w: Math.round(w * 1000) / 1000, h: Math.round(h * 1000) / 1000 } : e)))}
                      />
                    </div>
                    <div className="w-full shrink-0 space-y-2 md:w-56">
                      {spaces.length === 0 && <p className="text-[11px] text-amber-300">No ubicamos ningún espacio. Toca el plano donde haya uno para agregarlo.</p>}
                      {spaces.length > 0 && (
                        <ul className="max-h-56 space-y-0.5 overflow-y-auto pr-1 text-[11px]">
                          {spaces.map((s) => (
                            <li key={s.id}>
                              <button type="button" onClick={() => setPicked(s.id)} className={`flex w-full items-center gap-1.5 rounded px-1.5 py-1 text-left ${picked === s.id ? "bg-amber-400/20 text-white" : "text-slate-300 hover:bg-white/5"}`}>
                                <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-white bg-slate-700 text-[9px] font-bold">{s.id}</span>
                                <span className="truncate">{s.nombre}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                      {picked != null && spaces.some((e) => e.id === picked) && (
                        <div className="space-y-1.5 rounded-lg border border-white/10 bg-white/[0.03] p-2">
                          <label className="block text-[10px] font-bold uppercase text-slate-400">Nombre del espacio {picked}</label>
                          <input
                            value={spaces.find((e) => e.id === picked)?.nombre ?? ""}
                            onChange={(e) => setSpaces((prev) => prev.map((sp) => (sp.id === picked ? { ...sp, nombre: e.target.value.toUpperCase().slice(0, 28) } : sp)))}
                            placeholder="Ej.: BAÑO PRINCIPAL"
                            className="w-full rounded border border-white/10 bg-[#050b14] px-2 py-1 text-[11px] text-white"
                          />
                          <button
                            type="button"
                            onClick={() => { setSpaces((prev) => prev.filter((sp) => sp.id !== picked)); setPicked(null); }}
                            className="w-full rounded bg-rose-500/20 px-2 py-1 text-[10.5px] font-semibold text-rose-200 hover:bg-rose-500/30"
                          >
                            Quitar este espacio
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Explicación en palabras simples */}
              <div className="rounded-xl border border-sky-400/25 bg-sky-500/[0.06] p-4">
                <p className="text-xs font-bold text-sky-200">📖 ¿Qué dice este plano? (en palabras simples)</p>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-100">{result.resumenSimple}</p>
              </div>

              {/* Conteo para tu oficio */}
              <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
                <p className="mb-2 text-xs font-bold text-white">📋 Lo que hay que hacer ({trade.split(" (")[0]})</p>
                <div className="divide-y divide-white/5">
                  {result.conteo.map((c, i) => (
                    <details key={i} className="py-2 text-xs" open={i < 6}>
                      <summary className="flex cursor-pointer list-none items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-100">
                            {c.estimada && <span className="mr-1 rounded bg-amber-500/20 px-1 text-[10px] font-bold text-amber-300">≈ estimado</span>}
                            {c.item}
                          </span>
                          <p className="text-[10.5px] text-slate-400">{c.dias} días · {c.rendimiento}</p>
                        </div>
                        <span className="whitespace-nowrap rounded bg-emerald-500/15 px-2 py-0.5 font-mono font-bold text-emerald-300">
                          {c.cantidad} {c.unidad}
                        </span>
                      </summary>
                      <p className="mt-1.5 text-[10.5px] italic text-slate-400">De dónde sale: {c.origen}</p>
                      {c.materiales.length > 0 && (
                        <ul className="mt-1.5 space-y-0.5 text-[10.5px] text-slate-300">
                          {c.materiales.map((m, k) => (
                            <li key={k} className="flex justify-between gap-2">
                              <span>{m.esEstimado && <span className="text-amber-300">≈ </span>}{m.nombre}{m.ajustado && <span className="ml-1 rounded bg-sky-500/15 px-1 text-[9.5px] font-bold text-sky-300">ajustado</span>}</span>
                              <span className="whitespace-nowrap font-mono">{m.cantidad} {m.unidad} · {formatCOP(m.cantidad * m.precioUnitarioCOP)}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {c.nota && <p className="mt-1 text-[10.5px] text-slate-400">{c.nota}</p>}
                    </details>
                  ))}
                </div>
                <p className="mt-1 text-[10.5px] text-slate-500">≈ = no está escrito en el plano, se dedujo por rendimiento o escala. &quot;ajustado&quot; = la cantidad la puso ObraHub con el rendimiento estándar porque la lectura no cuadraba con la unidad. Revísalo antes de dárselo al cliente.</p>
              </div>

              {/* Lo que leyó, para que el oficial lo confirme */}
              <details className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5 text-xs">
                <summary className="cursor-pointer list-none font-bold text-white">👁️ Lo que leí en cada lámina (revísalo)</summary>
                <div className="mt-2 space-y-3">
                  {result.lecturas.map((l, i) => (
                    <div key={i}>
                      <p className="font-semibold text-slate-100">{l.titulo || l.tipo}{l.escala ? ` · ${l.escala}` : ""} · legible {l.legible}%</p>
                      {l.simbolos.length > 0 && <p className="text-[10.5px] text-slate-300">Conté: {l.simbolos.map((s) => `${s.cantidad} ${s.descripcion}`).join(" · ")}</p>}
                      {l.areas.length > 0 && <p className="text-[10.5px] text-slate-300">Áreas: {l.areas.map((a) => `${a.espacio} ${a.m2 ?? "?"} m²`).join(" · ")}</p>}
                      {l.notas.length > 0 && <p className="text-[10.5px] text-slate-400">Notas: {l.notas.slice(0, 6).join(" · ")}</p>}
                    </div>
                  ))}
                </div>
              </details>

              {result.faltan.length > 0 && (
                <div className="rounded-xl border border-sky-400/20 bg-sky-500/[0.05] p-3 text-xs text-slate-200">
                  <p className="font-bold text-sky-200">Para completar la cotización pide:</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5">{result.faltan.map((f, i) => <li key={i}>{f}</li>)}</ul>
                </div>
              )}
              {result.advertencias.length > 0 && (
                <div className="space-y-1 text-[11px] text-amber-300">
                  {result.advertencias.map((a, i) => <p key={i}>⚠️ {a}</p>)}
                </div>
              )}

              <div className="flex flex-col gap-2 border-t border-white/10 pt-3 sm:flex-row sm:items-center sm:justify-between">
                <button type="button" onClick={reset} className="rounded-lg bg-white/10 px-3 py-2.5 text-xs font-semibold text-slate-200 hover:bg-white/15">
                  ← Subir otro plano
                </button>
                <button
                  type="button"
                  disabled={result.conteo.length === 0}
                  onClick={() => void apply()}
                  className="rounded-lg bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
                >
                  ⚡ Pasar al Presupuesto APU Completo →
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
