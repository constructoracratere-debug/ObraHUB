"use client";

import { useEffect, useState } from "react";
import { sanitizeFloorPlan, type FloorPlan } from "@/lib/design/schema";
import { takeoff } from "@/lib/passport/takeoff";
import { valueTakeoff, recommendations } from "@/lib/passport/value";
import { takeoffToBudget } from "@/lib/pipeline";
import { buildEnvironmentalReport } from "@/lib/passport/report";

/**
 * PASAPORTE DE MATERIALES — herramienta propia de pantalla completa (como
 * Gantt/Costos). Lee el ultimo plano generado en Diseno IA y entrega el
 * modulo ambiental: KPIs, takeoff, CO2e, banco de materiales, circularidad
 * y reporte descargable.
 */
export function PassportTool({ onOpenDesign, projectSlug }: { onOpenDesign: () => void; projectSlug?: string }) {
  const [plan, setPlan] = useState<FloorPlan | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    // 1) El kit del proyecto es la fuente oficial (publicada por Diseño).
    // 2) Fallback: último plano local del navegador.
    (async () => {
      setPlan(null);
      setReady(false);
      if (projectSlug) {
        try {
          const r = await fetch(`/api/projects/${encodeURIComponent(projectSlug)}/kit`);
          if (r.ok) {
            const kd = await r.json();
            const kitPlan = kd?.kit?.plan;
            if (kitPlan) { setPlan(sanitizeFloorPlan(kitPlan)); setReady(true); return; }
          }
        } catch { /* seguimos al caché local del MISMO proyecto */ }
        try {
          const rawSess = localStorage.getItem(`obrahub-design-v1-${projectSlug}`);
          if (rawSess) {
            const parsed = JSON.parse(rawSess);
            const p = parsed?.plan ?? parsed;
            if (p?.outline && p?.rooms) { setPlan(sanitizeFloorPlan(p)); setReady(true); return; }
          }
        } catch { /* sin plano en este proyecto */ }
        setReady(true);
        return;
      }
      try {
        const raw = localStorage.getItem("obrahub-last-plan");
        if (raw) setPlan(sanitizeFloorPlan(JSON.parse(raw)));
      } catch { /* sin plano */ }
      setReady(true);
    })();
  }, [projectSlug]);

  if (!ready) return <div className="flex h-full items-center justify-center text-sm text-slate-500">Cargando pasaporte…</div>;

  if (!plan) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/10 text-3xl ring-1 ring-emerald-500/20">🌱</div>
        <div>
          <h3 className="text-lg font-semibold text-white">Aún no hay plano para analizar</h3>
          <p className="mt-1 max-w-md text-sm text-slate-500">El pasaporte se construye desde el último plano generado en ✏️ Diseño IA: takeoff ladrillo a ladrillo, CO₂e, banco de materiales y manual de desmonte.</p>
        </div>
        <button type="button" onClick={onOpenDesign} className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500">Ir a Diseño IA →</button>
      </div>
    );
  }

  const v = valueTakeoff(takeoff(plan));
  const recs = recommendations(v);
  // COSTO = APU de la cadena de obra (materiales + mano de obra + AIU + IVA),
  // el MISMO número que verás en Presupuesto y Cronograma.
  // ⚠ Los precios de material vienen de una KB de sólo 9 ítems: los materiales
  // sin precio entran con $0. Es la mejor cifra disponible, NO un presupuesto
  // cerrado — se advierte en pantalla en vez de ocultarlo.
  const { budget } = takeoffToBudget(plan);
  const direct = budget.resumen.costosDirectos;
  const aiu = budget.resumen.valorAIU;
  const iva = budget.resumen.valorIVA;
  const total = budget.resumen.total;
  // "Sin precio" = la MISMA lista que declara el presupuesto (una sola fuente).
  const unpriced = budget.sinPrecio?.length ?? 0;
  const priced = v.lines.length - unpriced;
  const cop = (n: number) => "$" + Math.round(n).toLocaleString("es-CO");
  const kpis = [
    ["⚱ Huella embebida", (v.co2eTotal / 1000).toFixed(1) + " t CO₂e", "factores EPD genéricos LATAM"],
    ["🏦 Banco de materiales", cop(v.reuseCOP), "valor recuperable a fin de vida"],
    ["♻️ Ratio circular", ((v.reuseCOP / Math.max(direct, 1)) * 100).toFixed(0) + "%", "del valor retornado como material"],
    ["📋 Materiales con precio", `${priced}/${v.lines.length}`, `${unpriced} sin precio de referencia`],
  ] as const;

  return (
    <div className="h-full overflow-y-auto p-5 sm:p-8">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-emerald-400/80">Material Passport · BAMB · NSR-10 E.3</p>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight text-white">Pasaporte de materiales — {plan.name}</h2>
            <p className="mt-1 text-xs text-slate-500">{plan.levels} nivel(es) · {plan.rooms.length} espacios · sistema {plan.structure?.system ?? "mampostería"}</p>
          </div>
          <button type="button"
            onClick={() => {
              const blob = new Blob([buildEnvironmentalReport(plan)], { type: "text/plain;charset=utf-8" });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url; a.download = `reporte-ambiental-${plan.name.replace(/\s+/g, "-").toLowerCase()}.txt`; a.click();
              URL.revokeObjectURL(url);
            }}
            className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500">
            ⬇️ Reporte ambiental total
          </button>
        </div>

        {/* 💰 EL COSTO ES REY — franja horizontal a todo el ancho */}
        <div className="relative mt-5 overflow-hidden rounded-3xl border border-emerald-400/25 bg-gradient-to-r from-emerald-500/[0.14] via-[#0a1224] to-amber-500/[0.10] p-5 shadow-2xl shadow-black/40 sm:p-7">
          <div className="absolute -right-8 -top-10 select-none text-[9rem] leading-none opacity-[0.05]">💰</div>
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-emerald-300">💰 Presupuesto de obra · 5D</p>
              <p className="mt-1 text-4xl font-extrabold tracking-tight text-white sm:text-5xl">{cop(total)}</p>
              <p className="mt-1.5 text-xs text-slate-400">COP · APU con materiales + mano de obra · AIU e IVA incluidos</p>
            </div>
            <div className="grid grid-cols-3 gap-3 text-right">
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3">
                <p className="text-[10px] uppercase tracking-wide text-slate-400">Costo directo</p>
                <p className="mt-0.5 text-lg font-bold text-white">{cop(direct)}</p>
              </div>
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3">
                <p className="text-[10px] uppercase tracking-wide text-slate-400">AIU</p>
                <p className="mt-0.5 text-lg font-bold text-amber-200">{cop(aiu)}</p>
              </div>
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3">
                <p className="text-[10px] uppercase tracking-wide text-slate-400">IVA</p>
                <p className="mt-0.5 text-lg font-bold text-orange-200">{cop(iva)}</p>
              </div>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-white/[0.08] pt-3.5 text-xs">
            <span className="text-slate-400">📊 Por m²: <strong className="text-emerald-300">{cop(total / Math.max(1, plan.outline.width * plan.outline.depth * plan.levels))}</strong></span>
            <span className="text-slate-400">🏠 Área: <strong className="text-white">{Math.round(plan.outline.width * plan.outline.depth * plan.levels)} m²</strong></span>
            <span className="text-slate-400">📁 Capítulos: <strong className="text-white">{budget.capitulos.length}</strong></span>
            <span className="text-slate-400">🔢 Ítems: <strong className="text-white">{budget.capitulos.reduce((s, c) => s + c.items.length, 0)}</strong></span>
            {unpriced > 0 && (
              <span className="ml-auto rounded-full bg-amber-500/15 px-2.5 py-1 text-[10px] font-semibold text-amber-200 ring-1 ring-amber-400/30" title={(budget.sinPrecio ?? []).map((x) => `${x.material} (${x.qty} ${x.unit})`).join(" · ")}>
                ⚠ {unpriced} sin precio
              </span>
            )}
          </div>
          {/* Barra apilada visual: dónde se va cada peso de la obra */}
          {direct > 0 && budget.capitulos.length > 0 && (
            <div className="mt-4 space-y-2 border-t border-white/[0.08] pt-3.5">
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-white/[0.06] ring-1 ring-white/10">
                {budget.capitulos.map((c, ci) => {
                  const sub = c.items.reduce((x, i) => x + i.costoDirecto * i.cantidad, 0);
                  const pct = (sub / direct) * 100;
                  const colors = ["bg-emerald-400", "bg-sky-400", "bg-amber-400", "bg-rose-400", "bg-violet-400", "bg-cyan-400", "bg-orange-400"];
                  return (
                    <div
                      key={c.nombre}
                      style={{ width: `${Math.max(1.5, pct)}%` }}
                      className={`${colors[ci % colors.length]} transition-all`}
                      title={`${c.nombre}: ${cop(sub)} (${pct.toFixed(1)}%)`}
                    />
                  );
                })}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[10.5px]">
                {budget.capitulos.map((c, ci) => {
                  const sub = c.items.reduce((x, i) => x + i.costoDirecto * i.cantidad, 0);
                  const pct = (sub / direct) * 100;
                  const dots = ["bg-emerald-400", "bg-sky-400", "bg-amber-400", "bg-rose-400", "bg-violet-400", "bg-cyan-400", "bg-orange-400"];
                  return (
                    <span key={c.nombre} className="inline-flex items-center gap-1.5 text-slate-300">
                      <span className={`h-2 w-2 rounded-full ${dots[ci % dots.length]}`} />
                      <span className="font-medium text-white">{c.nombre}</span>
                      <span className="text-slate-400">{pct.toFixed(0)}%</span>
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {kpis.map(([t, big, sub]) => (
            <div key={t} className="rounded-2xl border border-white/[0.07] bg-gradient-to-b from-white/[0.04] to-transparent p-4">
              <p className="text-[10px] uppercase tracking-wide text-slate-500">{t}</p>
              <p className="mt-1 text-xl font-semibold tracking-tight text-white">{big}</p>
              <p className="mt-0.5 text-[10px] text-slate-500">{sub}</p>
            </div>
          ))}
        </div>

        {/* 💰 Desglose por capítulo — horizontal, lo que más importa primero */}
        <div className="mt-6 overflow-hidden rounded-2xl border border-white/[0.07]">
          <div className="flex items-center justify-between border-b border-white/[0.07] bg-white/[0.03] px-4 py-3">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-300">💸 Presupuesto por capítulo</p>
            <p className="text-[10px] text-slate-500">click en ▸ para ver los ítems</p>
          </div>
          {budget.capitulos.map((c, ci) => {
            const sub = c.items.reduce((x, i) => x + i.costoDirecto * i.cantidad, 0);
            const pct = direct > 0 ? (sub / direct) * 100 : 0;
            return (
              <details key={c.nombre} className="group border-t border-white/[0.05]">
                <summary className="flex cursor-pointer items-center gap-3 px-4 py-3 text-left transition hover:bg-white/[0.02]">
                  <span className="w-6 text-[10px] font-bold text-slate-500">{ci + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold text-white">{c.nombre}</span>
                    <span className="mt-1.5 block h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                      <span className="block h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-300" style={{ width: `${Math.max(2, pct)}%` }} />
                    </span>
                  </span>
                  <span className="w-16 text-right text-[10px] font-mono text-slate-500">{pct.toFixed(1)}%</span>
                  <span className="w-32 text-right font-mono text-sm font-bold text-emerald-300">{cop(sub)}</span>
                </summary>
                <div className="bg-[#060b16]/60 px-4 py-2 text-xs">
                  {c.items.map((it, ii) => (
                    <div key={ii} className="flex items-center justify-between gap-3 border-t border-white/[0.03] py-1.5 text-slate-300 first:border-t-0">
                      <span className="min-w-0 flex-1 truncate">{it.descripcion}</span>
                      <span className="shrink-0 font-mono text-slate-500">{it.cantidad} {it.unidad}</span>
                      <span className="w-24 shrink-0 text-right font-mono text-slate-400">{cop(it.costoDirecto)}</span>
                      <span className="w-28 shrink-0 text-right font-mono text-white">{cop(it.costoDirecto * it.cantidad)}</span>
                    </div>
                  ))}
                </div>
              </details>
            );
          })}
          <div className="flex items-center justify-between border-t border-emerald-400/20 bg-emerald-500/[0.06] px-4 py-3">
            <span className="text-[12px] font-bold uppercase tracking-wide text-emerald-200">Costo directo</span>
            <span className="font-mono text-base font-extrabold text-emerald-300">{cop(direct)}</span>
          </div>
        </div>

        {/* Takeoff por material (6D): cantidades exactas + CO₂ + valor parcial */}
        <div className="mt-6 overflow-hidden rounded-2xl border border-white/[0.07]">
          <div className="flex items-center justify-between border-b border-white/[0.07] bg-white/[0.03] px-4 py-3">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-300">🌱 Takeoff por material · 6D Sostenibilidad</p>
            <p className="text-[10px] text-slate-500">valor de material = referencia parcial, sin mano de obra</p>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="text-[10px] uppercase tracking-wide text-slate-500">
              <tr><th className="px-4 py-2.5">Material</th><th className="px-2 py-2.5">Cantidad</th><th className="px-2 py-2.5">Valor material</th><th className="px-2 py-2.5">CO₂e</th><th className="px-4 py-2.5">Recuperable</th></tr>
            </thead>
            <tbody>
              {v.lines.map((l, i) => (
                <tr key={i} className="border-t border-white/[0.05] text-slate-300 transition hover:bg-white/[0.02]" title={l.detail}>
                  <td className="px-4 py-2">{l.material}<span className="ml-2 text-[9px] uppercase text-slate-600">{l.category}</span></td>
                  <td className="px-2 py-2 font-mono text-slate-400">{l.qty} {l.unit}</td>
                  <td className="px-2 py-2 font-mono">{l.totalCOP ? cop(l.totalCOP) : <span className="text-slate-600">sin ref.</span>}</td>
                  <td className="px-2 py-2 font-mono text-slate-400">{l.co2eKg ? l.co2eKg.toLocaleString("es-CO") + " kg" : "—"}</td>
                  <td className="px-4 py-2 font-mono text-emerald-300/80">{l.reuseValueCOP + l.recycleValueCOP ? cop(l.reuseValueCOP + l.recycleValueCOP) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-5 rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.05] p-5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-300">🧰 Recomendaciones de circularidad (por valor recuperable)</p>
          <ul className="mt-2.5 space-y-2 text-[13px] leading-relaxed text-slate-300">{recs.map((r, i) => <li key={i}>{r}</li>)}</ul>
        </div>
        <p className="mt-4 text-[10px] text-slate-600">
          Takeoff determinístico. El presupuesto usa los APU de la cadena de obra (materiales + mano de obra). El "valor material" de la tabla es una referencia parcial: {v.lines.length - priced} de {v.lines.length} materiales aún no tienen precio de referencia. Factores EPD genéricos LATAM — para licencia, EPD específicos del fabricante.
        </p>
      </div>
    </div>
  );
}
