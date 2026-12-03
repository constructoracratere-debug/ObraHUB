"use client";

import { useEffect, useState } from "react";

type StageMode = "plan" | "ifc" | "budget";

const STEPS: Record<StageMode, string[]> = {
  plan: [
    "Trazando ejes estructurales NSR-10 Título E (≤ 4.0 m)…",
    "Dibujando muros perimetrales y extracciones de volumen…",
    "Abriendo vanos de puertas, ventanales y patio de luz…",
    "Ajustando cotas, circulaciones y ventilación cruzada…",
    "Verificando áreas, retiros y cumplimiento normativo…",
  ],
  ifc: [
    "Desplantando excavación y zapatas aisladas (Df = 1.50 m)…",
    "Armando columnas de confinamiento y vigas de amarre…",
    "Levantando mampostería H-10 y muros de fachada…",
    "Montando cerchas, cubierta, canaletas y bajantes…",
    "Trazando redes hidrosanitarias RAS y eléctricas RETIE…",
  ],
  budget: [
    "Extrayendo cantidades geométricas y rendimientos en obra…",
    "Consultando precios unitarios 2026 (COP) por capítulo…",
    "Calculando mano de obra, equipos y desperdicios reales…",
    "Verificando cumplimiento normativo (NSR-10 · RETIE · RAS)…",
    "Consolidando AIU, IVA y ordenando capítulos APU…",
  ],
};

/**
 * 🎬 EMBLEMA OBRAHUB — Carga viva animada.
 * En vez de spinners aburridos, muestra visualmente cómo el sistema dibuja la planta
 * línea tras línea, ensambla el modelo 3D por capas o construye el presupuesto APU en vivo.
 */
export function LiveBuildStage({
  mode,
  title,
}: {
  mode: StageMode;
  title?: string;
}) {
  const [tick, setTick] = useState(0);
  const steps = STEPS[mode];

  useEffect(() => {
    const id = setInterval(() => setTick((t) => (t + 1) % 100), 650);
    return () => clearInterval(id);
  }, []);

  const stepIdx = Math.floor(tick / 3) % steps.length;
  const pct = Math.min(96, 14 + ((tick * 7) % 83));

  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-emerald-400/25 bg-[#070e1c]/95 p-5 text-center shadow-2xl backdrop-blur">
      {title && <p className="mb-3 text-xs font-bold uppercase tracking-wider text-emerald-300">{title}</p>}

      {mode === "plan" && (
        <svg viewBox="0 0 260 150" className="h-36 w-64">
          <defs>
            <pattern id="grid-live" width="16" height="16" patternUnits="userSpaceOnUse">
              <path d="M 16 0 L 0 0 0 16" fill="none" stroke="rgba(56,189,248,0.12)" strokeWidth="0.6" />
            </pattern>
          </defs>
          <rect width="260" height="150" fill="url(#grid-live)" rx="8" />
          {/* Ejes */}
          <line x1="30" y1="20" x2="30" y2="130" stroke="#38bdf8" strokeDasharray="4 3" strokeWidth="0.8" opacity={stepIdx >= 0 ? 0.6 : 0.1} />
          <line x1="130" y1="20" x2="130" y2="130" stroke="#38bdf8" strokeDasharray="4 3" strokeWidth="0.8" opacity={stepIdx >= 0 ? 0.6 : 0.1} />
          <line x1="220" y1="20" x2="220" y2="130" stroke="#38bdf8" strokeDasharray="4 3" strokeWidth="0.8" opacity={stepIdx >= 0 ? 0.6 : 0.1} />
          {/* Muros en L dibujándose */}
          <path
            d="M 40 30 L 210 30 L 210 120 L 130 120 L 130 85 L 40 85 Z"
            fill="rgba(16,185,129,0.08)"
            stroke="#34d399"
            strokeWidth="3"
            strokeDasharray="600"
            strokeDashoffset={Math.max(0, 600 - ((tick % 12) + 1) * 55)}
            style={{ transition: "stroke-dashoffset 0.55s ease" }}
          />
          {/* Muros interiores */}
          {stepIdx >= 2 && (
            <>
              <line x1="130" y1="30" x2="130" y2="85" stroke="#a7f3d0" strokeWidth="2" />
              <rect x="82" y="28" width="28" height="4" fill="#38bdf8" />
              <rect x="160" y="118" width="32" height="4" fill="#38bdf8" />
            </>
          )}
          {/* Cursor de dibujo vivo */}
          <circle
            cx={40 + ((tick * 37) % 170)}
            cy={30 + ((tick * 23) % 85)}
            r="3.5"
            fill="#facc15"
            style={{ transition: "all 0.55s ease" }}
          />
        </svg>
      )}

      {mode === "ifc" && (
        <svg viewBox="0 0 240 150" className="h-36 w-60">
          {/* Base / Zapatas */}
          <polygon points="120,132 45,98 120,64 195,98" fill="#1e293b" stroke="#475569" strokeWidth="1" />
          {/* Columnas */}
          {stepIdx >= 1 && (
            <g stroke="#94a3b8" strokeWidth="3">
              <line x1="65" y1="98" x2="65" y2="56" />
              <line x1="120" y1="122" x2="120" y2="80" />
              <line x1="175" y1="98" x2="175" y2="56" />
              <line x1="120" y1="74" x2="120" y2="34" />
            </g>
          )}
          {/* Muros */}
          {stepIdx >= 2 && (
            <>
              <polygon points="65,98 120,122 120,80 65,56" fill="#eae6de" fillOpacity="0.92" stroke="#334155" strokeWidth="1" />
              <polygon points="120,122 175,98 175,56 120,80" fill="#cbd5e1" fillOpacity="0.92" stroke="#334155" strokeWidth="1" />
              <polygon points="82,92 106,102 106,82 82,72" fill="#38bdf8" fillOpacity="0.7" />
            </>
          )}
          {/* Cubierta */}
          {stepIdx >= 3 && (
            <polygon points="120,24 55,56 120,84 185,56" fill="#9a4a33" fillOpacity="0.95" stroke="#fde68a" strokeWidth="1" />
          )}
          {/* Redes MEP */}
          {stepIdx >= 4 && (
            <path d="M 75 94 L 120 114 L 165 94" fill="none" stroke="#38bdf8" strokeWidth="2.2" strokeDasharray="4 2" />
          )}
        </svg>
      )}

      {mode === "budget" && (
        <div className="w-full max-w-sm space-y-1.5 text-left">
          {[
            { name: "01 · Preliminares & Demolición", cop: "COP $1.850.000" },
            { name: "02 · Estructura / Mampostería", cop: "COP $14.200.000" },
            { name: "03 · Redes RAS & RETIE", cop: "COP $4.680.000" },
            { name: "04 · Acabados, Carpintería & Pintura", cop: "COP $9.450.000" },
          ].map((row, idx) => {
            const active = idx <= stepIdx;
            return (
              <div
                key={row.name}
                className={`flex items-center justify-between rounded-lg px-3 py-1.5 text-[11px] transition-all duration-500 ${
                  active ? "translate-x-0 bg-emerald-500/15 text-emerald-100 opacity-100" : "-translate-x-2 bg-white/[0.02] text-slate-600 opacity-35"
                }`}
              >
                <span className="font-medium">{active ? "✓" : "○"} {row.name}</span>
                <span className="font-mono font-bold text-emerald-300">{active ? row.cop : "…"}</span>
              </div>
            );
          })}
        </div>
      )}

      {/* Barra de progreso viva + texto de fase */}
      <div className="mt-3.5 w-full max-w-sm">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-teal-300 to-sky-400 transition-all duration-500"
            style={{ width: `${pct}%` }}
          />
        </div>
        <p className="mt-2 text-[11.5px] font-medium text-slate-200">{steps[stepIdx]}</p>
      </div>
    </div>
  );
}
