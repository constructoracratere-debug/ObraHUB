/**
 * 🚀 CADENA DE OBRA — el modelo manda, los números se derivan.
 *
 * Del MISMO FloorPlan que dibuja los planos 2D y escribe el IFC 3D:
 *   takeoff (cantidades) → presupuesto APU (COP + AIU) → cronograma
 *   (fechas, dependencias, rendimientos) → insumos de bitácora.
 * TODO determinístico: misma entrada, mismo presupuesto y mismo
 * cronograma — auditable línea por línea, cero alucinación.
 *
 * Ratios mano de obra/equipo por categoría: APU regionales promedio
 * (cuadrilla 4 oficiales + 4 ayudantes, rendimientos SISDEN/S10 tipo).
 * AIU colombiano estándar: A 10% · I 3% · U 10%.
 */
import type { FloorPlan } from "./design/schema";
import { takeoff, type TakeoffLine } from "./passport/takeoff";
import { calcularAiuIva } from "./prices/aiu-iva";
import { priceOf as _priceOf, type PriceLine } from "./passport/price-table";
import type { APUBudget, APUItem, APULineItem } from "./budget";
import { OFFICIAL_SOURCE, OFFICIAL_UPDATE, REFERENCE_LABEL, officialApu, officialForLine, officialLabel, officialMepItems, fuentesDe, type PriceFuentes } from "./prices/official-apu";
import { activityGuide, type ActivityGuide, type GuideMaterial } from "./schedule/howto";

const r0 = (n: number) => Math.round(n);
const r2 = (n: number) => Math.round(n * 100) / 100;
/** Unidad del renglón escrita como la partida (m²/m³): si difiere, el sanitizador la lee como total del trabajo. */
const lu = (u: string) => u.replace(/^m2$/, "m²").replace(/^m3$/, "m³");

// Precio por SINÓNIMOS desde la tabla en runtime (lib/passport/price-table.ts):
// la misma función que usa el importador de listas del proveedor.
const priceOf = (material: string, unit?: string): PriceLine => _priceOf(material, unit);

/** % mano de obra y equipo sobre materiales por categoría (APU regional). */
const LABOR: Record<TakeoffLine["category"], { mo: number; eq: number }> = {
  estructura: { mo: 0.55, eq: 0.22 },
  mamposteria: { mo: 0.65, eq: 0.05 },
  carpinteria: { mo: 0.35, eq: 0.02 },
  acabados: { mo: 0.55, eq: 0.03 },
  cubiertas: { mo: 0.45, eq: 0.08 },
};

/** Rendimiento por MATERIAL (unidades homogéneas — jamás sumar und+m³+m²).
 *  Cuadrilla estándar: 1 oficial + 2 ayudantes por frente.
 *  [regex, unidades/día, rotulo del rendimiento]. NOTA: rendimientos de
 *  referencia (práctica de obra CO), NO de una norma — ajustar por cuadrilla. */
const ITEM_RATE: Array<[RegExp, number, string]> = [
  [/localizaci|replanteo/i, 250, "250 m²/día (topografía)"],
  [/cerca|cerramiento/i, 40, "40 ml/día"],
  [/excavaci/i, 12, "12 m³/día (retro + cuadrilla)"],
  [/zapata/i, 6, "6 m³/día (fundida zapatas)"],
  [/viga de cimentaci/i, 8, "8 ml/día (formale + fundida)"],
  [/solado|nivelaci/i, 30, "30 m²/día"],
  [/pedestal/i, 10, "10 und/día"],
  [/placa|contrapiso/i, 40, "40 m²/día (fundida placa)"],
  [/estructura met[aá]lica|riostra/i, 600, "600 kg/día (montaje metálico)"],
  [/pintura.*estructura met/i, Infinity, "incluida en el montaje"],
  [/steel deck|losa aligerada/i, 60, "60 m²/día (deck + fundida)"],
  [/malla electrosoldada/i, Infinity, "incluida en la losa"],
  [/dry ?wall|tablero yeso/i, 25, "25 m²/día (drywall)"],
  [/bloquel/i, 12, "12 m²/día (bloquelón)"],
  [/ladrillo/i, 800, "800 ladrillos/día"],
  [/mamposter/i, 12, "12 m²/día (mampostería)"],
  [/mortero de pega/i, Infinity, "incluido en muro"],
  [/acero/i, 150, "150 kg/día (armadora)"],
  [/fleje|estribo/i, Infinity, "incluido en columna"],
  [/DAL/i, Infinity, "incluido en muro"],
  [/alambre/i, Infinity, "incluido en armadora"],
  [/columna/i, 4, "4 m³/día (fundida columnas)"],
  [/viga/i, 6, "6 ml/día (fundida vigas)"],
  [/losa|entrepiso/i, 35, "35 m²/día (fundida losa)"],
  [/escalera/i, 3, "3 ml/día"],
  [/pañete|repello/i, 28, "28 m²/día (pañetero)"],
  [/estuco/i, 32, "32 m²/día (estucador)"],
  [/pintura/i, 40, "40 m²/día (pintor, 2 manos)"],
  [/impermeabiliz/i, 60, "60 m²/día (impermeabilización)"],
  [/cercha|cumbrera/i, 20, "20 m²/día (estructura de cubierta)"],
  [/cubierta|teja/i, 25, "25 m²/día (tejador)"],
  [/puerta/i, 3, "3 und/día (carpintero)"],
  [/ventana/i, 4, "4 m²/día"],
  [/cer[áa]mica/i, 30, "30 m²/día"],
  [/acabado piso/i, 30, "30 m²/día"],
  [/tuber|tubo|desag|alimentaci|sif|registro/i, 35, "35 ml/día (plomero)"],
  [/cable|conduct|circuito/i, 60, "60 ml/día (electricista)"],
  [/tablero|interruptor|tomacorriente|break|diferencial/i, 12, "12 und/día (electricista)"],
  [/sanitario|lavamanos|ducha|lavaplatos|lavadero/i, 6, "6 und/día (plomero)"],
  [/aseo|limpieza/i, 120, "120 m²/día"],
];

const AIU = { administracion: 10, imprevistos: 3, utilidad: 10 };

/** Un capítulo por categoría de takeoff + preliminares derivados del área. */
const CHAPTER_OF: Record<TakeoffLine["category"], string> = {
  estructura: "3. Estructura",
  mamposteria: "4. Mampostería",
  carpinteria: "7. Carpintería",
  acabados: "8. Acabados",
  cubiertas: "5. Cubiertas",
};

export type ChainBudget = {
  budget: APUBudget;
  lines: Array<{ chapter: string; material: string; unit: string; qty: number; unitPrice: number; source: string }>;
  /** de dónde salen los precios del presupuesto medido (null si ninguna partida es oficial) */
  fuentes: PriceFuentes | null;
};

/** FloorPlan → presupuesto APU completo (directo + AIU + IVA). */
export function takeoffToBudget(plan: FloorPlan): ChainBudget {
  const lines = takeoff(plan);
  const items: APUItem[] = [];
  const trace: ChainBudget["lines"] = [];

  const area = plan.outline.width * plan.outline.depth * Math.max(1, plan.levels);
  let code = 1;
  const cod = () => String(code++).padStart(3, "0");
  // Cuántas partidas son oficiales y cuántas son referencia propia.
  let nOficial = 0, nReferencia = 0;

  /** Partida pagada con un APU oficial: materiales + mano de obra vienen del catálogo. */
  const officialItem = (prefijo: string, descripcion: string, unit: string, qty: number, apuCode: string, pu = officialApu(apuCode)!.total, nota?: string) => {
    const a = officialApu(apuCode)!;
    const moUnit = Math.min(pu, Math.round(a.mo * (pu / a.total)));
    const matUnit = pu - moUnit;
    nOficial++;
    items.push(apuItem(`${prefijo}-${cod()}`, descripcion, unit, qty, [
      { name: `${a.item} (${a.code})`, unit: lu(unit), qty: 1, unitPrice: Math.round(matUnit), subtotal: Math.round(matUnit), source: officialLabel(a.code) },
    ], [
      { name: nota ? `Mano de obra de la partida oficial — ${nota}` : "Mano de obra de la partida oficial", unit: lu(unit), qty: 1, unitPrice: Math.round(moUnit), subtotal: Math.round(moUnit), source: officialLabel(a.code) },
    ], [], pu));
  };
  /** Partida SIN APU oficial: referencia propia, marcada para que no se confunda. */
  const referenceItem = (prefijo: string, desc: string, unit: string, qty: number, det: string, pu: number, moRatio = 0.5, eqRatio = 0.05) => {
    const mat = r2(pu * (1 - moRatio - eqRatio)), mo = r2(pu * moRatio), eq = r2(pu * eqRatio);
    nReferencia++;
    items.push(apuItem(`${prefijo}-${cod()}`, desc, unit, qty,
      [{ name: det, unit: lu(unit), qty: 1, unitPrice: mat, subtotal: mat, source: REFERENCE_LABEL }],
      [{ name: "Cuadrilla", unit: lu(unit), qty: 1, unitPrice: mo, subtotal: mo, source: REFERENCE_LABEL }],
      [{ name: "Herramienta menor", unit: lu(unit), qty: 1, unitPrice: eq, subtotal: eq, source: REFERENCE_LABEL }],
      pu));
  };

  // Preliminares: replanteo y cerramiento con su partida oficial.
  officialItem("P", "Localización y replanteo", "m2", r2(area), "1.01.68");
  officialItem("P", "Cerramiento de obra", "ml", r2(2 * (plan.outline.width + plan.outline.depth)), "1.01.03");

  const sinPrecio: Array<{ material: string; qty: number; unit: string; category: string }> = [];
  // Los muros pagados con APU oficial ya traen el mortero de pega, y el acero
  // oficial ya trae el alambre de amarre: esas líneas no se cobran otra vez.
  const muroOficial = lines.some((l) => /ladrillo|mamposter/i.test(l.material) && !priceOf(l.material, l.unit).verified && officialForLine(l, plan.floorToFloor));
  const aceroOficial = lines.some((l) => /acero/i.test(l.material) && !/alambre/i.test(l.material) && !priceOf(l.material, l.unit).verified && officialForLine(l, plan.floorToFloor));
  for (const l of lines) {
    if (l.qty <= 0) continue;
    if (muroOficial && /mortero de pega/i.test(l.material)) continue;
    if (aceroOficial && /alambre/i.test(l.material)) continue;
    const chapter = CHAPTER_OF[l.category];
    const p = priceOf(l.material, l.unit);
    // La lista que importa el usuario (su propia cotización, verificada) manda sobre
    // el catálogo oficial: es más específica y más reciente.
    if (p.verified && p.cop > 0) {
      const moRatio = LABOR[l.category].mo, eqRatio = LABOR[l.category].eq;
      const mo = r2(p.cop * moRatio), eq = r2(p.cop * eqRatio);
      const directo = p.cop + mo + eq;
      items.push(apuItem(
        chapter.startsWith("3") ? `E-${cod()}` : chapter.startsWith("4") ? `M-${cod()}` : chapter.startsWith("5") ? `C-${cod()}` : chapter.startsWith("6") ? `K-${cod()}` : chapter.startsWith("7") ? `K-${cod()}` : `A-${cod()}`,
        l.material.replace(" 3000 PSI — ", " — "), l.unit, l.qty,
        [{ name: l.material, unit: lu(l.unit), qty: 1, unitPrice: p.cop, subtotal: p.cop, source: p.source }],
        [{ name: `Mano de obra (${Math.round(moRatio * 100)}% mat.)`, unit: lu(l.unit), qty: 1, unitPrice: mo, subtotal: mo, source: REFERENCE_LABEL }],
        [{ name: `Equipo (${Math.round(eqRatio * 100)}% mat.)`, unit: lu(l.unit), qty: 1, unitPrice: eq, subtotal: eq, source: REFERENCE_LABEL }],
        directo,
      ));
      trace.push({ chapter, material: l.material, unit: l.unit, qty: l.qty, unitPrice: p.cop, source: p.source });
      nReferencia++;
      continue;
    }
    const off = officialForLine(l, plan.floorToFloor);
    if (off) {
      // precio por unidad redondeado al peso: materiales + mano de obra = directo
      const pu = Math.round(off.pu);
      officialItem(chapter.startsWith("3") ? "E" : chapter.startsWith("4") ? "M" : chapter.startsWith("5") ? "C" : chapter.startsWith("6") ? "K" : chapter.startsWith("7") ? "K" : "A",
        l.material.replace(" 3000 PSI — ", " — "), l.unit, l.qty, off.code, pu, off.nota);
      trace.push({ chapter, material: l.material, unit: l.unit, qty: l.qty, unitPrice: pu, source: officialLabel(off.code) });
      continue;
    }
    if (p.cop <= 0) { sinPrecio.push({ material: l.material, qty: l.qty, unit: l.unit, category: l.category }); continue; }
    const moRatio = LABOR[l.category].mo, eqRatio = LABOR[l.category].eq;
    const mo = r2(p.cop * moRatio), eq = r2(p.cop * eqRatio);
    const directo = p.cop + mo + eq;
    items.push(apuItem(
      chapter.startsWith("3") ? `E-${cod()}` : chapter.startsWith("4") ? `M-${cod()}` : chapter.startsWith("5") ? `C-${cod()}` : chapter.startsWith("6") ? `K-${cod()}` : `A-${cod()}`,
      l.material.replace(" 3000 PSI — ", " — "), l.unit, l.qty,
      [{ name: l.material, unit: lu(l.unit), qty: 1, unitPrice: p.cop, subtotal: p.cop, source: p.source }],
      [
        { name: `Mano de obra (${Math.round(moRatio * 100)}% mat.)`, unit: lu(l.unit), qty: 1, unitPrice: mo, subtotal: mo, source: REFERENCE_LABEL },
      ],
      [
        { name: `Equipo (${Math.round(eqRatio * 100)}% mat.)`, unit: lu(l.unit), qty: 1, unitPrice: eq, subtotal: eq, source: REFERENCE_LABEL },
      ],
      directo,
    ));
    trace.push({ chapter, material: l.material, unit: l.unit, qty: l.qty, unitPrice: p.cop, source: p.source });
    nReferencia++;
  }

  const areaConstruida = r2(plan.outline.width * plan.outline.depth * Math.max(1, plan.levels));
  // ── Instalaciones medidas: puntos, ml y aparatos de las redes del plano, cada
  // uno con su partida oficial. Si el plano no tiene puntos, estimación por m²
  // marcada como referencia.
  const mep = officialMepItems(plan);
  if (mep.length) {
    for (const m of mep) officialItem("I", m.descripcion, m.unidad, m.cantidad, m.code, undefined, m.nota);
  } else {
    referenceItem("I", "Instalación eléctrica (estimada por m²: el plano no tiene puntos)", "m2", areaConstruida, "RETIE — puntos y canalización", 48000, 0.45, 0.05);
    referenceItem("I", "Instalación hidrosanitaria (estimada por m²: el plano no tiene puntos)", "m2", areaConstruida, "RAS 2017 — baterías sanitarias", 56000, 0.45, 0.05);
  }
  const areaLines: Array<[string, string, number, number, string, string]> = [
    ["Aseo final, ajustes y entregas", "m2", areaConstruida, 3500, "Limpieza entregable + desmonte andamios", "Z"],
  ];
  // La pintura de muros ya viene en las capas del ensamblaje de cada muro: si el
  // takeoff la trae, la partida general de pintura NO se suma otra vez.
  if (!lines.some((l) => /pintura/i.test(l.material))) {
    areaLines.push(["Pintura vinilo interior y exterior", "m2", r2(areaConstruida * 2.8), 12500, "Imprimación + 2 manos (muros y cielos)", "A"]);
  }
  for (const [desc, unit, qty, pu, det, ch] of areaLines) {
    const mat = r2(pu * 0.45), mo = r2(pu * 0.5), eq = r2(pu * 0.05);
    items.push(apuItem(`${ch}-${cod()}`, desc, unit, qty,
      [{ name: det, unit: lu(unit), qty: 1, unitPrice: mat, subtotal: mat, source: REFERENCE_LABEL }],
      [{ name: "Cuadrilla especializada", unit: lu(unit), qty: 1, unitPrice: mo, subtotal: mo, source: REFERENCE_LABEL }],
      [{ name: "Herramienta menor", unit: lu(unit), qty: 1, unitPrice: eq, subtotal: eq, source: REFERENCE_LABEL }],
      pu));
    nReferencia++;
  }

  const capitulos = orderChapters(items);
  // Costo directo = Σ(costoDirecto unitario × cantidad) — SIN AIU.
  const costosDirectos = r0(capitulos.reduce((s, c) => s + c.items.reduce((x, i) => x + i.costoDirecto * i.cantidad, 0), 0));
  // AIU + IVA por la ÚNICA fórmula del producto (lib/prices/aiu-iva.ts):
  // IVA 19 % SOLO sobre la utilidad. Antes se cobraba sobre subtotal+AIU.
  const tot = calcularAiuIva(costosDirectos, AIU);
  const budget: APUBudget = {
    titulo: `Presupuesto — ${plan.name}`,
    capitulos,
    resumen: {
      costosDirectos: tot.costosDirectos,
      aiuTotal: AIU.administracion + AIU.imprevistos + AIU.utilidad,
      valorAIU: tot.valorAIU,
      subtotalConAIU: tot.subtotalConAIU,
      iva: 19,
      valorIVA: tot.valorIVA,
      total: tot.total,
      ivaBase: "utilidad",
    },
    sinPrecio,
  };
  const fuentes = fuentesDe(items);
  return { budget: { ...budget, ...(fuentes ? { fuentes } : {}) }, lines: trace, fuentes };
}

function apuItem(
  codigo: string, descripcion: string, unidad: string, cantidad: number,
  materiales: APULineItem[], manoObra: APULineItem[], equipos: APULineItem[],
  costoDirecto: number,
): APUItem {
  const precioUnitarioTotal = r0(costoDirecto * (1 + (AIU.administracion + AIU.imprevistos + AIU.utilidad) / 100));
  return {
    codigo, descripcion, unidad, cantidad: r2(cantidad), materiales, manoObra, equipos,
    costoDirecto: r0(costoDirecto), aiu: { ...AIU }, precioUnitarioTotal,
    subtotal: r0(precioUnitarioTotal * cantidad),
  };
}

function orderChapters(items: APUItem[]): APUBudget["capitulos"] {
  const order = ["1. Preliminares", "2. Cimentación", "3. Estructura", "4. Mampostería", "5. Cubiertas", "6. Instalaciones", "7. Carpintería", "8. Acabados", "9. Aseo y entregas"];
  // Zapatas → Cimentación; el resto de estructura → Estructura.
  for (const it of items) {
    if (/zapata/i.test(it.descripcion) && it.codigo.startsWith("E-")) {
      it.codigo = it.codigo.replace("E-", "F-");
    }
  }
  const CH_OF_CODE: Record<string, string> = {
    "P-": "1. Preliminares", "F-": "2. Cimentación", "E-": "3. Estructura",
    "M-": "4. Mampostería", "C-": "5. Cubiertas", "I-": "6. Instalaciones",
    "K-": "7. Carpintería", "A-": "8. Acabados", "Z-": "9. Aseo y entregas",
  };
  const byChapter = new Map<string, APUItem[]>();
  for (const it of items) {
    const ch = CH_OF_CODE[it.codigo.slice(0, 2)] ?? "8. Acabados";
    (byChapter.get(ch) ?? byChapter.set(ch, []).get(ch)!).push(it);
  }
  return order.filter((o) => byChapter.has(o)).map((nombre) => ({ nombre, items: byChapter.get(nombre)! }));
}

// ── CRONOGRAMA ─────────────────────────────────────────────────────────────
export type ScheduleTask = {
  /** código del ítem APU (P-001, F-017…): llave que une presupuesto ↔ cronograma ↔ bitácora */
  id?: string;
  name: string;
  startDate: string;
  endDate: string;
  progress?: number;
  /** ids (código APU) de las actividades que deben terminar ANTES */
  dependencies?: string[];
  /** traslape por dependencia (FS + lag, en días laborables): negativo = la
   *  actividad siguiente arranca ANTES de terminar la anterior. 0/ausente = FS. */
  depLags?: Record<string, number>;
  taskType?: "task" | "milestone" | "summary";
  description?: string;
  sortOrder?: number;
  /** capítulo al que pertenece (para agrupar en el Gantt) */
  chapter?: string;
  durationDays?: number;
  /** unidades por día que rinde la cuadrilla */
  ratePerDay?: number;
  qty?: number;
  unit?: string;
  /** costo directo de la actividad (mismo número del presupuesto) */
  costDirect?: number;
  /** % del costo directo total (Curva S ponderada por peso real) */
  weightPct?: number;
  /** holgura total en días: 0 = ruta crítica */
  floatDays?: number;
  critical?: boolean;
  /** id del capítulo agrupador */
  parent?: string;
  /** 📘 guía paso a paso de la actividad (para quien no sabe leer planos) */
  howto?: ActivityGuide | null;
  /** 📍 ids de los espacios del plano donde se hace ([] o ausente = toda la obra) */
  espacios?: number[];
};

const DAY = 86400000;
// Fecha LOCAL (no toISOString: en Colombia UTC−5 la tarde/noche rueda al día
// siguiente en UTC y los cronogramas generados de noche arrancaban MARTES —
// bug real de usuario, cazado por el verify corrido a las 23:00).
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);
/** Opciones del cronograma: cuántas cuadrillas en paralelo y si se trabaja el sábado. */
export type ScheduleOptions = { crews?: number; workSaturdays?: boolean };
let restDay = (d: Date) => d.getDay() === 0;
/** Avanza n días LABORABLES (salta domingos, y sábados si no se trabajan). */
const addWorkdays = (d: Date, n: number): Date => {
  let r = new Date(d);
  for (let i = 0; i < Math.max(0, n); i++) { r = addDays(r, 1); while (restDay(r)) r = addDays(r, 1); }
  return r;
};
/** Fin (inclusive) de una actividad que arranca en start y dura days laborables. */
const endOfWork = (start: Date, days: number) => addWorkdays(start, Math.max(1, Math.ceil(days)) - 1);

const DAY_UNIT: Array<[RegExp, number]> = [[/semana/i, 5], [/d[ií]a|jornal/i, 1], [/hora/i, 1 / 8]];
const dayFactor = (unit: string) => DAY_UNIT.find(([re]) => re.test(unit ?? ""))?.[1] ?? 0;

/**
 * Duración de un ítem sacada de SU PROPIO APU (dimensión 5 → 4): la mano de obra
 * ya trae cuántos días-hombre cuesta cada unidad (qty = 1 ÷ rendimiento). Una
 * cuadrilla es la composición de ese ítem con el oficio más escaso = 1 persona
 * (pintor 0,033 + ayudante 0,033 día/m² → cuadrilla de 2); los días de esa
 * cuadrilla son cantidad × coeficiente del oficio más escaso. Los equipos
 * alquilados por día también acotan (no se funde más rápido que la mezcladora).
 * Devuelve null si el APU no trae mano de obra usable.
 */
const fmtDays = (d: number) => `${(Math.round(d * 100) / 100).toLocaleString("es-CO")} día${Math.abs(d - 1) > 0.01 ? "s" : ""}`;
function daysFromApu(item: APUItem): { days: number; crew: number; basis: string } | null {
  const labor = (item.manoObra ?? [])
    .map((ln) => ({ ln, c: (Number(ln.qty) || 0) * dayFactor(ln.unit) }))
    .filter((x) => x.c > 0 && x.c <= 3);
  if (labor.length === 0) return null;
  const scarcest = labor.reduce((m, x) => Math.min(m, x.c), Infinity);
  const crew = Math.round(labor.reduce((s, x) => s + x.c / scarcest, 0) || 1);
  const equip = Math.max(0, ...(item.equipos ?? []).map((ln) => (Number(ln.qty) || 0) * dayFactor(ln.unit)));
  return { days: (item.cantidad || 0) * Math.max(scarcest, equip), crew: Math.max(1, crew), basis: "del presupuesto" };
}

/** Etapa constructiva de un ítem (para dependencias e hitos). */
type Stage = "prelim" | "excava" | "cimenta" | "placa" | "estructura" | "mamposteria" | "cubierta" | "instal" | "carpinteria" | "acabados" | "entrega";
const STAGE_OF: Array<[RegExp, Stage]> = [
  // ACABADOS primero: "pañete"/"estuco" vienen en categoría mampostería del
  // takeoff, pero constructivamente son acabado (van DESPUÉS de instalaciones).
  [/pañete|repello|estuco|pintura|cer[áa]mica|acabado piso/i, "acabados"],
  [/dry ?wall|tablero yeso|panel met|bloquel|aislante/i, "mamposteria"],
  [/localizaci|replanteo|cerca|campamento/i, "prelim"],
  [/excavaci|nivelaci|solado/i, "excava"],
  [/zapata|viga de cimentaci|pedestal/i, "cimenta"],
  [/impermeabiliz|contrapiso|placa de piso/i, "placa"],
  [/ladrillo|mamposter|mortero de pega|DAL/i, "mamposteria"],
  [/cercha|cumbrera|cubierta|teja/i, "cubierta"],
  [/tuber|tubo|desag|alimentaci|sif|registro|cable|conduct|circuito|tablero|interruptor|tomacorriente|sanitario|lavamanos|ducha|lavaplatos|lavadero/i, "instal"],
  [/puerta|ventana/i, "carpinteria"],
  [/aseo|limpieza|entrega/i, "entrega"],
  // estructura SIEMPRE al final: así "acero de zapata" no roba la etapa
  [/columna|viga|losa|entrepiso|escalera|acero|fleje|alambre|estructura met|steel deck/i, "estructura"],
];
const stageOf = (desc: string): Stage => STAGE_OF.find(([re]) => re.test(desc))?.[1] ?? "acabados";

/** Hito que se firma al cerrar cada etapa (los que pide un interventor). */
const STAGE_MILESTONE: Partial<Record<Stage, string>> = {
  cimenta: "🧱 Cimentación fundida",
  estructura: "🏗️ Estructura a nivel",
  mamposteria: "🧱 Mampostería levantada",
  cubierta: "🏠 Cubierta cerrada",
  entrega: "🏁 Entrega de obra",
};

/** Días que la etapa siguiente PUEDE adelantarse (empalme real de cuadrillas). */
const OVERLAP_DAYS: Partial<Record<Stage, number>> = { cimenta: 2, estructura: 3, mamposteria: 4, instal: 3, acabados: 4 };

type Act = { id: string; name: string; chapter: string; stage: Stage; days: number; rate: number; rateLabel: string; qty: number; unit: string; cost: number; crew: number; materiales?: GuideMaterial[]; espacios?: number[]; deps: Map<string, number>; start: number; end: number; float: number };

/**
 * Presupuesto → cronograma EJECUTABLE. Una actividad por ítem APU, duración por
 * rendimiento, dependencias constructivas (no lineales) y CPM hacia adelante y
 * hacia atrás para calcular holgura y ruta crítica reales. Determinista.
 */
export function budgetToSchedule(budget: APUBudget, startFrom?: Date, opts: ScheduleOptions = {}): ScheduleTask[] {
  restDay = opts.workSaturdays ? () => false : (d) => d.getDay() === 0;
  const crews = Math.max(1, Math.min(6, Math.round(opts.crews ?? 1)));
  const start = startFrom ?? (() => {
    const d = new Date();
    const noon = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0);
    return addDays(noon, ((8 - noon.getDay()) % 7 || 7));
  })();

  // ── 1. Una actividad por ítem ("incluido en…" no genera actividad propia) ──
  const acts: Act[] = [];
  const pendingAbsorb: Array<{ chapter: string; stage: Stage; cost: number }> = [];
  const totalDirect = budget.capitulos.reduce((s, c) => s + c.items.reduce((x, i) => x + i.costoDirecto * i.cantidad, 0), 0);
  for (const ch of budget.capitulos) {
    for (const it of ch.items) {
      const table = ITEM_RATE.find(([re]) => re.test(it.descripcion));
      let rate = table ? table[1] : 10;
      let rateLabel = table ? table[2] : "10 und/día (genérico)";
      let crew = 1;
      const own = table?.[1] !== Infinity ? daysFromApu(it) : null;
      if (own && own.days > 0) {
        // El APU manda. La tabla de rendimientos queda solo de respaldo: una
        // regla por palabras clave ("puerta" en "closet con 3 puertas") no puede
        // pisar lo que el presupuesto cobra. Lo disparado se corrige en el APU.
        rate = it.cantidad / own.days;
        rateLabel = `según el presupuesto: ${fmtDays(own.days)} con cuadrilla de ${own.crew}`;
        crew = own.crew;
      }
      if (crews > 1 && Number.isFinite(rate)) { rate *= crews; rateLabel += ` · ${crews} cuadrillas en paralelo`; }
      if (!Number.isFinite(rate)) {
        // "incluido en…": no tiene barra propia, pero su costo y peso SÍ cuentan.
        // Se absorbe en la primera actividad de la misma etapa y capítulo.
        const st = stageOf(it.descripcion);
        const host = acts.find((a) => a.stage === st && a.chapter === ch.nombre);
        const absorbed = it.costoDirecto * it.cantidad;
        if (host) { host.cost += absorbed; }
        else pendingAbsorb.push({ chapter: ch.nombre, stage: st, cost: absorbed });
        continue;
      }
      acts.push({
        id: it.codigo, name: it.descripcion, chapter: ch.nombre, stage: stageOf(it.descripcion),
        days: Math.max(1, Math.ceil(it.cantidad / rate)), rate, rateLabel, qty: it.cantidad, unit: it.unidad,
        cost: it.costoDirecto * it.cantidad, deps: new Map(), start: 0, end: 0, float: 0, crew,
        materiales: it.materiales as GuideMaterial[],
        espacios: it.espacios,
      });
    }
  }
  if (acts.length === 0) return [];
  // ítems "incluido en…" que aparecieron antes que su anfitrión en el presupuesto
  for (const pa of pendingAbsorb) {
    const host = acts.find((a) => a.stage === pa.stage && a.chapter === pa.chapter);
    if (host) host.cost += pa.cost;
  }

  // ── 2. Dependencias CONSTRUCTIVAS (no "todo secuencial") ───────────────────
  const ORDER: Stage[] = ["prelim", "excava", "cimenta", "placa", "mamposteria", "estructura", "cubierta", "instal", "carpinteria", "acabados", "entrega"];
  const byStage = new Map<Stage, Act[]>();
  for (const a of acts) (byStage.get(a.stage) ?? byStage.set(a.stage, []).get(a.stage)!).push(a);
  const lastOf = (s: Stage) => { const l = byStage.get(s); return l ? l[l.length - 1] : undefined; };
  // dentro de una etapa las actividades corren en SERIE (una sola cuadrilla)
  for (const list of byStage.values()) for (let i = 1; i < list.length; i++) list[i].deps.set(list[i - 1].id, 0); // FS
  // Cadena principal entre etapas: cada etapa se ancla a la ÚLTIMA etapa
  // anterior que SÍ tenga actividades (si una etapa no existe, no se rompe
  // la cadena — antes un `continue` dejaba actividades sin dependencia).
  let prevStage: Stage | undefined;
  for (const cur of ORDER) {
    if (!byStage.has(cur)) continue;
    if (prevStage && cur !== "instal") {
      const anchor = lastOf(prevStage)!;
      for (const a of byStage.get(cur)!) a.deps.set(anchor.id, -(OVERLAP_DAYS[prevStage] ?? 0)); // FS − traslape
    }
    prevStage = cur;
  }
  // Instalaciones: arrancan cuando el PRIMER muro está levantado (empalmadas
  // con mampostería, no después de toda la estructura) y anteceden a acabados.
  if (byStage.has("instal")) {
    const muro = byStage.get("mamposteria")?.[0] ?? lastOf("estructura");
    if (muro) for (const a of byStage.get("instal")!) a.deps.set(muro.id, 0); // FS
    const instEnd = lastOf("instal");
    if (instEnd) for (const a of byStage.get("acabados") ?? []) a.deps.set(instEnd.id, -(OVERLAP_DAYS.instal ?? 0));
  }

  // ── 3. CPM hacia adelante (fechas tempranas en días laborables) ────────────
  const byId = new Map(acts.map((a) => [a.id, a]));
  // FS con lag (negativo = traslape): inicio ≥ fin(dep) + 1 + lag
  const visitFwd = (a: Act, seen = new Set<string>()): void => {
    if (seen.has(a.id)) return;
    seen.add(a.id);
    let s0 = 0;
    for (const [dId, lag] of a.deps) {
      const dep = byId.get(dId); if (!dep) continue;
      visitFwd(dep, seen);
      s0 = Math.max(s0, dep.end + 1 + lag);
    }
    a.start = Math.max(0, s0);
    a.end = a.start + a.days - 1;
  };
  for (const a of acts) visitFwd(a);

  // ── 4. CPM hacia atrás (fechas tardías → holgura total → ruta crítica) ─────
  const projEnd = Math.max(...acts.map((a) => a.end));
  const late = new Map<string, number>(acts.map((a) => [a.id, projEnd]));
  const successors = new Map<string, Array<[Act, number]>>();
  for (const a of acts) for (const [dId, lag] of a.deps) (successors.get(dId) ?? successors.set(dId, []).get(dId)!).push([a, lag]);
  const visitBwd = (a: Act, seen = new Set<string>()): number => {
    if (seen.has(a.id)) return late.get(a.id)!;
    seen.add(a.id);
    let l = projEnd;
    for (const [s2, lag] of successors.get(a.id) ?? []) {
      const ls = visitBwd(s2, seen);
      l = Math.min(l, ls - 1 - lag - a.days);
    }
    late.set(a.id, l);
    return l;
  };
  for (const a of acts) visitBwd(a);
  for (const a of acts) a.float = Math.max(0, late.get(a.id)! - a.start);

  // ── 5. Calendario + capítulos agrupadores + hitos por etapa ────────────────
  const tasks: ScheduleTask[] = [];
  let order = 0;
  const dateOf = (wd: number) => addWorkdays(start, wd);
  for (const a of acts) {
    const s = dateOf(a.start), e = endOfWork(s, a.days);
    tasks.push({
      id: a.id, name: `${a.id} · ${a.name}`, startDate: iso(s), endDate: iso(e),
      dependencies: [...a.deps.keys()], depLags: Object.fromEntries(a.deps), taskType: "task", sortOrder: order++,
      chapter: a.chapter, durationDays: a.days, ratePerDay: a.rate, qty: a.qty, unit: a.unit,
      costDirect: a.cost, weightPct: totalDirect > 0 ? (a.cost / totalDirect) * 100 : 0,
      floatDays: a.float, critical: a.float <= 0,
      description: `${a.qty} ${a.unit} ÷ ${a.rateLabel} · ${a.days} día(s) · ${fmtCOP(a.cost)}`,
      howto: activityGuide({ name: a.name, qty: a.qty, unit: a.unit, materiales: a.materiales }),
      espacios: a.espacios,
    });
  }
  const chapterOrder: string[] = [];
  for (const a of acts) if (!chapterOrder.includes(a.chapter)) chapterOrder.push(a.chapter);
  const summaries: ScheduleTask[] = chapterOrder.map((ch) => {
    const items = acts.filter((a) => a.chapter === ch);
    const s0 = Math.min(...items.map((a) => a.start)), e0 = Math.max(...items.map((a) => a.end));
    return {
      id: `CH:${ch}`, name: ch, startDate: iso(dateOf(s0)), endDate: iso(endOfWork(dateOf(s0), e0 - s0 + 1)),
      taskType: "summary", sortOrder: order++, chapter: ch,
      costDirect: items.reduce((s, a) => s + a.cost, 0), description: `${items.length} actividades`,
    };
  });
  for (const t of tasks) t.parent = `CH:${t.chapter}`;
  const milestones: ScheduleTask[] = [];
  for (const [st, label] of Object.entries(STAGE_MILESTONE) as Array<[Stage, string]>) {
    const list = byStage.get(st); if (!list) continue;
    const last = list.reduce((m, a) => (a.end > m.end ? a : m), list[0]);
    milestones.push({
      id: `MS:${st}`, name: label, startDate: iso(dateOf(last.end)), endDate: iso(dateOf(last.end)),
      dependencies: [last.id], taskType: "milestone", sortOrder: order++, description: "Hito — cierre de etapa",
    });
  }
  return [...summaries, ...tasks, ...milestones].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
}

const fmtCOP = (n: number) =>
  "$" + Math.round(n).toLocaleString("es-CO", { maximumFractionDigits: 0 });

/** Resumen de la cadena para el reporte en línea del Kit. */
export function chainSummary(plan: FloorPlan, chain: ChainBudget, tasks: ScheduleTask[]) {
  const lines = takeoff(plan);
  return {
    planName: plan.name,
    levels: plan.levels,
    area: r2(plan.outline.width * plan.outline.depth * Math.max(1, plan.levels)),
    rooms: plan.rooms.length,
    qtyLines: lines.length,
    budgetTotal: chain.budget.resumen.total,
    budgetDirecto: chain.budget.resumen.costosDirectos,
    sinPrecio: chain.budget.sinPrecio ?? [],
    chapters: chain.budget.capitulos.map((c) => ({
      nombre: c.nombre,
      items: c.items.length,
      subtotal: c.items.reduce((s, i) => s + i.subtotal, 0),
    })),
    scheduleStart: tasks[0]?.startDate ?? null,
    scheduleEnd: tasks[tasks.length - 1]?.endDate ?? null,
    scheduleDays: tasks.length
      ? Math.round((new Date(tasks[tasks.length - 1].endDate).getTime() - new Date(tasks[0].startDate).getTime()) / DAY) + 1
      : 0,
    tasks: tasks.map((t) => t.name),
  };
}
