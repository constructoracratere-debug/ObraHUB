"use client";

import { useRef, useState } from "react";
import { formatCOP } from "@/lib/prices";
import { LiveBuildStage } from "./live-build-stage";

type BlueprintResult = {
  resumenSimple: string;
  conteo: Array<{ item: string; cantidad: number; unidad: string; nota?: string }>;
  tiempoDias: number;
  cuadrilla: string;
  rangoCobroCOP: {
    soloManoDeObra: number;
    todoCostoRecomendado: number;
    todoCostoPremium: number;
  };
  consejosClave: string[];
  promptParaPresupuesto: string;
};

const TRADES = [
  "Electricidad (acometidas, cable, puntos, tableros)",
  "Plomería / Hidrosanitario (tubería, desagües, aparatos)",
  "Mampostería / Obra Negra (ladrillo, bloque, pañete)",
  "Hierro / Armadura / Flejes (varillas, estribos, zapatas)",
  "Obra Blanca / Pintura / Estuco / Enchape",
  "Carpintería (puertas, clósets, muebles de cocina)",
  "Obra Total / Construcción Completa",
];

export function BlueprintReaderModal({
  open,
  onClose,
  defaultTrade,
  onApplyToBudget,
}: {
  open: boolean;
  onClose: () => void;
  defaultTrade?: string;
  onApplyToBudget: (promptText: string) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [img, setImg] = useState<string | null>(null);
  const [trade, setTrade] = useState(defaultTrade || TRADES[0]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BlueprintResult | null>(null);

  if (!open) return null;

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const im = new Image();
      im.onload = () => {
        const max = 1400;
        const sc = Math.min(1, max / Math.max(im.width, im.height));
        const c = document.createElement("canvas");
        c.width = Math.round(im.width * sc);
        c.height = Math.round(im.height * sc);
        c.getContext("2d")?.drawImage(im, 0, 0, c.width, c.height);
        setImg(c.toDataURL("image/jpeg", 0.85));
      };
      im.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const analyze = async () => {
    if (!img) { setError("Sube primero la foto o captura del plano."); return; }
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/budgets/read-blueprint", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64: img, tradeLabel: trade }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo leer el plano");
      setResult(data as BlueprintResult);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error inesperado");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#09101f] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div>
            <h3 className="text-sm font-bold text-white">📐 Leer Plano en Palabras Simples → ¿Cuánto Cobrar?</h3>
            <p className="text-[11px] text-slate-400">
              Sube foto o pantallazo de cualquier plano (eléctrico, hidráulico, estructural, taller o arquitectónico) y te decimos exactamente qué hacer, cuántas cantidades son y cuánto cobrar.
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg bg-white/10 px-2.5 py-1 text-xs font-bold text-slate-300 hover:bg-white/20">✕</button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="py-8">
              <LiveBuildStage mode="plan" title="Leyendo plano y traduciéndolo a cantidades para tu oficio…" />
            </div>
          ) : !result ? (
            <div className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-200">1. ¿Cuál es tu oficio / qué te pidieron cotizar?</label>
                <select
                  value={trade}
                  onChange={(e) => setTrade(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#0d162a] px-3 py-2 text-xs text-white"
                >
                  {TRADES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-200">2. Sube foto o pantallazo del plano</label>
                <input ref={fileRef} type="file" accept="image/*" onChange={(e) => handleFile(e.target.files?.[0])} className="hidden" />
                <div
                  onClick={() => fileRef.current?.click()}
                  className="flex min-h-[210px] cursor-pointer flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed border-sky-400/40 bg-white/[0.03] p-4 text-center hover:bg-white/[0.06]"
                >
                  {img ? (
                    <img src={img} alt="Plano cargado" className="max-h-[260px] rounded-lg object-contain" />
                  ) : (
                    <>
                      <span className="text-3xl">📐</span>
                      <p className="mt-2 text-xs font-semibold text-white">Toca aquí para subir el plano (foto o pantallazo de WhatsApp)</p>
                      <p className="mt-1 text-[11px] text-slate-400">Planos eléctricos, hidráulicos, arquitectónicos, armadura o taller</p>
                    </>
                  )}
                </div>
              </div>
              {error && <p className="rounded-lg bg-rose-500/15 px-3 py-2 text-xs text-rose-300">{error}</p>}
              <button
                type="button"
                disabled={!img}
                onClick={analyze}
                className="w-full rounded-xl bg-sky-500 py-3 text-xs font-bold text-slate-950 transition hover:bg-sky-400 disabled:opacity-40"
              >
                🔍 Explicarme este plano y decirme cuánto cobrar
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Respuesta directa: ¿CUÁNTO COBRAR? */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  <p className="text-[10.5px] uppercase text-slate-400">Solo Mano de Obra</p>
                  <p className="mt-1 text-base font-bold text-sky-300">{formatCOP(result.rangoCobroCOP.soloManoDeObra)}</p>
                </div>
                <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/10 p-3">
                  <p className="text-[10.5px] font-bold uppercase text-emerald-300">💰 Todo Costo Recomendado</p>
                  <p className="mt-1 text-lg font-extrabold text-white">{formatCOP(result.rangoCobroCOP.todoCostoRecomendado)}</p>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  <p className="text-[10.5px] uppercase text-slate-400">⏱️ Tiempo Estimado</p>
                  <p className="mt-1 text-base font-bold text-amber-300">{result.tiempoDias} días</p>
                  <p className="text-[10px] text-slate-400">{result.cuadrilla}</p>
                </div>
              </div>

              {/* Explicación en palabras simples */}
              <div className="rounded-xl border border-sky-400/25 bg-sky-500/[0.06] p-4">
                <p className="text-xs font-bold text-sky-200">📖 ¿Qué dice este plano? (en palabras simples)</p>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-100">{result.resumenSimple}</p>
              </div>

              {/* Conteo para tu oficio */}
              <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
                <p className="mb-2 text-xs font-bold text-white">📋 Conteo para tu oficio ({trade})</p>
                <div className="divide-y divide-white/5 text-xs">
                  {result.conteo.map((c, i) => (
                    <div key={i} className="flex items-center justify-between gap-2 py-1.5">
                      <div>
                        <span className="font-semibold text-slate-100">{c.item}</span>
                        {c.nota && <p className="text-[10.5px] text-slate-400">{c.nota}</p>}
                      </div>
                      <span className="whitespace-nowrap rounded bg-emerald-500/15 px-2 py-0.5 font-mono font-bold text-emerald-300">
                        {c.cantidad} {c.unidad}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
                <button type="button" onClick={() => setResult(null)} className="rounded-lg bg-white/10 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/15">
                  ← Subir otro plano
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onApplyToBudget(result.promptParaPresupuesto);
                    onClose();
                  }}
                  className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                >
                  ⚡ Pasar al Presupuesto APU Completo →
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
