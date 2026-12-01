"use client";

import { useEffect, useMemo, useState } from "react";

type MaintenanceCategory =
  | "Estructura"
  | "Cubierta e Impermeabilización"
  | "Fachada y Muros"
  | "Hidrosanitario"
  | "Eléctrico (RETIE)"
  | "Guadua / Madera / Acero"
  | "Acabados y Equipos";

type MaintenanceItem = {
  id: string;
  category: MaintenanceCategory;
  element: string;
  lifespanYears: number;
  intervalMonths: number;
  recommendation: string;
  warningSign: string;
};

const DEFAULT_MANUAL: MaintenanceItem[] = [
  {
    id: "est-concreto",
    category: "Estructura",
    element: "Columnas, vigas de confinamiento y cimentación (concreto 3000 PSI)",
    lifespanYears: 50,
    intervalMonths: 60,
    recommendation: "Inspección visual de fisuras >0.3 mm, humedad por capilaridad o acero expuesto. Sellar fisuras con resina epóxica si aparecen.",
    warningSign: "Grietas diagonales en muros de carga o desprendimiento de recubrimiento.",
  },
  {
    id: "est-escalera",
    category: "Estructura",
    element: "Escalera monolítica en concreto y pasamanos",
    lifespanYears: 50,
    intervalMonths: 24,
    recommendation: "Revisar anclajes de pasamanos, antideslizantes en narices de peldaño y ausencia de fisuras en la garganta.",
    warningSign: "Pasamanos flojo o desgaste severo en bordes de peldaño.",
  },
  {
    id: "cub-teja",
    category: "Cubierta e Impermeabilización",
    element: "Cubierta (teja / faldones) y canales de aguas lluvias",
    lifespanYears: 20,
    intervalMonths: 6,
    recommendation: "Limpieza de hojas y sedimentos en canales y bajantes antes de cada temporada de lluvias; revisar fijaciones y traslapos.",
    warningSign: "Goteras, rebose de canales o manchas de humedad en cielo raso.",
  },
  {
    id: "cub-imperm",
    category: "Cubierta e Impermeabilización",
    element: "Impermeabilización de placas, terrazas y zonas húmedas",
    lifespanYears: 10,
    intervalMonths: 24,
    recommendation: "Aplicar pintura reflectiva/elastómero de mantenimiento y verificar sellos en sifones y remates contra muros.",
    warningSign: "Ampollamiento de manto asfáltico o filtraciones en cielo raso inferior.",
  },
  {
    id: "fac-pintura",
    category: "Fachada y Muros",
    element: "Pañete, estuco y pintura exterior acrílica",
    lifespanYears: 15,
    intervalMonths: 36,
    recommendation: "Lavado suave de fachada y repinte con pintura acrílica hidrorepelente cada 3 años para proteger el pañete y la mampostería.",
    warningSign: "Eflorescencias (salitre blanco), descascaramiento o moho.",
  },
  {
    id: "hid-aparatos",
    category: "Hidrosanitario",
    element: "Sanitarios, lavamanos, griferías y sifones (RAS)",
    lifespanYears: 15,
    intervalMonths: 12,
    recommendation: "Revisar empaques, válvulas de llenado, sellos de silicona en duchas/mesones y limpieza de trampas de grasa y sifones.",
    warningSign: "Fugas lentas en cisterna, aumento en factura de agua o malos olores.",
  },
  {
    id: "hid-tanque",
    category: "Hidrosanitario",
    element: "Tanque de reserva de agua potable y motobomba",
    lifespanYears: 20,
    intervalMonths: 6,
    recommendation: "Lavado y desinfección semestral del tanque (norma sanitaria); revisar flotador, cheque y presión de bomba.",
    warningSign: "Sedimentos en el agua o arranques continuos de la bomba.",
  },
  {
    id: "ele-tablero",
    category: "Eléctrico (RETIE)",
    element: "Tablero de distribución, breakers, diferenciales GFCI y puesta a tierra",
    lifespanYears: 25,
    intervalMonths: 12,
    recommendation: "Probar botón TEST de tomacorrientes/diferenciales 30 mA cada 6 meses; reapriete anual de bornes y revisión de puesta a tierra por electricista certificado.",
    warningSign: "Disparo frecuente de breakers, calentamiento en tapas o chispazos.",
  },
  {
    id: "gua-madera",
    category: "Guadua / Madera / Acero",
    element: "Guadua preservada / Timberframe / Herrajes metálicos (Skill 0.0)",
    lifespanYears: 25,
    intervalMonths: 18,
    recommendation: "Aplicar inmunizante + aceite/barniz con filtro UV cada 18–24 meses; revisar apriete de pernos y pintura anticorrosiva en pletinas A36.",
    warningSign: "Decoloración gris por sol, presencia de polilla o óxido en pletinas.",
  },
  {
    id: "aca-carp",
    category: "Acabados y Equipos",
    element: "Puertas, ventanas (aluminio/PVC) y sellos perimetrales",
    lifespanYears: 20,
    intervalMonths: 12,
    recommendation: "Lubricar bisagras y rieles, limpiar drenajes de ventanas y renovar cordón de silicona exterior si se cuartea.",
    warningSign: "Filtración de agua lluvia por marcos o dificultad al cerrar.",
  },
];

function addMonthsIso(baseIso: string, months: number): string {
  const d = new Date(baseIso + "T00:00:00");
  if (Number.isNaN(d.getTime())) return baseIso;
  d.setMonth(d.getMonth() + months);
  return d.toISOString().slice(0, 10);
}

export function MaintenanceTool({ projectSlug, projectName }: { projectSlug: string; projectName: string }) {
  const storageKey = `obrahub-7d-${projectSlug}`;
  const [deliveryDate, setDeliveryDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [doneMap, setDoneMap] = useState<Record<string, string>>({});
  const [catFilter, setCatFilter] = useState<string>("Todas");

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.deliveryDate) setDeliveryDate(parsed.deliveryDate);
        if (parsed.doneMap) setDoneMap(parsed.doneMap);
      }
    } catch { /* ignore */ }
  }, [storageKey]);

  const persist = (nextDate: string, nextDone: Record<string, string>) => {
    setDeliveryDate(nextDate);
    setDoneMap(nextDone);
    try { localStorage.setItem(storageKey, JSON.stringify({ deliveryDate: nextDate, doneMap: nextDone })); } catch { /* ignore */ }
  };

  const categories = useMemo(() => ["Todas", ...Array.from(new Set(DEFAULT_MANUAL.map((i) => i.category)))], []);
  const items = useMemo(
    () => (catFilter === "Todas" ? DEFAULT_MANUAL : DEFAULT_MANUAL.filter((i) => i.category === catFilter)),
    [catFilter],
  );

  const toggleDone = (id: string) => {
    const today = new Date().toISOString().slice(0, 10);
    const next = { ...doneMap };
    if (next[id]) delete next[id];
    else next[id] = today;
    persist(deliveryDate, next);
  };

  const doneCount = Object.keys(doneMap).length;

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#060b16] text-slate-100">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-[#0a1224] px-4 py-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-widest text-teal-300">7D BIM · Operación y Mantenimiento</p>
          <h2 className="text-base font-semibold text-white">📘 Manual del Edificio — {projectName || projectSlug}</h2>
          <p className="text-xs text-slate-400">
            Como el manual de un vehículo: vida útil estimada, cada cuántos meses/años toca mantenimiento y seguimiento post-entrega.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 rounded-lg bg-white/[0.05] px-2.5 py-1.5 text-xs text-slate-300 ring-1 ring-white/10">
            <span>📅 Entrega obra:</span>
            <input
              type="date"
              value={deliveryDate}
              onChange={(e) => persist(e.target.value, doneMap)}
              className="bg-transparent font-mono text-emerald-300 outline-none"
            />
          </label>
          <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-400/30">
            ✓ {doneCount}/{DEFAULT_MANUAL.length} verificados
          </span>
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded-lg bg-teal-500/20 px-3 py-1.5 text-xs font-bold text-teal-200 ring-1 ring-teal-400/35 hover:bg-teal-500/30"
          >
            🖨️ Imprimir / Guardar PDF
          </button>
        </div>
      </div>

      {/* Category filter */}
      <div className="flex flex-wrap gap-1.5 border-b border-white/[0.06] bg-[#070d1a] px-4 py-2">
        {categories.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCatFilter(c)}
            className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
              catFilter === c
                ? "bg-teal-500/25 text-teal-200 ring-1 ring-teal-400/40"
                : "bg-white/[0.04] text-slate-400 hover:bg-white/[0.08] hover:text-slate-200"
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      {/* Cards */}
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {items.map((it) => {
            const lastDone = doneMap[it.id];
            const nextDate = addMonthsIso(lastDone || deliveryDate, it.intervalMonths);
            const freqLabel = it.intervalMonths >= 12
              ? `Cada ${it.intervalMonths / 12} ${it.intervalMonths === 12 ? "año" : "años"}`
              : `Cada ${it.intervalMonths} meses`;
            return (
              <div key={it.id} className="rounded-xl border border-white/[0.08] bg-[#0a1224] p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-teal-300">{it.category}</span>
                    <h3 className="mt-0.5 text-sm font-semibold text-white">{it.element}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleDone(it.id)}
                    className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-bold ring-1 transition ${
                      lastDone
                        ? "bg-emerald-500/20 text-emerald-200 ring-emerald-400/40"
                        : "bg-white/[0.05] text-slate-300 ring-white/10 hover:bg-white/10"
                    }`}
                  >
                    {lastDone ? `✓ Hecho (${lastDone})` : "Marcar realizado"}
                  </button>
                </div>

                <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
                  <span className="rounded-md bg-white/[0.05] px-2 py-1 text-slate-300">
                    ⏳ Vida útil: <strong className="text-white">{it.lifespanYears} años</strong>
                  </span>
                  <span className="rounded-md bg-white/[0.05] px-2 py-1 text-slate-300">
                    🔧 Frecuencia: <strong className="text-amber-200">{freqLabel}</strong>
                  </span>
                  <span className="rounded-md bg-teal-500/15 px-2 py-1 text-teal-200">
                    📅 Próximo: <strong className="font-mono">{nextDate}</strong>
                  </span>
                </div>

                <p className="mt-2.5 text-xs leading-relaxed text-slate-300">
                  <strong className="text-slate-200">Recomendación:</strong> {it.recommendation}
                </p>
                <p className="mt-1.5 text-[11px] text-amber-300/90">
                  ⚠️ <strong>Señal de alerta:</strong> {it.warningSign}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
