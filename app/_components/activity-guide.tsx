"use client";

import { activityGuide } from "@/lib/schedule/howto";

/**
 * 📘 «Cómo se hace esta actividad» — guía paso a paso en palabras simples para
 * quien ejecuta la obra y no sabe leer planos. Sale de la misma base que el
 * PDF del cronograma y el enlace del cliente (lib/schedule/howto.ts).
 */
export function ActivityGuidePanel({ name, qty, unit }: { name: string; qty?: number; unit?: string }) {
  const g = activityGuide({ name, qty, unit });
  if (!g) return null;
  const Section = ({ title, items, color, numbered }: { title: string; items: string[]; color: string; numbered?: boolean }) =>
    items.length > 0 ? (
      <div>
        <p className={`mb-1 text-[10px] font-bold uppercase tracking-wide ${color}`}>{title}</p>
        <ol className="space-y-1">
          {items.map((it, i) => (
            <li key={i} className="flex gap-2 text-[11.5px] leading-snug text-slate-300">
              {numbered ? (
                <span className="mt-px flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-sky-500/20 text-[9px] font-bold text-sky-300">{i + 1}</span>
              ) : (
                <span className={`shrink-0 ${color}`}>–</span>
              )}
              <span>{it}</span>
            </li>
          ))}
        </ol>
      </div>
    ) : null;

  return (
    <details className="mt-3 rounded-xl border border-sky-500/25 bg-sky-500/[0.06] p-3" open>
      <summary className="cursor-pointer list-none text-xs font-bold text-sky-200">📘 Cómo hacer esta actividad, paso a paso</summary>
      <p className="mt-0.5 text-[10.5px] text-slate-400">Guía en palabras simples. Dónde se hace la señala el maestro o el ingeniero en el plano o en la obra.</p>
      <p className="mt-2 text-xs leading-snug text-slate-200">{g.queEs}</p>
      <p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Oficio: {g.oficio}</p>

      <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
        <Section title="Qué necesitas" items={g.necesitas} color="text-slate-400" />
        <Section title="Cómo saber que quedó bien" items={g.listo} color="text-emerald-400" />
      </div>
      <div className="mt-3">
        <Section title="Paso a paso" items={g.pasos} color="text-sky-300" numbered />
      </div>
      <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
        <Section title="Errores que no debes cometer" items={g.errores} color="text-rose-400" />
        <Section title="Recomendaciones" items={g.consejos} color="text-amber-300" />
      </div>
      {g.advertencia && (
        <p className="mt-3 rounded-lg bg-amber-500/10 px-2.5 py-2 text-[11px] leading-snug text-amber-200">⚠️ {g.advertencia}</p>
      )}
    </details>
  );
}
