"use client";

import { useState, useEffect, useRef } from "react";
import type { APUBudget, APUItem } from "@/lib/budget";
import { formatCOP } from "@/lib/prices";
import { SiteMeasureModal, type MeasuredEntry } from "./site-measure-modal";
import { RemodelStudioModal } from "./remodel-studio-modal";
import { PurchaseOrderModal } from "./purchase-order-modal";
import { BudgetActualsModal } from "./budget-actuals-modal";
import { BlueprintReaderModal } from "./blueprint-reader-modal";
import { LiveBuildStage } from "./live-build-stage";
import { QuotePdfModal, buildWhatsAppQuoteUrl, loadContractorBrand } from "./quote-pdf-modal";

const TRADE_PRESETS: Array<{ id: string; label: string; sample: string }> = [
  { id: "pintura", label: "🎨 Pintura", sample: "Estuco plástico, lijado y 2 manos de pintura vinílica tipo 1 en muros interiores y cielorraso, incluyendo protección de pisos y andamios." },
  { id: "carpinteria", label: "🪚 Carpintería", sample: "Fabricación e instalación de cocina integral en RH 18 mm con mesón en cuarzo/granito, bisagras cierre lento, puertas y clósets a medida." },
  { id: "remodelacion", label: "🔨 Remodelación", sample: "Remodelación integral de baño y cocina: demolición de enchape, pañete impermeabilizado, enchape cerámico piso y muro, grifería y aparatos." },
  { id: "obra_gris", label: "🧱 Obra Negra / Gris", sample: "Mampostería en ladrillo H-10 o bloque, pañete mortero 1:4, afinado de piso, vigas y columnas de confinamiento NSR-10 Título E." },
  { id: "plomeria", label: "🚰 Plomería", sample: "Red hidrosanitaria nueva en PVC presión 1/2\" y PVC sanitario 2\"-4\", puntos de agua fría/caliente, desagües, sifones y pruebas de presión RAS." },
  { id: "electricidad", label: "⚡ Electricidad", sample: "Instalación eléctrica residencial RETIE: tablero de distribución con breakers + diferencial RCD, conduit PVC, cableado AWG 12/14 (fase/neutro/tierra), tomas y luminarias LED." },
  { id: "drywall", label: "📐 Drywall / PVC", sample: "Suministro e instalación de cielorraso en drywall / PVC con estructura metálica galvanizada, cinta, masilla, lijado y acabado pintado." },
  { id: "obra_total", label: "🏠 Obra Total", sample: "Construcción completa llave en mano (cimentación, estructura, mampostería, cubierta, instalaciones hidrosanitarias y eléctricas, acabados y aseo final)." },
];

export function CostosTool({
  initialPrompt,
  projectSlug,
  onGenerateSchedule,
}: {
  initialPrompt?: string;
  /** Project slug — when set, budgets can be saved to (and listed from) it. */
  projectSlug?: string;
  /** Jump to Seguimiento with this context pre-filled (Gantt generation). */
  onGenerateSchedule?: (contextPrompt: string) => void;
}) {
  const [prompt, setPrompt] = useState("");
  const [measureOpen, setMeasureOpen] = useState(false);
  const [remodelOpen, setRemodelOpen] = useState(false);
  const [poOpen, setPoOpen] = useState(false);
  const [actualsOpen, setActualsOpen] = useState(false);
  const [blueprintOpen, setBlueprintOpen] = useState(false);
  const [approvalCopied, setApprovalCopied] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(() => {
    if (typeof window === "undefined") return false;
    return !localStorage.getItem("obrahub-onboarding-done");
  });
  const [selectedTrade, setSelectedTrade] = useState("");
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<any>(null);

  const toggleVoiceDictation = () => {
    if (listening) {
      recognitionRef.current?.stop?.();
      setListening(false);
      return;
    }
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      setError("Tu navegador no soporta dictado por voz. Usa Chrome o Edge en móvil/desktop.");
      return;
    }
    const rec = new SR();
    rec.lang = "es-CO";
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (ev: any) => {
      let transcript = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        if (ev.results[i].isFinal) transcript += ev.results[i][0].transcript + " ";
      }
      if (transcript.trim()) {
        setPrompt((p) => (p.trim() ? `${p.trim()}\n- [Audio]: ${transcript.trim()}` : transcript.trim()));
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    rec.start();
    setListening(true);
  };
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [measures, setMeasures] = useState<MeasuredEntry[]>([]);
  const [budget, setBudget] = useState<APUBudget | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedItems, setExpandedItems] = useState<Set<string>>(new Set());
  const [isSaving, setIsSaving] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [savedBudgets, setSavedBudgets] = useState<Array<{
    id: string;
    title: string;
    total: number;
    itemCount: number;
    createdAt: string;
  }>>([]);

  // Saved budgets of the project (for the 5D↔4D link and future reports).
  useEffect(() => {
    if (!projectSlug) return;
    let cancelled = false;
    fetch(`/api/projects/${encodeURIComponent(projectSlug)}/budgets`)
      .then((r) => (r.ok ? r.json() : { budgets: [] }))
      .then((data) => {
        if (!cancelled) setSavedBudgets(data.budgets ?? []);
      })
      .catch(() => { /* optional */ });
    return () => { cancelled = true; };
  }, [projectSlug, savedId]);

  async function handleDeleteSaved(id: string, title: string) {
    if (!projectSlug) return;
    if (!window.confirm(`¿Eliminar el presupuesto "${title}"? Esta acción no se puede deshacer.`)) return;
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectSlug)}/budgets?id=${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Error al eliminar");
      setSavedBudgets((arr) => arr.filter((b) => b.id !== id));
      if (savedId === id) setSavedId(null);
    } catch {
      setError("No se pudo eliminar el presupuesto");
    }
  }

  function countItems(b: APUBudget | null): number {
    return (b?.capitulos ?? []).reduce((n, c) => n + (c.items?.length ?? 0), 0);
  }

  /** Gantt bridge: comprehensive budgets go straight to the schedule;
   *  thin ones (few items) get a heads-up first — they may be a partial
   *  scope rather than a whole project. */
  function handleGenerateGantt() {
    if (!budget || !onGenerateSchedule) return;
    const items = countItems(budget);
    const chapters = budget.capitulos.length;
    const isGlobal = items >= 8 && chapters >= 3;
    if (!isGlobal) {
      const ok = window.confirm(
        `Este presupuesto tiene ${items} ítem(s) en ${chapters} capítulo(s) — parece un alcance parcial, no un proyecto completo.\n\n¿Deseas generar el cronograma de todas formas?`,
      );
      if (!ok) return;
    }
    const lines: string[] = [`Presupuesto: ${budget.titulo}`, `Total: ${budget.resumen.total.toLocaleString("es-CO")} COP`, "Capítulos e ítems:"];
    for (const c of budget.capitulos) {
      lines.push(`- ${c.nombre}:`);
      for (const it of c.items) lines.push(`  · ${it.descripcion} — ${it.cantidad} ${it.unidad}`);
    }
    lines.push("", "Genera el cronograma de obra (Gantt) con tareas, dependencias e hitos a partir de estos capítulos e ítems, con secuencia constructiva colombiana y duraciones realistas.");
    onGenerateSchedule(lines.join("\n"));
  }

  async function handleOpenSaved(id: string) {
    if (!projectSlug) return;
    setError(null);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectSlug)}/budgets?id=${id}`);
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Error al abrir");
      setBudget(data.budget as APUBudget);
      setSavedId(id);
      setExpandedItems(new Set());
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al abrir el presupuesto");
    }
  }

  async function handleSaveBudget() {
    if (!projectSlug || !budget || isSaving) return;
    setIsSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectSlug)}/budgets`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ budget, prompt, source: "ai" }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(typeof data.error === "string" ? data.error : "Error al guardar");
      }
      setSavedId(data.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al guardar el presupuesto");
    } finally {
      setIsSaving(false);
    }
  }

  // When navigated here from the IFC viewer with a pre-filled prompt,
  // load it into the textarea and kick off generation immediately.
  useEffect(() => {
    if (initialPrompt && initialPrompt.trim()) {
      setPrompt(initialPrompt);
    }
  }, [initialPrompt]);

  async function handleGenerate() {
    const value = prompt.trim();
    if (!value || isGenerating) return;

    setIsGenerating(true);
    setError(null);

    try {
      const res = await fetch("/api/budgets/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: value }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(typeof data.error === "string" ? data.error : "Error al generar");
      }
      setBudget(data.budget);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al generar el presupuesto");
    } finally {
      setIsGenerating(false);
    }
  }

  async function handleExportExcel() {
    if (!budget || isExporting) return;
    setIsExporting(true);
    try {
      const res = await fetch("/api/budgets/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ budget }),
      });
      if (!res.ok) throw new Error("Error al exportar");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = window.document.createElement("a");
      a.href = url;
      a.download = `Presupuesto_ObraHub_${Date.now()}.xlsx`;
      window.document.body.appendChild(a);
      a.click();
      window.document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      setError("Error al exportar a Excel");
    } finally {
      setIsExporting(false);
    }
  }

  function updateItemValues(ci: number, ii: number, patch: { cantidad?: number; costoDirecto?: number }) {
    setBudget((prev) => {
      if (!prev) return prev;
      const capitulos = prev.capitulos.map((cap, cIdx) => {
        if (cIdx !== ci) return cap;
        const items = cap.items.map((it, iIdx) => {
          if (iIdx !== ii) return it;
          const cantidad = patch.cantidad !== undefined ? Math.max(0, patch.cantidad) : it.cantidad;
          const costoDirecto = patch.costoDirecto !== undefined ? Math.max(0, patch.costoDirecto) : it.costoDirecto;
          const aiuPct = (it.aiu.administracion + it.aiu.imprevistos + it.aiu.utilidad) / 100;
          const utilPct = it.aiu.utilidad / 100;
          const valorAIU = Math.round(costoDirecto * aiuPct);
          const valorIVA = Math.round(costoDirecto * utilPct * 0.19);
          const precioUnitarioTotal = costoDirecto + valorAIU + valorIVA;
          const subtotal = Math.round(precioUnitarioTotal * cantidad);
          return { ...it, cantidad, costoDirecto, precioUnitarioTotal, subtotal };
        });
        return { ...cap, items };
      });
      let costosDirectos = 0, valorAIU = 0, valorIVA = 0, total = 0;
      for (const c of capitulos) {
        for (const it of c.items) {
          const aiuPct = (it.aiu.administracion + it.aiu.imprevistos + it.aiu.utilidad) / 100;
          const utilPct = it.aiu.utilidad / 100;
          costosDirectos += Math.round(it.costoDirecto * it.cantidad);
          valorAIU += Math.round(it.costoDirecto * aiuPct * it.cantidad);
          valorIVA += Math.round(it.costoDirecto * utilPct * 0.19 * it.cantidad);
          total += it.subtotal;
        }
      }
      return {
        ...prev,
        capitulos,
        resumen: {
          ...prev.resumen,
          costosDirectos,
          valorAIU,
          aiuTotal: valorAIU,
          subtotalConAIU: costosDirectos + valorAIU,
          valorIVA,
          iva: valorIVA,
          total,
        },
      };
    });
  }

  function toggleItem(key: string) {
    setExpandedItems((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  return (
    <div className="w-full py-2 sm:py-4">
      {quoteOpen && budget && (
        <QuotePdfModal budget={budget} onClose={() => setQuoteOpen(false)} />
      )}
      <RemodelStudioModal
        open={remodelOpen}
        tradeLabel={TRADE_PRESETS.find((t) => t.id === selectedTrade)?.label}
        onClose={() => setRemodelOpen(false)}
        onApplyToBudget={(txt) => setPrompt(txt)}
      />
      {poOpen && budget && (
        <PurchaseOrderModal
          open={poOpen}
          budget={budget}
          projectSlug={projectSlug}
          onClose={() => setPoOpen(false)}
        />
      )}
      <BlueprintReaderModal
        open={blueprintOpen}
        defaultTrade={TRADE_PRESETS.find((t) => t.id === selectedTrade)?.label}
        onClose={() => setBlueprintOpen(false)}
        onApplyToBudget={(txt) => setPrompt(txt)}
      />
      {actualsOpen && budget && (
        <BudgetActualsModal
          open={actualsOpen}
          budget={budget}
          projectSlug={projectSlug}
          onClose={() => setActualsOpen(false)}
        />
      )}
      {showOnboarding && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-400/35 bg-gradient-to-r from-emerald-500/15 via-teal-500/10 to-sky-500/10 px-4 py-3">
          <div>
            <p className="text-xs font-bold text-emerald-200">🚀 Onboarding rápido (60 segundos) — Envía tu primera cotización profesional gratis</p>
            <p className="mt-0.5 text-[11px] text-slate-300">
              1️⃣ Elige tu oficio abajo → 2️⃣ Graba 20s de video en sitio → 3️⃣ Genera APU, Render y manda el Link de Aprobación por WhatsApp.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <a href="/pricing" className="rounded-lg bg-emerald-500 px-3 py-1.5 text-[11px] font-bold text-slate-950 hover:bg-emerald-400">
              Ver planes (desde COP $49k)
            </a>
            <button
              type="button"
              onClick={() => {
                setShowOnboarding(false);
                try { localStorage.setItem("obrahub-onboarding-done", "1"); } catch { /* */ }
              }}
              className="rounded-lg bg-white/10 px-2 py-1.5 text-[11px] text-slate-300 hover:bg-white/20"
            >
              ✕
            </button>
          </div>
        </div>
      )}
      {measureOpen && (
        <SiteMeasureModal
          onClose={() => setMeasureOpen(false)}
          onAddMeasure={(m) => {
            setMeasures((prev) => [...prev, m]);
            const area = (m.widthM * m.heightM * m.qty).toFixed(2);
            const line = `${m.label}: ${m.widthM}m × ${m.heightM}m × ${m.qty} = ${area} m²`;
            setPrompt((p) => (p.trim() ? `${p.trim()}\n- ${line}` : `Presupuesto detallado para:\n- ${line}`));
          }}
        />
      )}

      {/* Flujo Paso a Paso: 1. Tipo de trabajo (dropdown) → 2. Video IA 20s → 3. Instrucciones manuales o Audio */}
      <div className="mb-4 grid grid-cols-1 gap-2.5 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3 sm:grid-cols-3">
        <div>
          <label className="mb-1 block text-[10.5px] font-bold uppercase tracking-wider text-emerald-300">
            Paso 1 · Tipo de trabajo
          </label>
          <select
            value={selectedTrade}
            onChange={(e) => {
              const id = e.target.value;
              setSelectedTrade(id);
              const found = TRADE_PRESETS.find((t) => t.id === id);
              if (found) setPrompt((p) => (p.trim() ? `${p.trim()}\n${found.sample}` : found.sample));
            }}
            className="w-full rounded-lg border border-white/10 bg-[#0b1324] px-2.5 py-2 text-xs text-white focus:border-emerald-400/50 focus:outline-none"
          >
            <option value="">Selecciona oficio o especialidad…</option>
            {TRADE_PRESETS.map((t) => (
              <option key={t.id} value={t.id}>{t.label}</option>
            ))}
          </select>
        </div>
        <div className="flex flex-col justify-end">
          <span className="mb-1 block text-[10.5px] font-bold uppercase tracking-wider text-violet-300">
            Paso 2 · Captura en sitio (Video)
          </span>
          <div className="grid grid-cols-1 gap-1.5">
            <button
              type="button"
              onClick={() => setRemodelOpen(true)}
              className="w-full rounded-lg bg-gradient-to-r from-violet-500/25 to-emerald-500/25 px-3 py-2 text-xs font-bold text-white ring-1 ring-emerald-400/40 transition hover:brightness-115"
            >
              🎥 Remodelación IA (Video 20s → Render)
            </button>
            <button
              type="button"
              onClick={() => setBlueprintOpen(true)}
              className="w-full rounded-lg bg-sky-500/20 px-3 py-2 text-xs font-bold text-sky-200 ring-1 ring-sky-400/40 transition hover:bg-sky-500/30"
            >
              📐 Tengo un plano (no sé leerlo) → ¿Cuánto cobro?
            </button>
          </div>
        </div>
        <div className="flex flex-col justify-end">
          <span className="mb-1 block text-[10.5px] font-bold uppercase tracking-wider text-sky-300">
            Paso 3 · Especificaciones por Audio
          </span>
          <button
            type="button"
            onClick={toggleVoiceDictation}
            className={`w-full rounded-lg px-3 py-2 text-xs font-bold ring-1 transition ${
              listening
                ? "animate-pulse bg-red-500/25 text-red-200 ring-red-400/60"
                : "bg-sky-500/20 text-sky-200 ring-sky-400/40 hover:bg-sky-500/30"
            }`}
          >
            {listening ? "⏹️ Detener Audio (escuchando…)" : "🎙️ Dictar especificaciones por Audio"}
          </button>
        </div>
      </div>

      {/* Medidas capturadas por cámara/foto o ingresadas manualmente (100% editables) */}
      {measures.length > 0 && (
        <div className="mb-4 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.05] p-3">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-300">📏 Medidas del sitio ({measures.length}) — editables</p>
            <p className="text-xs font-semibold text-white">
              Total: {measures.reduce((s, m) => s + m.widthM * m.heightM * m.qty, 0).toFixed(2)} m²
            </p>
          </div>
          <div className="space-y-1.5">
            {measures.map((m) => (
              <div key={m.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-[#050b14]/80 px-2.5 py-1.5 text-xs">
                {m.photoUrl && <img src={m.photoUrl} alt={m.label} className="h-8 w-8 rounded object-cover ring-1 ring-white/15" />}
                <input
                  value={m.label}
                  onChange={(e) => setMeasures((arr) => arr.map((x) => (x.id === m.id ? { ...x, label: e.target.value } : x)))}
                  className="min-w-[120px] flex-1 rounded bg-white/[0.04] px-2 py-1 text-xs text-white"
                />
                <input
                  type="number" step="0.05" value={m.widthM}
                  onChange={(e) => setMeasures((arr) => arr.map((x) => (x.id === m.id ? { ...x, widthM: Number(e.target.value) || 0 } : x)))}
                  className="w-16 rounded bg-white/[0.04] px-1.5 py-1 text-right text-xs text-white"
                  title="Largo (m)"
                />
                <span className="text-slate-500">×</span>
                <input
                  type="number" step="0.05" value={m.heightM}
                  onChange={(e) => setMeasures((arr) => arr.map((x) => (x.id === m.id ? { ...x, heightM: Number(e.target.value) || 0 } : x)))}
                  className="w-16 rounded bg-white/[0.04] px-1.5 py-1 text-right text-xs text-white"
                  title="Alto/Ancho (m)"
                />
                <span className="font-mono text-emerald-300">{(m.widthM * m.heightM * m.qty).toFixed(2)} m²</span>
                <button type="button" onClick={() => setMeasures((arr) => arr.filter((x) => x.id !== m.id))} className="text-slate-500 hover:text-rose-400">✕</button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Prompt input */}
      <div className="mb-6">
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="budget-prompt" className="block text-sm font-medium text-slate-300">
            Instrucciones y especificaciones (puedes editar lo sugerido por la IA o dictar por audio)
          </label>
        </div>
        <textarea
          id="budget-prompt"
          rows={3}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              handleGenerate();
            }
          }}
          placeholder="Ej. Pintar 200m² de muro exterior con pintura vinílica blanca, incluyendo masilla y dos manos de pintura"
          disabled={isGenerating}
          className="w-full resize-none rounded-xl border border-white/[0.08] bg-[#050b14] px-4 py-3 text-base text-slate-200 placeholder:text-slate-600 focus:border-blue-500/40 focus:outline-none disabled:opacity-50 sm:text-sm"
        />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleGenerate}
            disabled={!prompt.trim() || isGenerating}
            className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isGenerating ? "Generando APU…" : "Generar presupuesto"}
          </button>
          {budget && (
            <>
              <button
                type="button"
                onClick={() => setQuoteOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/20 px-4 py-2.5 text-sm font-semibold text-amber-200 ring-1 ring-amber-400/40 transition hover:bg-amber-500/30"
              >
                📄 Cotización PDF (tu marca)
              </button>
              <button
                type="button"
                onClick={() => setPoOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-violet-500/20 px-4 py-2.5 text-sm font-semibold text-violet-200 ring-1 ring-violet-400/40 transition hover:bg-violet-500/30"
              >
                📦 Órdenes de Compra
              </button>
              <button
                type="button"
                onClick={() => setActualsOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500/20 px-4 py-2.5 text-sm font-semibold text-rose-200 ring-1 ring-rose-400/40 transition hover:bg-rose-500/30"
              >
                📊 Presupuesto vs. Ejecutado
              </button>
              <button
                type="button"
                onClick={() => {
                  const brand = loadContractorBrand();
                  const payload = {
                    title: budget.titulo,
                    brand: brand.company || "ObraHub",
                    total: budget.resumen.total,
                    items: budget.capitulos.flatMap((c) =>
                      c.items.map((i) => ({ desc: i.descripcion, qty: i.cantidad, unit: i.unidad, sub: i.subtotal })),
                    ).slice(0, 20),
                  };
                  const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
                  const url = `${window.location.origin}/approve?q=${encodeURIComponent(encoded)}`;
                  void navigator.clipboard?.writeText(url);
                  setApprovalCopied(true);
                  setTimeout(() => setApprovalCopied(false), 3500);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-500/20 px-4 py-2.5 text-sm font-semibold text-teal-200 ring-1 ring-teal-400/40 transition hover:bg-teal-500/30"
              >
                {approvalCopied ? "✅ Link copiado (pega en WhatsApp)" : "🔗 Link de Aprobación"}
              </button>
              <button
                type="button"
                onClick={() => {
                  const copyTitle = window.prompt("Nombre de la nueva cotización / Otrosí:", `Otrosí — ${budget.titulo}`);
                  if (!copyTitle) return;
                  setBudget({ ...budget, titulo: copyTitle.trim() });
                  setSavedId(null);
                }}
                title="Duplicar este presupuesto como borrador independiente (Otrosí o cotización adicional del mismo proyecto)"
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500/20 px-4 py-2.5 text-sm font-semibold text-sky-200 ring-1 ring-sky-400/40 transition hover:bg-sky-500/30"
              >
                📋 Duplicar (Otrosí)
              </button>
              <a
                href={buildWhatsAppQuoteUrl(budget, loadContractorBrand())}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setQuoteOpen(true)}
                title="Abre WhatsApp con la cotización formateada y prepara el PDF con tu marca para adjuntarlo"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/20 px-4 py-2.5 text-sm font-semibold text-emerald-200 ring-1 ring-emerald-400/40 transition hover:bg-emerald-500/30"
              >
                📲 Enviar por WhatsApp
              </a>
              <button
                type="button"
                onClick={handleExportExcel}
                disabled={isExporting}
                className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-2.5 text-sm font-medium text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-50"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3" />
                </svg>
                {isExporting ? "Exportando…" : "Exportar Excel"}
              </button>
            </>
          )}
          {budget && projectSlug && (
            <button
              type="button"
              onClick={handleSaveBudget}
              disabled={isSaving}
              className="inline-flex items-center gap-2 rounded-xl border border-blue-500/20 bg-blue-500/10 px-4 py-2.5 text-sm font-medium text-blue-300 transition hover:bg-blue-500/20 disabled:opacity-50"
            >
              💾 {isSaving ? "Guardando…" : "Guardar en el proyecto"}
            </button>
          )}
          {budget && onGenerateSchedule && (
            <button
              type="button"
              onClick={handleGenerateGantt}
              className="inline-flex items-center gap-2 rounded-xl border border-purple-500/20 bg-purple-500/10 px-4 py-2.5 text-sm font-medium text-purple-300 transition hover:bg-purple-500/20"
            >
              📅 Generar cronograma (Gantt)
            </button>
          )}
          {budget && savedId && (
            <span className="text-xs text-emerald-400">✓ Presupuesto guardado</span>
          )}
        </div>
        {error && (
          <p className="mt-3 rounded-lg border border-red-500/20 bg-red-500/5 px-3 py-2 text-sm text-red-400">
            {error}
          </p>
        )}
      </div>

      {/* Budget result */}
      {isGenerating && !budget && (
        <div className="flex items-center justify-center py-16">
          <div className="text-center">
            <div className="mx-auto mb-4 flex gap-1">
              <span className="h-2 w-2 animate-bounce rounded-full bg-blue-400 [animation-delay:0ms]" />
              <span className="h-2 w-2 animate-bounce rounded-full bg-blue-400 [animation-delay:150ms]" />
              <span className="h-2 w-2 animate-bounce rounded-full bg-blue-400 [animation-delay:300ms]" />
            </div>
            <p className="text-sm text-slate-500">Generando análisis de precios unitarios…</p>
          </div>
        </div>
      )}

      {budget && (
        <div className="space-y-4">
          {/* Summary bar */}
          <div className="grid grid-cols-2 gap-3 rounded-2xl border border-white/[0.08] bg-[#0a1120]/80 p-5 sm:grid-cols-4">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Costos Directos</p>
              <p className="mt-1 text-sm font-bold text-slate-200">{formatCOP(budget.resumen.costosDirectos)}</p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">AIU ({budget.resumen.aiuTotal}%)</p>
              <p className="mt-1 text-sm font-bold text-amber-400">{formatCOP(budget.resumen.valorAIU)}</p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">IVA ({budget.resumen.iva}%)</p>
              <p className="mt-1 text-sm font-bold text-orange-400">{formatCOP(budget.resumen.valorIVA)}</p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Total</p>
              <p className="mt-1 text-base font-bold text-emerald-400">{formatCOP(budget.resumen.total)}</p>
            </div>
          </div>

          {/* Chapters and items */}
          {budget.capitulos.map((cap, ci) => (
            <div key={ci} className="overflow-hidden rounded-2xl border border-white/[0.06] bg-white/[0.02]">
              {/* Chapter header */}
              <div className="border-b border-white/[0.06] bg-white/[0.03] px-4 py-3">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-blue-300">
                  {cap.nombre}
                </h3>
              </div>
              {/* Items */}
              <div className="divide-y divide-white/[0.04]">
                {cap.items.map((item, ii) => {
                  const key = `${ci}-${ii}`;
                  const expanded = expandedItems.has(key);
                  return (
                    <APUItemRow
                      key={key}
                      item={item}
                      expanded={expanded}
                      onToggle={() => toggleItem(key)}
                      onUpdate={(patch) => updateItemValues(ci, ii, patch)}
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {!budget && !isGenerating && !error && (
        <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-8 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-amber-500/10 text-2xl ring-1 ring-amber-500/20">
            💰
          </div>
          <p className="text-sm font-medium text-white">Generador de Presupuestos APU</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
            Describe un trabajo de construcción y la IA generará un análisis de precios
            unitarios completo con materiales, mano de obra, equipos, AIU e IVA — listo
            para exportar a Excel y presentar a clientes o entidades gubernamentales.
          </p>
        </div>
      )}

      {/* Saved budgets of the project — the 5D side of the controls spine */}
      {projectSlug && savedBudgets.length > 0 && (
        <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4">
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-400">
            🗂️ Presupuestos del proyecto ({savedBudgets.length})
          </h3>
          <div className="space-y-2">
            {savedBudgets.map((b) => (
              <button
                type="button"
                key={b.id}
                onClick={() => void handleOpenSaved(b.id)}
                title="Abrir presupuesto guardado"
                className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left transition hover:border-blue-500/30 hover:bg-blue-500/[0.06] ${
                  b.id === savedId
                    ? "border-emerald-500/30 bg-emerald-500/[0.06]"
                    : "border-white/[0.05] bg-white/[0.02]"
                }`}
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-slate-200">{b.title}</p>
                  <p className="text-[10px] text-slate-500">
                    {b.itemCount} ítems · {new Date(b.createdAt).toLocaleDateString("es-CO")}
                  </p>
                </div>
                <span className="shrink-0 font-mono text-xs text-amber-300">{formatCOP(b.total)}</span>
                <span className="shrink-0 text-[10px] text-slate-500">abrir ↗</span>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); void handleDeleteSaved(b.id, b.title); }}
                  className="shrink-0 rounded p-1 text-slate-600 transition hover:text-red-400"
                  title="Eliminar presupuesto"
                >
                  🗑
                </button>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function APUItemRow({
  item,
  expanded,
  onToggle,
  onUpdate,
}: {
  item: APUItem;
  expanded: boolean;
  onToggle: () => void;
  onUpdate?: (patch: { cantidad?: number; costoDirecto?: number }) => void;
}) {
  const aiuPct = item.aiu.administracion + item.aiu.imprevistos + item.aiu.utilidad;
  return (
    <div>
      {/* Item header (clickable) */}
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-white/[0.02]"
      >
        <svg
          className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${expanded ? "rotate-90" : ""}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
        </svg>
        <span className="shrink-0 rounded-md bg-white/[0.04] px-2 py-0.5 text-xs font-mono text-slate-400">
          {item.codigo}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-slate-200">{item.descripcion}</p>
          <p className="text-xs text-slate-600">
            {item.cantidad} {item.unidad} · {formatCOP(item.precioUnitarioTotal)}/{item.unidad}
          </p>
        </div>
        <p className="shrink-0 text-sm font-bold text-slate-200">{formatCOP(item.subtotal)}</p>
      </button>

      {/* APU breakdown + edición directa en vivo */}
      {expanded && (
        <div className="border-t border-white/[0.04] bg-[#050b14]/40 px-4 py-4">
          {onUpdate && (
            <div className="mb-3 flex flex-wrap items-center gap-3 rounded-xl border border-emerald-500/20 bg-emerald-500/[0.05] px-3 py-2 text-xs">
              <span className="font-semibold text-emerald-300">✏️ Ajuste rápido:</span>
              <label className="flex items-center gap-1.5 text-slate-300">
                <span>Cantidad ({item.unidad}):</span>
                <input
                  type="number" step="0.1" min="0" value={item.cantidad}
                  onChange={(e) => onUpdate({ cantidad: Number(e.target.value) || 0 })}
                  className="w-20 rounded border border-white/15 bg-[#050b14] px-2 py-1 text-right font-mono text-xs text-white"
                />
              </label>
              <label className="flex items-center gap-1.5 text-slate-300">
                <span>Costo directo unit. (COP):</span>
                <input
                  type="number" step="1000" min="0" value={item.costoDirecto}
                  onChange={(e) => onUpdate({ costoDirecto: Number(e.target.value) || 0 })}
                  className="w-28 rounded border border-white/15 bg-[#050b14] px-2 py-1 text-right font-mono text-xs text-white"
                />
              </label>
              <span className="ml-auto font-mono text-emerald-300">Subtotal: {formatCOP(item.subtotal)}</span>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-3">
            <APUCategory label="Materiales" lines={item.materiales} color="blue" />
            <APUCategory label="Mano de Obra" lines={item.manoObra} color="emerald" />
            <APUCategory label="Equipos" lines={item.equipos} color="amber" />
          </div>

          {/* AIU breakdown */}
          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 border-t border-white/[0.04] pt-3 text-xs text-slate-500">
            <span>Costo Directo: <strong className="text-slate-300">{formatCOP(item.costoDirecto)}</strong>{item.unidad ? <span className="text-slate-500"> / {item.unidad}</span> : null}</span>
            <span>Adm. ({item.aiu.administracion}%): <strong className="text-slate-300">{formatCOP(item.costoDirecto * item.aiu.administracion / 100)}</strong></span>
            <span>Impr. ({item.aiu.imprevistos}%): <strong className="text-slate-300">{formatCOP(item.costoDirecto * item.aiu.imprevistos / 100)}</strong></span>
            <span>Util. ({item.aiu.utilidad}%): <strong className="text-slate-300">{formatCOP(item.costoDirecto * item.aiu.utilidad / 100)}</strong></span>
          </div>

          {/* Scenarios comparison */}
          {item.escenarios && item.escenarios.length > 1 && (
            <div className="mt-4 border-t border-white/[0.04] pt-3">
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-amber-400">
                Escenarios de precio
              </p>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {item.escenarios.map((esc, ei) => {
                  const isActive = ei === 0; // First scenario = "Estándar" = active
                  const savings = item.subtotal - esc.subtotal;
                  return (
                    <div
                      key={ei}
                      className={`rounded-lg border p-3 ${
                        isActive
                          ? "border-blue-500/30 bg-blue-500/5"
                          : "border-white/[0.06] bg-white/[0.02]"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <p className="text-xs font-semibold text-slate-200">{esc.nombre}</p>
                        {isActive && (
                          <span className="rounded bg-blue-500/15 px-1.5 py-0.5 text-[9px] font-medium text-blue-300">
                            Activo
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[10px] text-slate-600">{esc.descripcion}</p>
                      <div className="mt-2 flex items-baseline justify-between">
                        <span className="text-sm font-bold text-slate-200">
                          {formatCOP(esc.subtotal)}
                        </span>
                        {!isActive && savings !== 0 && (
                          <span className={`text-[10px] font-medium ${savings > 0 ? "text-emerald-400" : "text-red-400"}`}>
                            {savings > 0 ? "−" : "+"}{formatCOP(Math.abs(savings))}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[10px] text-slate-600">
                        {formatCOP(esc.precioUnitarioTotal)}/{item.unidad}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function APUCategory({
  label,
  lines,
  color,
}: {
  label: string;
  lines: Array<{ name: string; unit: string; qty: number; unitPrice: number; subtotal: number; source?: string }>;
  color: "blue" | "emerald" | "amber";
}) {
  const colorMap = {
    blue: "text-blue-400",
    emerald: "text-emerald-400",
    amber: "text-amber-400",
  };
  if (lines.length === 0) return null;
  return (
    <div>
      <p className={`mb-2 text-[10px] font-semibold uppercase tracking-wider ${colorMap[color]}`}>
        {label}
      </p>
      <ul className="space-y-1.5">
        {lines.map((line, i) => (
          <li key={i} className="text-xs">
            <div className="flex items-baseline justify-between gap-2">
              <span className="min-w-0 flex-1 truncate text-slate-400">{line.name}</span>
              <span className="shrink-0 text-slate-300">{formatCOP(line.subtotal)}</span>
            </div>
            <div className="flex items-center gap-2">
              <p className="text-[10px] text-slate-600">
                {line.qty} {line.unit} × {formatCOP(line.unitPrice)}
              </p>
            </div>
            {line.source && (
              <p className="mt-0.5 flex items-center gap-1 text-[9px] text-blue-500/70">
                <svg className="h-2.5 w-2.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <span className="truncate">{line.source}</span>
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
