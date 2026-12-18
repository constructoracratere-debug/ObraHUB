"use client";

import { useState, useEffect, useRef } from "react";
import type { APUBudget, APUItem, APULineItem } from "@/lib/budget";
import { linkPlanToBudget, spacesOf, whereText, type PlanMap } from "@/lib/plan-map";
import { PlanMapCanvas } from "./plan-map-canvas";
import { recalcItem, recalcTotals } from "@/lib/budget";
import { unitCostAlert } from "@/lib/budget-guards";
import { formatCOP } from "@/lib/prices";
import { SiteMeasureModal, type MeasuredEntry } from "./site-measure-modal";
import { RemodelStudioModal } from "./remodel-studio-modal";
import { RoomScanModal } from "./room-scan-modal";
import { PurchaseOrderModal } from "./purchase-order-modal";
import { BudgetActualsModal } from "./budget-actuals-modal";
import { ApprovalInboxModal } from "./approval-inbox-modal";
import { ApuLiveStage } from "./apu-live-stage";
import { BlueprintReaderModal } from "./blueprint-reader-modal";
import { LiveBuildStage } from "./live-build-stage";
import { QuotePdfModal } from "./quote-pdf-modal";
import { kitMeasuresText } from "@/lib/kit-measures";
import { appendLine, hasLine, removeLine, appendSection, removeSection, hasSection } from "@/lib/prompt-lines";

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
  const [roomScanOpen, setRoomScanOpen] = useState(false);
  const [poOpen, setPoOpen] = useState(false);
  const [actualsOpen, setActualsOpen] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [blueprintOpen, setBlueprintOpen] = useState(false);
  /** 📍 el plano subido: viaja con el presupuesto para decir DÓNDE se hace cada partida */
  const planoRef = useRef<PlanMap | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(() => {
    if (typeof window === "undefined") return false;
    return !localStorage.getItem("obrahub-onboarding-done");
  });
  const [selectedTrade, setSelectedTrade] = useState("");
  /** oficios ya sumados al prompt (cada uno es un renglón) */
  const [pickedTrades, setPickedTrades] = useState<string[]>([]);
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
  /** 📐 el plano publicado en el KIT del proyecto: sus medidas viajan en TODO presupuesto */
  const [kitText, setKitText] = useState<string | null>(null);
  const [kitName, setKitName] = useState<string | null>(null);
  const [kitBusy, setKitBusy] = useState(false);
  const [kitMsg, setKitMsg] = useState<string | null>(null);
  const [budgetTick, setBudgetTick] = useState(0);
  useEffect(() => {
    if (!projectSlug) { setKitText(null); setKitName(null); return; }
    let cancelled = false;
    fetch(`/api/projects/${encodeURIComponent(projectSlug)}/kit`)
      .then((r) => (r.ok ? r.json() : null))
      .then((kd) => {
        if (cancelled) return;
        const plan = kd?.kit?.plan;
        const t = plan ? kitMeasuresText(plan) : null;
        setKitText(t);
        setKitName(t && plan?.name ? String(plan.name) : null);
        // las medidas quedan A LA VISTA en el cuadro (y se guardan con el presupuesto); sin kit se retiran
        setPrompt((p) => (t ? appendSection(p, "kit", t) : hasSection(p, "kit") ? removeSection(p, "kit") : p));
      })
      .catch(() => { if (!cancelled) { setKitText(null); setKitName(null); } });
    return () => { cancelled = true; };
  }, [projectSlug]);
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
  }, [projectSlug, savedId, budgetTick]);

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
      // 🏠 Obra total con plano en el kit: no se le pregunta a la IA — se COBRA lo medido en el plano.
      if (kitText && pickedTrades.includes("obra_total")) { await handleKitBudget(); return; }
      // Las medidas del plano del kit van dentro del cuadro (sección "Medidas del plano del kit").
      const full = value;
      const res = await fetch("/api/budgets/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: full }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(typeof data.error === "string" ? data.error : "Error al generar");
      }
      setBudget(linkPlanToBudget(data.budget, planoRef.current));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al generar el presupuesto");
    } finally {
      setIsGenerating(false);
    }
  }

  /** 📐 Presupuesto MEDIDO del plano del kit: misma cadena de obra del botón
   *  "Generar cadena" (cantidades del modelo → APU → cronograma con Gantt). */
  async function handleKitBudget() {
    if (!projectSlug || kitBusy) return;
    setKitBusy(true); setKitMsg(null); setError(null);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectSlug)}/chain`, { method: "POST" });
      const d = await res.json();
      if (!res.ok) throw new Error(typeof d.error === "string" ? d.error : "No se pudo generar");
      setBudgetTick((t) => t + 1);
      setSavedId(d.budgetId ?? null);
      if (d.budgetId) await handleOpenSaved(d.budgetId);
      setKitMsg(`✅ Presupuesto medido del plano "${kitName}" guardado en el proyecto, con su diagrama Gantt (${d.summary?.tasks?.length ?? 0} actividades) listo en Tiempo y Programación.`);
    } catch (e) {
      setKitMsg(`⚠️ ${e instanceof Error ? e.message : "Error generando el presupuesto del plano"}`);
    } finally { setKitBusy(false); }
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

/** Todo sale de los renglones: una sola fórmula (lib/budget.ts) para pantalla, PDF y Excel. */
function updateItemValues(ci: number, ii: number, patch: ItemPatch) {
  setBudget((prev) => {
    if (!prev) return prev;
    const capitulos = prev.capitulos.map((cap, cIdx) => {
      if (cIdx !== ci) return cap;
      const items = cap.items.map((it, iIdx) => {
        if (iIdx !== ii) return it;
        let next: APUItem = it;
        if (patch.line) {
          const lines = [...(it[patch.line.kind] ?? [])];
          lines[patch.line.index] = { ...lines[patch.line.index], ...patch.line.line };
          next = { ...next, [patch.line.kind]: lines };
        }
        if (patch.removeLine) next = { ...next, [patch.removeLine.kind]: (it[patch.removeLine.kind] ?? []).filter((_, k) => k !== patch.removeLine!.index) };
        if (patch.addLine) next = { ...next, [patch.addLine.kind]: [...(it[patch.addLine.kind] ?? []), { name: "", unit: patch.addLine.kind === "manoObra" ? "día" : "und", qty: 1, unitPrice: 0, subtotal: 0 }] };
        if (patch.aiu) next = { ...next, aiu: { ...next.aiu, ...patch.aiu } };
        if (patch.cantidad !== undefined) next = { ...next, cantidad: Math.max(0, patch.cantidad) };
        const tieneLineas = (next.materiales?.length ?? 0) + (next.manoObra?.length ?? 0) + (next.equipos?.length ?? 0) > 0;
        next = recalcItem(next);
        if (!tieneLineas && patch.costoDirecto !== undefined) {
          // partida sin desglose: el usuario pone el costo directo unitario a mano
          const costoDirecto = Math.max(0, patch.costoDirecto);
          const aiuPct = (next.aiu.administracion + next.aiu.imprevistos + next.aiu.utilidad) / 100;
          next = { ...next, costoDirecto, precioUnitarioTotal: Math.round(costoDirecto * (1 + aiuPct)), subtotal: Math.round(costoDirecto * (1 + aiuPct) * next.cantidad) };
        }
        const alerta = unitCostAlert(next.unidad, next.descripcion ?? "", next.costoDirecto);
        if (alerta) next.alerta = alerta; else delete next.alerta;
        return next;
      });
      return { ...cap, items };
    });
    return { ...prev, capitulos, resumen: recalcTotals(capitulos) };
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
      {/* La captura en sitio SE SUMA a lo que ya hay en las instrucciones (antes lo borraba todo) */}
      <RemodelStudioModal
        open={remodelOpen}
        tradeLabel={TRADE_PRESETS.find((t) => t.id === selectedTrade)?.label}
        trades={pickedTrades.map((id) => TRADE_PRESETS.find((t) => t.id === id)?.label ?? id)}
        onClose={() => setRemodelOpen(false)}
        onApplyToBudget={(txt) => setPrompt((p) => appendSection(p, "video", txt))}
      />
      <RoomScanModal
        open={roomScanOpen}
        onClose={() => setRoomScanOpen(false)}
        onApply={(lines) => setPrompt((p) => appendSection(p, "measures", lines))}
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
        onApplyToBudget={(txt, plano) => {
          planoRef.current = plano ?? null;
          setPrompt((p) => appendSection(p, "plano", txt));
        }}
      />
      {inboxOpen && <ApprovalInboxModal onClose={() => setInboxOpen(false)} />}
      {/* 📍 DÓNDE: el plano con los espacios de cada partida, pintados */}
      {budget?.plano?.espacios?.length ? <WhereCard key={budget.plano.imagen.length + budget.plano.espacios.length} budget={budget} /> : null}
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

      {/* 📐 Plano del kit: presupuesto, estructura y cronograma trabajan sobre ESTE modelo */}
      {projectSlug && (
        <div className={`mb-4 rounded-2xl border p-3 ${kitText ? "border-emerald-500/25 bg-emerald-500/[0.06]" : "border-white/[0.08] bg-white/[0.025]"}`}>
          {kitText ? (
            <>
              <p className="text-xs font-semibold text-emerald-100">📐 Plano del kit: {kitName}</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-emerald-100/70">Todas las medidas de este plano van incluidas en cada presupuesto que generes aquí. Con 🏠 Obra Total el presupuesto sale medido del plano, sin IA.</p>
              <details className="mt-1.5">
                <summary className="cursor-pointer text-[11px] font-semibold text-emerald-200">Ver medidas</summary>
                <pre className="mt-1.5 max-h-44 overflow-auto whitespace-pre-wrap rounded-xl bg-black/30 p-2.5 text-[11px] leading-relaxed text-slate-200">{kitText}</pre>
              </details>
              <button
                type="button"
                onClick={() => void handleKitBudget()}
                disabled={kitBusy}
                className="mt-2.5 inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
              >
                {kitBusy ? "Midiendo el plano…" : "📐 Generar presupuesto medido + diagrama Gantt"}
              </button>
            </>
          ) : (
            <p className="text-[11px] leading-relaxed text-slate-400">📐 Este proyecto aún no tiene plano en el kit. Genera uno en ✏️ Diseño Arquitectónico y se publica solo: desde él salen presupuesto, cálculo estructural y cronograma.</p>
          )}
          {kitMsg && <p className="mt-2 text-xs font-semibold text-emerald-200">{kitMsg}</p>}
        </div>
      )}

      {/* Cómo armar el costo: tres caminos que se pueden combinar. NO son pasos:
          se usa uno, varios o ninguno, en cualquier orden, y se oprime Generar. */}
      <div className="mb-4 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3">
        <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <p className="text-xs font-bold text-white">¿Cómo quieres armar el costo y el presupuesto?</p>
          <p className="text-[11px] leading-relaxed text-slate-400">
            Sin orden obligatorio: escribe, mide, sube el plano o dicta. Usa lo que tengas y oprime <strong className="font-semibold text-slate-200">Generar presupuesto</strong>.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-[10.5px] font-bold uppercase tracking-wider text-emerald-300">
              ✍️ O parte de un oficio{pickedTrades.length > 0 ? ` — ✓ ${pickedTrades.length} elegido${pickedTrades.length > 1 ? "s" : ""}` : ""}
            </label>
            <select
              value=""
              onChange={(e) => {
                const id = e.target.value;
                if (!id) return;
                setSelectedTrade(id);
                const found = TRADE_PRESETS.find((t) => t.id === id);
                if (!found) return;
                setPrompt((p) => appendLine(p, found.sample));
                setPickedTrades((cur) => (cur.includes(id) ? cur : [...cur, id]));
              }}
              className="w-full rounded-lg border border-white/10 bg-[#0b1324] px-2.5 py-2 text-xs text-white focus:border-emerald-400/50 focus:outline-none"
            >
              <option value="">{pickedTrades.length ? "＋ Sumar otro oficio…" : "Elige un oficio (opcional)…"}</option>
              {TRADE_PRESETS.map((t) => (
                <option key={t.id} value={t.id}>{t.label}</option>
              ))}
            </select>
            {pickedTrades.length > 0 ? (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {pickedTrades.map((id) => {
                  const t = TRADE_PRESETS.find((x) => x.id === id);
                  if (!t) return null;
                  return (
                    <button
                      key={id}
                      type="button"
                      title="Quitar este oficio del pedido"
                      onClick={() => {
                        setPrompt((p) => removeLine(p, t.sample));
                        setPickedTrades((cur) => cur.filter((x) => x !== id));
                        if (selectedTrade === id) setSelectedTrade("");
                      }}
                      className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-200 ring-1 ring-emerald-400/30 transition hover:bg-rose-500/20 hover:text-rose-200"
                    >
                      {t.label} ✕
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="mt-1.5 text-[10.5px] text-slate-400">Llena las instrucciones con una plantilla. Si prefieres, escribe directo ahí abajo.</p>
            )}
          </div>
          <div className="flex flex-col">
            <span className="mb-1 block text-[10.5px] font-bold uppercase tracking-wider text-violet-300">
              📷 Mide el espacio o trae el plano{(hasSection(prompt, "video") || hasSection(prompt, "measures") || hasSection(prompt, "plano")) ? " — ✓ listo" : ""}
            </span>
            <div className="grid grid-cols-1 gap-1.5">
              <button
                type="button"
                onClick={() => setRoomScanOpen(true)}
                className="w-full rounded-lg bg-gradient-to-r from-emerald-500/35 to-teal-500/25 px-3 py-2 text-xs font-bold text-white ring-1 ring-emerald-400/60 transition hover:brightness-115"
              >
                📐 Levantamiento rápido del espacio (muros → 3D + áreas)
              </button>
              <button
                type="button"
                onClick={() => setRemodelOpen(true)}
                className="w-full rounded-lg bg-gradient-to-r from-violet-500/25 to-emerald-500/25 px-3 py-2 text-xs font-bold text-white ring-1 ring-emerald-400/40 transition hover:brightness-115"
              >
                🎥 Grabar espacio (20 s → medidas + render)
              </button>
              <button
                type="button"
                onClick={() => setBlueprintOpen(true)}
                className="w-full rounded-lg bg-sky-500/20 px-3 py-2 text-xs font-bold text-sky-200 ring-1 ring-sky-400/40 transition hover:bg-sky-500/30"
              >
                📐 Tengo un plano (no sé leerlo) → ¿Cuánto cobro?
              </button>
              {hasSection(prompt, "video") && (
                <button type="button" onClick={() => setPrompt((p) => removeSection(p, "video"))} className="text-left text-[10.5px] font-semibold text-emerald-300 hover:text-rose-300">
                  ✓ Video listo — quitar
                </button>
              )}
              {hasSection(prompt, "measures") && (
                <button type="button" onClick={() => setPrompt((p) => removeSection(p, "measures"))} className="text-left text-[10.5px] font-semibold text-teal-300 hover:text-rose-300">
                  ✓ Levantamiento listo — quitar
                </button>
              )}
              {hasSection(prompt, "plano") && (
                <button type="button" onClick={() => setPrompt((p) => removeSection(p, "plano"))} className="text-left text-[10.5px] font-semibold text-sky-300 hover:text-rose-300">
                  ✓ Plano leído — quitar
                </button>
              )}
            </div>
          </div>
          <div className="flex flex-col">
            <span className="mb-1 block text-[10.5px] font-bold uppercase tracking-wider text-sky-300">
              🎙️ O dítalo{listening ? " — escuchando" : ""}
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
              {listening ? "⏹️ Detener audio (escuchando…)" : "🎙️ Dictar por audio"}
            </button>
            <p className="mt-1.5 text-[10.5px] text-slate-400">Lo que dictes se agrega a las instrucciones de abajo, junto a lo que escribas o midas.</p>
          </div>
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
            Instrucciones: escribe aquí qué vas a hacer (lo que midas, grabes o dictes se suma acá)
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
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-emerald-400"
              >
                📱 Enviar cotización al cliente
              </button>
              <div className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setMoreOpen(false); }}>
                <button
                  type="button"
                  onClick={() => setMoreOpen((o) => !o)}
                  aria-expanded={moreOpen}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/20"
                >
                  Más ▾
                </button>
                {moreOpen && (
                  <div className="absolute left-0 z-40 mt-1 w-64 overflow-hidden rounded-xl border border-white/15 bg-[#0d162a] py-1 shadow-2xl">
                    {([
                      ["💾 Guardar en el proyecto", handleSaveBudget, !!projectSlug],
                      ["📅 Generar cronograma (Gantt)", handleGenerateGantt, !!onGenerateSchedule],
                      ["📋 Duplicar como Otrosí / nueva cotización", () => {
                        const t = window.prompt("Nombre de la nueva cotización:", `Otrosí — ${budget.titulo}`);
                        if (!t) return;
                        setBudget({ ...budget, titulo: t.trim() });
                        setSavedId(null);
                      }, true],
                      ["📦 Órdenes de Compra a proveedores", () => setPoOpen(true), true],
                      ["✍️ Firmas recibidas", () => setInboxOpen(true), true],
                      ["📊 Presupuesto vs. Ejecutado", () => setActualsOpen(true), true],
                      ["📗 Exportar Excel", handleExportExcel, true],
                    ] as Array<[string, () => void, boolean]>).filter(([, , ok]) => ok).map(([label, fn]) => (
                      <button
                        key={label as string}
                        type="button"
                        onClick={() => { setMoreOpen(false); fn(); }}
                        className="block w-full px-4 py-2 text-left text-xs text-slate-200 hover:bg-white/10"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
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
        <div className="py-6">
          <ApuLiveStage prompt={prompt} trade={selectedTrade} />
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
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">AIU</p>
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

          {/* De dónde salen los precios: partidas oficiales + índice del DANE */}
          {budget.fuentes && (
            <details className="rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.06] px-4 py-3">
              <summary className="cursor-pointer text-xs font-semibold text-emerald-200">
                🇨🇴 Precios oficiales: {budget.fuentes.oficial} partidas con APU oficial{budget.fuentes.referencia > 0 ? ` · ${budget.fuentes.referencia} de referencia ObraHub` : ""}
                <span className="font-normal text-emerald-100/60"> — catálogo de Boyacá (Res. 092/2022) actualizado con el índice del DANE a {budget.fuentes.actualMes}. Ver fuente</span>
              </summary>
              <div className="mt-2 space-y-1 text-[11.5px] leading-relaxed text-slate-300">
                <p><strong className="text-slate-100">Catálogo:</strong> {budget.fuentes.catalogo} ({budget.fuentes.fecha}). No incluye AIU; el presupuesto lo agrega aparte.</p>
                <p><strong className="text-slate-100">Actualización:</strong> {budget.fuentes.indice}, {budget.fuentes.baseMes} → {budget.fuentes.actualMes} (× {budget.fuentes.factor.toLocaleString("es-CO", { maximumFractionDigits: 4 })}).</p>
                <p>
                  <a href={budget.fuentes.url} target="_blank" rel="noreferrer" className="text-sky-300 underline decoration-sky-300/40 hover:text-sky-200">Lista oficial de precios (datos.gov.co)</a>
                  {" · "}
                  <a href={budget.fuentes.boletin} target="_blank" rel="noreferrer" className="text-sky-300 underline decoration-sky-300/40 hover:text-sky-200">Boletín del índice (DANE)</a>
                </p>
                {!!budget.fuentes.noIncluye?.length && <p className="text-amber-200/80"><strong className="text-amber-200">No incluye:</strong> {budget.fuentes.noIncluye.join(", ")}.</p>}
              </div>
            </details>
          )}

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

/** Campo que se puede editar sin que se borre lo que se está escribiendo. */
function EditableCell({
  value,
  onCommit,
  className,
  placeholder,
  title,
}: {
  value: string | number;
  onCommit: (v: string) => void;
  className?: string;
  placeholder?: string;
  title?: string;
}) {
  const [txt, setTxt] = useState(String(value ?? ""));
  const [focus, setFocus] = useState(false);
  useEffect(() => { if (!focus) setTxt(String(value ?? "")); }, [value, focus]); // eslint-disable-line react-hooks/exhaustive-deps
  const commit = (v: string) => { if (v !== String(value ?? "")) onCommit(v); };
  return (
    <input
      value={txt}
      title={title}
      placeholder={placeholder}
      onFocus={() => setFocus(true)}
      onBlur={() => { setFocus(false); commit(txt); }}
      onChange={(e) => {
        const v = e.target.value;
        setTxt(v);
        // los números se aplican en vivo cuando ya son completos ("12." o "-" aún no)
        if (/^-?\d+(,\d+|\.\d+)?$/.test(v.trim())) commit(v);
      }}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
      className={`rounded border border-white/10 bg-[#050b14] px-1.5 py-1 text-xs text-white outline-none transition focus:border-sky-400/60 focus:bg-[#0a1424] ${className ?? ""}`}
    />
  );
}

const toNum = (v: string) => Math.max(0, Number(String(v).replace(",", ".")) || 0);

type LineKind = "materiales" | "manoObra" | "equipos";

type ItemPatch = {
  cantidad?: number;
  /** solo para partidas sin renglones */
  costoDirecto?: number;
  aiu?: Partial<APUItem["aiu"]>;
  line?: { kind: LineKind; index: number; line: APULineItem };
  removeLine?: { kind: LineKind; index: number };
  addLine?: { kind: LineKind };
};

function APUItemRow({
  item,
  expanded,
  onToggle,
  onUpdate,
}: {
  item: APUItem;
  expanded: boolean;
  onToggle: () => void;
  onUpdate?: (patch: ItemPatch) => void;
}) {
  const tieneLineas = (item.materiales?.length ?? 0) + (item.manoObra?.length ?? 0) + (item.equipos?.length ?? 0) > 0;
  const setLine = (kind: LineKind, index: number, line: APULineItem) => onUpdate?.({ line: { kind, index, line } });
  const aiu = item.aiu ?? { administracion: 0, imprevistos: 0, utilidad: 0 };
  const aiuLabel = "flex items-center gap-1 text-slate-400";
  const aiuInput = "w-14 rounded border border-white/15 bg-[#050b14] px-1.5 py-1 text-right font-mono text-xs text-white outline-none focus:border-sky-400/60";
  const cat = (kind: LineKind, label: string, color: "blue" | "emerald" | "amber") => (
    <APUCategory
      label={label}
      lines={item[kind] ?? []}
      color={color}
      unitHint={item.unidad}
      onChange={(i, line) => setLine(kind, i, line)}
      onRemove={(i) => onUpdate?.({ removeLine: { kind, index: i } })}
      onAdd={() => onUpdate?.({ addLine: { kind } })}
    />
  );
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
            {tieneLineas && <span className="ml-2 text-slate-500">· toca ▸ para quitar o cambiar renglones</span>}
          </p>
          {item.alerta && <p className="mt-0.5 text-[11px] font-medium text-amber-300">⚠ {item.alerta}</p>}
        </div>
        <p className="shrink-0 text-sm font-bold text-slate-200">{formatCOP(item.subtotal)}</p>
      </button>

      {/* APU breakdown: cada renglón se edita, se quita o se agrega */}
      {expanded && (
        <div className="border-t border-white/[0.04] bg-[#050b14]/40 px-4 py-4">
          {onUpdate && (
            <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-emerald-500/20 bg-emerald-500/[0.05] px-3 py-2 text-xs">
              <span className="font-semibold text-emerald-300">✏️ Ajuste rápido:</span>
              <label className="flex items-center gap-1.5 text-slate-300">
                <span>Cantidad ({item.unidad}):</span>
                <EditableCell
                  value={item.cantidad}
                  onCommit={(v) => onUpdate({ cantidad: toNum(v) })}
                  className="w-20 text-right font-mono"
                />
              </label>
              {!tieneLineas && (
                <label className="flex items-center gap-1.5 text-slate-300">
                  <span>Costo directo unit. (COP):</span>
                  <EditableCell
                    value={item.costoDirecto}
                    onCommit={(v) => onUpdate({ costoDirecto: toNum(v) })}
                    className="w-28 text-right font-mono"
                  />
                </label>
              )}
              <span className="text-slate-400">
                AIU %:{" "}
                <span className={aiuLabel}>
                  Adm.
                  <input type="number" min={0} max={100} value={aiu.administracion} onChange={(e) => onUpdate({ aiu: { administracion: Math.max(0, Number(e.target.value) || 0) } })} className={aiuInput} />
                  Impr.
                  <input type="number" min={0} max={100} value={aiu.imprevistos} onChange={(e) => onUpdate({ aiu: { imprevistos: Math.max(0, Number(e.target.value) || 0) } })} className={aiuInput} />
                  Util.
                  <input type="number" min={0} max={100} value={aiu.utilidad} onChange={(e) => onUpdate({ aiu: { utilidad: Math.max(0, Number(e.target.value) || 0) } })} className={aiuInput} />
                </span>
              </span>
              <span className="ml-auto font-mono text-emerald-300">Subtotal: {formatCOP(item.subtotal)}</span>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-3">
            {cat("materiales", "Materiales", "blue")}
            {cat("manoObra", "Mano de Obra", "emerald")}
            {cat("equipos", "Equipos", "amber")}
          </div>

          {/* AIU breakdown */}
          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 border-t border-white/[0.04] pt-3 text-xs text-slate-500">
            <span>Costo Directo: <strong className="text-slate-300">{formatCOP(item.costoDirecto)}</strong>{item.unidad ? <span className="text-slate-500"> / {item.unidad}</span> : null}</span>
            <span>Adm. ({aiu.administracion}%): <strong className="text-slate-300">{formatCOP(item.costoDirecto * aiu.administracion / 100)}</strong></span>
            <span>Impr. ({aiu.imprevistos}%): <strong className="text-slate-300">{formatCOP(item.costoDirecto * aiu.imprevistos / 100)}</strong></span>
            <span>Util. ({aiu.utilidad}%): <strong className="text-slate-300">{formatCOP(item.costoDirecto * aiu.utilidad / 100)}</strong></span>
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
  unitHint,
  onChange,
  onRemove,
  onAdd,
}: {
  label: string;
  lines: APULineItem[];
  color: "blue" | "emerald" | "amber";
  unitHint: string;
  onChange: (index: number, line: APULineItem) => void;
  onRemove: (index: number) => void;
  onAdd: () => void;
}) {
  const colorMap = {
    blue: "text-blue-400",
    emerald: "text-emerald-400",
    amber: "text-amber-400",
  };
  const edit = (i: number, patch: Partial<APULineItem>) => onChange(i, { ...lines[i], ...patch });
  return (
    <div>
      <p className={`mb-2 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider ${colorMap[color]}`}>
        <span>{label}</span>
        <button
          type="button"
          onClick={onAdd}
          title="Agregar un renglón"
          className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] font-bold text-slate-300 hover:bg-white/15 hover:text-white"
        >
          + Agregar
        </button>
      </p>
      {lines.length === 0 && <p className="text-[10px] text-slate-600">Sin renglones.</p>}
      <div className="space-y-2">
        {lines.map((line, i) => (
          <div key={i} className="rounded-lg border border-white/[0.05] bg-white/[0.015] p-1.5">
            <div className="flex items-center gap-1">
              <EditableCell
                value={line.name}
                placeholder="Nombre del renglón"
                onCommit={(v) => edit(i, { name: v })}
                className="min-w-0 flex-1"
              />
              <button
                type="button"
                onClick={() => onRemove(i)}
                title="Quitar este renglón"
                className="shrink-0 rounded p-1 text-[11px] text-slate-500 hover:bg-rose-500/15 hover:text-rose-300"
              >
                🗑
              </button>
            </div>
            <div className="mt-1 flex items-center gap-1 text-slate-500">
              <EditableCell value={line.qty} onCommit={(v) => edit(i, { qty: toNum(v) })} className="w-16 text-right font-mono" title="Cantidad por unidad de partida" />
              <EditableCell value={line.unit} placeholder="und" onCommit={(v) => edit(i, { unit: v || "und" })} className="w-14 text-center" title="Unidad" />
              <span>×</span>
              <EditableCell value={line.unitPrice} onCommit={(v) => edit(i, { unitPrice: toNum(v) })} className="w-24 text-right font-mono" title="Precio unitario COP" />
              <span className="ml-auto shrink-0 font-mono text-xs text-slate-300">{formatCOP((Number(line.qty) || 0) * (Number(line.unitPrice) || 0))}</span>
            </div>
            {line.nota && <p className="mt-1 text-[9.5px] leading-snug text-amber-300/90">⚠ {line.nota}</p>}
            {line.source && !line.nota && (
              <p className="mt-1 flex items-center gap-1 text-[9px] text-blue-500/70">
                <svg className="h-2.5 w-2.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <span className="truncate">{line.source}</span>
              </p>
            )}
          </div>
        ))}
      </div>
      <p className="mt-1 text-[9.5px] text-slate-600">Cantidad = lo que se usa por cada {unitHint}</p>
    </div>
  );
}

/**
 * 📍 ¿Dónde se hace cada cosa? — el plano del presupuesto con sus espacios numerados.
 * Se elige una partida y sus espacios quedan pintados de verde; las que son de toda la obra pintan todos.
 */
function WhereCard({ budget }: { budget: APUBudget }) {
  const plano = budget.plano!;
  const items = budget.capitulos.flatMap((c) => c.items.map((it) => ({ codigo: it.codigo, descripcion: it.descripcion, espacios: it.espacios ?? [] })));
  const [active, setActive] = useState(0);
  const it = items[active];
  if (!it) return null;
  const on = it.espacios.length > 0 ? it.espacios : plano.espacios.map((e) => e.id);
  return (
    <div className="rounded-2xl border border-emerald-400/25 bg-emerald-500/[0.05] p-3">
      <p className="text-xs font-bold text-emerald-200">📍 ¿Dónde se hace cada cosa?</p>
      <p className="mt-0.5 text-[11px] text-slate-400">Elige una partida: sus espacios quedan en verde en el plano. Así le muestras a cualquiera adónde ir, aunque no sepa leer planos.</p>
      <div className="mt-2.5 grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <PlanMapCanvas imagen={plano.imagen} espacios={plano.espacios} highlight={on} maxHeight={380} />
        <div className="min-w-0">
          <p className="text-[11px] font-bold text-white">{it.descripcion}</p>
          <p className="text-[11px] text-emerald-200">{whereText(it.espacios, plano.espacios)}</p>
          <p className="mt-0.5 text-[10px] text-slate-500">{spacesOf(it.espacios.length ? it.espacios : plano.espacios.map((e) => e.id), plano.espacios).map((e) => `${e.id} ${e.nombre}`).join(" · ")}</p>
          <ul className="mt-2 max-h-72 space-y-0.5 overflow-y-auto pr-1">
            {items.map((x, i) => (
              <li key={x.codigo}>
                <button type="button" onClick={() => setActive(i)} className={`flex w-full items-start gap-1.5 rounded px-1.5 py-1 text-left text-[11px] ${i === active ? "bg-emerald-400/20 text-white" : "text-slate-300 hover:bg-white/5"}`}>
                  <span className="mt-px shrink-0 font-mono text-[9.5px] text-slate-500">{x.codigo}</span>
                  <span className="min-w-0 truncate">{x.descripcion}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
