"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatCOP } from "@/lib/prices";

type PriceRow = { code: string | null; name: string; unit: string; priceCop: number; category: string };

/** Fases reales del generador y cuánto suele durar cada una (segundos). El avance es por tiempo, no un % inventado. */
const PHASES: Array<{ label: string; secs: number }> = [
  { label: "Leyendo lo que pediste y el oficio", secs: 4 },
  { label: "Desglosando materiales, mano de obra y equipos", secs: 10 },
  { label: "Cruzando cada renglón con la base de precios", secs: 10 },
  { label: "Revisando cantidades, unidades y rendimientos", secs: 9 },
  { label: "Armando AIU, IVA y el desglose por capítulos", secs: 9 },
];
const TOTAL = PHASES.reduce((s, p) => s + p.secs, 0);

/** Productos típicos por oficio: se usan para elegir qué precios de la base se van mostrando. */
const TRADE_WORDS: Record<string, string[]> = {
  pintura: ["pintor", "pintura", "vinil", "esmalte", "masilla", "estuco", "sellador", "imprim", "rodillo", "brocha", "lija", "bandeja", "andamio"],
  carpinteria: ["carpintero", "madera", "tabla", "tablero", "plywood", "tornillo", "bisagra", "cerradura", "pegante", "laca", "lija"],
  "remodelacion": ["albañil", "cemento", "mortero", "arena", "pintor", "pintura", "porcelanato", "cerám", "adhesivo", "ladrillo"],
  "obra_gris": ["albañil", "ladrillo", "bloque", "cemento", "mortero", "arena", "gravilla", "acero", "ferrajista", "mezcladora"],
  plomeria: ["fontanero", "plomero", "pvc", "tubo", "codo", "tee", "sifón", "llave", "sanitario", "lavamanos", "ducha"],
  electricidad: ["electricista", "cable", "conduit", "breaker", "tomacorriente", "interruptor", "caja", "tablero", "panel", "varilla"],
  drywall: ["tornillo", "cinta", "masilla", "lámina", "fibrocemento", "perfil", "andamio", "ayudante"],
  obra_total: ["maestro", "oficial", "albañil", "cemento", "acero", "ladrillo", "arena", "gravilla", "formalet", "pintura"],
};
const FALLBACK_WORDS = ["cemento", "arena", "acero", "ladrillo", "pintura", "albañil", "oficial", "ayudante"];

const TIPS: Array<{ title: string; body: string }> = [
  { title: "AIU no es lo mismo que IVA", body: "AIU (administración, imprevistos y utilidad) es tu margen. El IVA del 19% se calcula después, sobre costo + AIU. Se editan los tres porcentajes en cada partida." },
  { title: "El jornal se cobra por rendimiento", body: "Un pintor rinde unas dos manos en 25–30 m² al día. ObraHub revisa que ningún renglón cobre un día completo de trabajo por cada m²." },
  { title: "Todo se puede editar", body: "Cuando salga el presupuesto, abre cualquier partida: quita el andamio, cambia la pintura o ajusta una cantidad y el total se recalcula al instante." },
  { title: "Cotización con validez", body: "Los precios de los materiales cambian mes a mes. Envía la cotización con 15 días de validez para no quedarte corto si el cliente tarda en decidir." },
  { title: "Firma digital", body: "El cliente firma desde el enlace con su nombre, cédula y la huella del dedo. Ves quién aprobó en el menú Más → Firmas recibidas." },
  { title: "El cronograma viene solo", body: "Al enviar la cotización por WhatsApp se adjunta el cronograma de obra en PDF, calculado con las mismas partidas." },
  { title: "Anticipo para materiales", body: "Pide un anticipo antes de comprar material: es lo habitual en obra menor y evita pagar de tu bolsillo si el cliente se arrepiente." },
  { title: "Precios de referencia", body: "Los precios que ves aquí salen de la base de ObraHub. Ajusta a tu ciudad en cada renglón antes de enviar: cada región tiene su propio costo." },
];

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const cop = (n: number) => formatCOP(n);

let priceCache: Promise<PriceRow[]> | null = null;
function loadPrices(): Promise<PriceRow[]> {
  if (!priceCache) {
    priceCache = fetch("/api/prices/base", { cache: "force-cache" })
      .then(async (r) => (r.ok ? ((await r.json()).items as PriceRow[]) : []))
      .catch(() => [] as PriceRow[]);
    // si falló, se reintenta en la siguiente generación
    priceCache.then((rows) => { if (rows.length === 0) priceCache = null; });
  }
  return priceCache;
}

/**
 * 🎬 Espera viva del presupuesto APU.
 * Muestra las fases reales del generador con el tiempo transcurrido, precios REALES de la
 * base relacionados con el oficio (no cifras inventadas) y datos útiles del presupuestador.
 */
export function ApuLiveStage({ prompt = "", trade = "" }: { prompt?: string; trade?: string }) {
  const [elapsed, setElapsed] = useState(0);
  const [prices, setPrices] = useState<PriceRow[]>([]);
  const [tickerIdx, setTickerIdx] = useState(0);
  const [tipIdx, setTipIdx] = useState(0);
  const start = useRef(Date.now());

  useEffect(() => {
    start.current = Date.now();
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - start.current) / 1000)), 500);
    const k = setInterval(() => setTickerIdx((i) => i + 1), 1300);
    const d = setInterval(() => setTipIdx((i) => (i + 1) % TIPS.length), 6500);
    let alive = true;
    loadPrices().then((rows) => { if (alive) setPrices(rows); });
    return () => { clearInterval(t); clearInterval(k); clearInterval(d); alive = false; };
  }, []);

  // Orden de los precios: primero los del oficio y de lo que escribió el usuario, luego el resto
  const ordered = useMemo(() => {
    const words = [...(TRADE_WORDS[trade] ?? []), ...norm(prompt).split(/[^a-zñ]+/).filter((w) => w.length >= 4)];
    const score = (p: PriceRow) => {
      const n = norm(p.name);
      let s = 0;
      for (const w of words) if (w.length >= 4 && n.includes(norm(w))) s += w.length >= 6 ? 3 : 2;
      return s;
    };
    const relevant = prices.filter((p) => score(p) > 0).sort((a, b) => score(b) - score(a));
    // los jornales del oficio encabezan; si hay suficientes ítems del oficio no se muestran productos ajenos
    const labor = relevant.filter((p) => p.category === "labor");
    const propios = [...labor, ...relevant.filter((p) => p.category !== "labor")];
    if (propios.length >= 4) return propios;
    const resto = prices.filter((p) => score(p) === 0).sort(() => Math.random() - 0.5).slice(0, 14 - propios.length);
    return [...propios, ...resto];
  }, [prices, prompt, trade]);
  const current = ordered.length > 0 ? ordered[tickerIdx % ordered.length] : null;
  const recent = ordered.length > 0 ? [1, 2, 3].map((k) => ordered[(tickerIdx - k + ordered.length * 3) % ordered.length]) : [];

  // fase según el tiempo (si tarda más que lo normal, se queda en la última con un aviso)
  let acc = 0, phase = 0;
  for (let i = 0; i < PHASES.length; i++) { if (elapsed >= acc) phase = i; acc += PHASES[i].secs; }
  const overdue = elapsed > TOTAL + 15;
  const tip = TIPS[tipIdx % TIPS.length];

  return (
    <div className="mx-auto w-full max-w-md overflow-hidden rounded-2xl border border-emerald-400/25 bg-[#070e1c]/95 text-left shadow-2xl">
      {/* Encabezado con cronómetro */}
      <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-300">Armando tu presupuesto</p>
          <p className="mt-0.5 text-[11px] text-slate-400">{overdue ? "Este es más grande de lo normal: sigue en curso" : `Suele tardar unos ${TOTAL} segundos`}</p>
        </div>
        <span className="rounded-lg bg-white/5 px-2.5 py-1 font-mono text-xs text-slate-300 tabular-nums">{elapsed}s</span>
      </div>

      <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        {/* Fases reales */}
        <ol className="space-y-2">
          {PHASES.map((p, i) => {
            const done = i < phase, active = i === phase;
            return (
              <li key={p.label} className={`flex items-start gap-2 text-[11.5px] leading-snug transition-all duration-500 ${done ? "text-emerald-200" : active ? "text-white" : "text-slate-600"}`}>
                <span className={`mt-px flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] ${done ? "bg-emerald-500/25 text-emerald-300" : active ? "bg-emerald-400 text-slate-950" : "bg-white/5 text-slate-600"}`}>
                  {done ? "✓" : active ? <span className="h-1.5 w-1.5 animate-ping rounded-full bg-slate-950" /> : i + 1}
                </span>
                <span className={active ? "font-semibold" : ""}>{p.label}</span>
              </li>
            );
          })}
        </ol>

        {/* Precios reales de la base, relacionados con el oficio */}
        <div className="rounded-xl border border-white/[0.07] bg-black/25 p-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Consultando la base de precios</p>
          {current ? (
            <div key={tickerIdx} className="ob-fade-up mt-2">
              <p className="text-xs font-semibold text-white">{current.name}</p>
              <p className="font-mono text-sm font-bold text-emerald-300">{cop(current.priceCop)} <span className="text-[10px] font-medium text-slate-400">/ {current.unit}</span></p>
            </div>
          ) : (
            <div className="mt-2 space-y-1.5">
              <div className="h-3 w-4/5 animate-pulse rounded bg-white/10" />
              <div className="h-3 w-2/5 animate-pulse rounded bg-white/10" />
            </div>
          )}
          <ul className="mt-2 space-y-1 border-t border-white/[0.06] pt-2">
            {recent.map((p, i) => (
              <li key={`${p.code}-${i}`} className="flex items-baseline justify-between gap-2 text-[10.5px] text-slate-500">
                <span className="min-w-0 truncate">{p.name}</span>
                <span className="shrink-0 font-mono">{cop(p.priceCop)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Dato del presupuestador */}
      <div className="border-t border-white/[0.06] bg-emerald-500/[0.06] px-4 py-3">
        <p key={tipIdx} className="ob-fade">
          <span className="text-[11px] font-bold text-emerald-200">💡 {tip.title}</span>
          <span className="mt-0.5 block text-[11px] leading-snug text-slate-300">{tip.body}</span>
        </p>
      </div>
    </div>
  );
}
