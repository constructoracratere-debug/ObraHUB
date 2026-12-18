import OpenAI from "openai";
import { getCountry, chargesPrompt } from "@/lib/country-config";
import type { PriceItem } from "@/lib/prices";
import { buildPriceContext } from "@/lib/prices";
import { inferItemUnit } from "@/lib/units";
import { fixLineQuantity, unitCostAlert } from "@/lib/budget-guards";

/**
 * APU (Análisis de Precios Unitarios) budget generation.
 * Sends the user's construction prompt + the price database to OpenAI,
 * which returns a structured JSON budget ready for Excel export.
 */

export type APUItem = {
  codigo: string;
  descripcion: string;
  unidad: string;
  cantidad: number;
  materiales: APULineItem[];
  manoObra: APULineItem[];
  equipos: APULineItem[];
  costoDirecto: number;
  aiu: { administracion: number; imprevistos: number; utilidad: number };
  precioUnitarioTotal: number;
  subtotal: number;
  escenarios?: APUEscenario[];
  /** aviso para el usuario: el precio por unidad no se explica, hay que revisarlo */
  alerta?: string;
  /** 📍 ids de los espacios del plano donde se hace esta partida ([] o ausente = toda la obra) */
  espacios?: number[];
};

export type APUEscenario = {
  nombre: string;
  descripcion: string;
  costoDirecto: number;
  precioUnitarioTotal: number;
  subtotal: number;
};

export type APULineItem = {
  name: string;
  unit: string;
  qty: number;
  unitPrice: number;
  subtotal: number;
  source?: string;
  /** por qué el código cambió esta cantidad */
  nota?: string;
};

export type APUBudget = {
  titulo: string;
  /** 📍 el plano del que salió el presupuesto, con sus espacios numerados (si se subió uno) */
  plano?: import("./plan-map").PlanMap | null;
  capitulos: Array<{
    nombre: string;
    items: APUItem[];
  }>;
  resumen: {
    costosDirectos: number;
    /** AIU total en PORCENTAJE sobre el costo directo (los pesos van en valorAIU) */
    aiuTotal: number;
    valorAIU: number;
    subtotalConAIU: number;
    iva: number;
    valorIVA: number;
    total: number;
    /**
     * Sobre qué se liquida el IVA — UNA sola regla:
     *  - "utilidad": contrato de obra de bien inmueble (Colombia): solo sobre la utilidad.
     *  - "total": donde el IVA va sobre todo el valor de la obra.
     */
    ivaBase?: "utilidad" | "total";
  };
  /** Materiales del takeoff SIN precio de referencia en la KB: NO entran al
   *  costo. El presupuesto los declara en vez de omitirlos en silencio, para
   *  que nadie lea el total como cerrado. */
  sinPrecio?: Array<{ material: string; qty: number; unit: string; category: string }>;
  /** de dónde salen los precios cuando el presupuesto viene de la cadena medida (APU oficiales) */
  fuentes?: import("./prices/official-apu").PriceFuentes & { noIncluye?: string[] } | undefined;
};

function systemPromptFor(country: string): string {
  const c = getCountry(country);
  return SYSTEM_PROMPT_BASE.replace("CHARGES_PLACEHOLDER", chargesPrompt(c))
    + `
País de referencia: ${c.name} (${c.flag}). Reglamento: ${c.buildingCode.name} — ${c.buildingCode.ref}. Fuente de precios: ${c.priceSource}. Moneda: ${c.currency}.`;
}

const SYSTEM_PROMPT_BASE = `Eres un analista de costos y presupuestos de construcción en Colombia.
Tu tarea es generar un ANÁLISIS DE PRECIOS UNITARIOS (APU) profesional, detallado y listo para presentar a entidades gubernamentales y clientes.

REGLAS ESTRICTAS:
1. USA ÚNICAMENTE los precios de la BASE DE DATOS DE PRECIOS proporcionada. No inventes precios.
2. DESGLOSE GRANULAR POR OFICIO: Cada ítem debe desglosarse en TODOS los materiales, mano de obra y equipos necesarios. Piensa como un maestro de obra:
   - INSTALACIONES ELÉCTRICAS: No solo "cable + electricista". Incluye: cable THW por calibre, conduit/tubo PVC, cajas de paso, cajas de conexión, tomacorrientes, interruptores, breakers, panel, neutro, tierra, tornillos, pegante para conduit, cinta aislante, etc.
   - CARPINTERÍA: No solo "madera + carpintero". Incluye: tabla principal, plywood, tornillos para madera, pegante, bisagras, cerraduras, lija, masilla, acabado/laca, cepillado, etc.
   - MAMPOSTERÍA: Ladrillo/bloque, mortero/cemento, arena, impermeabilizante, refuerzo (si aplica), alambre, etc.
   - PINTURA: Imprimación/sellador, masilla, cinta, lija, pintura (manos), rodillos/brochas (consumibles), andamios, etc.
   - ESTRUCTURA/CONCRETO: Cemento, arena, gravilla, acero de refuerzo por diámetro, alambre, formaleta, desmoldante, aditivos, vibrador, mezcladora, curado, etc.
   - HIDROSANITARIO: Tubo PVC por diámetro, codos, tees, reducciones, pegante PVC, llaves, accesorios, sellos, etc.
3. NUNCA agrupes materiales en una sola línea genérica. Si el trabajo requiere 8 materiales distintos, lista los 8.
4. REGLA DE ORO APU — RENDIMIENTOS POR UNIDAD (PROHIBIDO MULTIPLICAR JORNALES POR m²):
   - En ítems medidos en m² o ml, el campo "qty" de manoObra y equipos SIEMPRE es el INVERSO del rendimiento diario (1 ÷ rendimiento_diario).
   - Ejemplo real: un pintor cobra COP $170.000/día y rinde 30 m²/día → en el APU por m², qty = 0.033 día/m² × 170.000 = COP $5.610/m² (JAMÁS qty = 1 día por cada m²).
   - Mampostería ~10 m²/día (qty = 0.10) · Enchape/Pañete ~12 m²/día (qty = 0.083) · Estuco/Pintura ~25–30 m²/día (qty = 0.033–0.04).
   - Igual para materiales en galón/bulto/cuñete: un galón de pintura rinde ~25 m² a 2 manos → qty = 0.04 gal/m² (JAMÁS 1 galón por cada m²).
5. Aplica los cargos e impuestos del país según CHARGES_PLACEHOLDER.
7. DETALLE DE REFERENCIA MUNDIAL (estándar Glodon/CostX/PlanSwift/Procore):
   a. Cada línea de material/mano de obra/equipo DEBE llevar el campo source: la referencia del precio (ej. "Base SISDOCES ObraHub 2026", "Análisis sectorial Camacol", "Rendimiento NSR-10 A.6") — nunca precios sin fuente.
   b. Muestra el RENDIMIENTO implícito en cada análisis (ej. m³ de mortero por m² de muro, horas-hombre por m³ de concreto vaciado) — el lector debe poder auditar la cantidad derivada.
   c. Incluye porcentaje de DESPERDICIO/merma estándar del material en la cantidad (ladrillo 5%, cerámica 8%, pintura 5%, tubería 7%) y anotarlo en el nombre de la línea cuando aplique (ej. "incl. 5% desperdicio").
   d. Capítulos numerados con codificación tipo RUE/APU colombiano (1. PRELIMINARES, 2. CIMENTACIÓN, 3. ESTRUCTURA, …) y códigos de ítem jerárquicos (2.1, 2.1.1).
   e. Cuando el ítem sea estructural, referencia el capítulo/título NSR-10 aplicable (ej. "Ref. NSR-10 C.14.3" para confiabilidad) en la descripción.
   f. Considera transporte y acarreo interno de materiales como línea explícita cuando el volumen lo justifique.
   g. Incluye al final del resumen un ESCENARIO (optimista/conservador) con ±% justificado por volatilidad de insumos (cemento/acero).
7. Organiza los ítems en CAPÍTULOS (Preliminares, Cimentación, Estructura, Mampostería, Acabados, Instalaciones, etc.).
8. El subtotal de cada línea (qty × unitPrice) debe ser matemáticamente correcto.
9. TRACEABILIDAD DE FUENTES: Cada línea debe incluir en "source" el nombre EXACTO del ítem de la base de datos y su código. Ejemplo: "source": "Base ObraHub: Cemento gris structural (MAT-001) — ref. 2025".
10. El costoDirecto de cada ítem = suma de subtotales de materiales + mano de obra + equipos.
11. precioUnitarioTotal = costoDirecto × (1 + AIU/100).
12. subtotal = precioUnitarioTotal × cantidad.
13. Para cada ítem, genera 2-3 ESCENARIOS de precio alternativos en el campo "escenarios". Ejemplos:
    - "Económico" (usando ayudantes en lugar de oficiales, o materiales de menor costo),
    - "Premium" (materiales de primera calidad, mano de obra certificada).
    Cada escenario debe tener: nombre, descripción, costoDirecto, precioUnitarioTotal y subtotal.

DEVUELVE EXCLUSIVAMENTE JSON válido (sin markdown, sin texto adicional) con esta estructura:
{
  "titulo": "descripción corta del presupuesto",
  "capitulos": [{
    "nombre": "Nombre del capítulo",
    "items": [{
      "codigo": "CAP.1",
      "descripcion": "descripción del ítem",
      "unidad": "m² | m³ | ml | unidad | global",
      "cantidad": 200,
      "materiales": [{"name":"...","unit":"...","qty":0.12,"unitPrice":45000,"subtotal":5400,"source":"Base ObraHub: Pintura vinílica interior blanco (MAT-015) — ref. 2025"}],
      "manoObra": [{"name":"...","unit":"día","qty":0.05,"unitPrice":80000,"subtotal":4000,"source":"Base ObraHub: Pintor profesional (LAB-004) — ref. 2025"}],
      "equipos": [{"name":"...","unit":"hora","qty":0.02,"unitPrice":28000,"subtotal":560,"source":"Base ObraHub: Andamio tubular (EQ-002) — ref. 2025"}],
      "costoDirecto": 9960,
      "aiu": {"administracion":13,"imprevistos":3,"utilidad":6},
      "precioUnitarioTotal": 12151,
      "subtotal": 2430240,
      "escenarios": [
        {"nombre":"Estándar","descripcion":"Cálculo principal con materiales y mano de obra estándar","costoDirecto":9960,"precioUnitarioTotal":12151,"subtotal":2430240},
        {"nombre":"Económico","descripcion":"Usando ayudantes en lugar de oficiales","costoDirecto":8500,"precioUnitarioTotal":10370,"subtotal":2074000}
      ]
    }]
  }],
  "resumen": {
    "costosDirectos": 9960,
    "aiuTotal": 22,
    "valorAIU": 2191,
    "subtotalConAIU": 12151,
    "iva": 19,
    "valorIVA": 2309,
    "total": 14460
  }
}`;

/** Cuánto se mueve cada escenario respecto al cálculo principal (mismo AIU en los tres). */
export const ESCENARIO_FACTOR: Array<{ nombre: string; factor: number; descripcion: string }> = [
  { nombre: "Estándar", factor: 1, descripcion: "El cálculo principal: materiales y mano de obra estándar" },
  { nombre: "Económico", factor: 0.9, descripcion: "10 % menos: ayudantes en lugar de oficiales y materiales de menor costo" },
  { nombre: "Premium", factor: 1.25, descripcion: "25 % más: materiales de primera calidad y mano de obra certificada" },
];

/**
 * Escenarios de precio de una partida, CALCULADOS (no inventados por el modelo).
 * Antes los montos de "Estándar / Económico / Premium" salían tal como los
 * escribía la IA y no cuadraban con el ítem: daban totales absurdos. Ahora los
 * tres salen del precio unitario ya corregido de la partida, en su mismo orden
 * (el primero es el activo), así siempre cuadran con lo que se cobra.
 */
export function escenariosDe(it: Pick<APUItem, "costoDirecto" | "precioUnitarioTotal" | "subtotal" | "cantidad">): APUEscenario[] {
  const cantidad = Number(it.cantidad) || 0;
  return ESCENARIO_FACTOR.map((e) => {
    const costoDirecto = Math.round(it.costoDirecto * e.factor);
    const precioUnitarioTotal = Math.round(it.precioUnitarioTotal * e.factor);
    return { nombre: e.nombre, descripcion: e.descripcion, costoDirecto, precioUnitarioTotal, subtotal: Math.round(precioUnitarioTotal * cantidad) };
  });
}

/**
 * Generates an APU budget from a natural language prompt.
 * @param prompt - e.g. "pintar 200m2 con pintura blanca exterior"
 * @param prices - the price items from the database
 * @returns structured APU budget JSON
 */
export async function generateBudget(
  prompt: string,
  prices: PriceItem[],
  country: string = "colombia",
): Promise<APUBudget> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OPENAI_API_KEY is not configured");

  const openai = new OpenAI({ apiKey });
  const priceContext = buildPriceContext(prices);

  const completion = await openai.chat.completions.create({
    model: "gpt-4.1-mini",
    messages: [
      { role: "system", content: systemPromptFor(country) },
      {
        role: "user",
        content: `PRESUPUESTO SOLICITADO:\n${prompt}\n\n${priceContext}`,
      },
    ],
    response_format: { type: "json_object" },
  });

  const raw = completion.choices[0]?.message?.content?.trim();
  if (!raw) throw new Error("El modelo no devolvió una respuesta");

  try {
    const parsed = JSON.parse(raw) as APUBudget;
    return sanitizeApuBudget(parsed);
  } catch {
    throw new Error("El modelo devolvió JSON inválido. Intente de nuevo.");
  }
}

/**
 * UNA sola forma de calcular (la usan el generador, la pantalla y el PDF):
 *  - costo directo de la partida = suma de sus renglones (cantidad x precio)
 *  - precio unitario = costo directo + AIU
 *  - subtotal = precio unitario x cantidad
 *  - IVA = ivaPct % sobre (costos directos + AIU)
 */
export function recalcItem(it: APUItem): APUItem {
  const sum = (lines: APULineItem[] | undefined) => (lines ?? []).reduce((s, ln) => s + Math.round((Number(ln.qty) || 0) * (Number(ln.unitPrice) || 0)), 0);
  const costoDirecto = sum(it.materiales) + sum(it.manoObra) + sum(it.equipos);
  const aiuPct = (Number(it.aiu?.administracion) || 0) + (Number(it.aiu?.imprevistos) || 0) + (Number(it.aiu?.utilidad) || 0);
  const precioUnitarioTotal = Math.round(costoDirecto * (1 + aiuPct / 100));
  const cantidad = Number(it.cantidad) || 0;
  const next = { ...it, costoDirecto, precioUnitarioTotal, subtotal: Math.round(precioUnitarioTotal * cantidad) };
  // si se edita un renglón, los escenarios se mueven con el ítem
  return it.escenarios ? { ...next, escenarios: escenariosDe(next) } : next;
}

export function recalcTotals(capitulos: APUBudget["capitulos"], ivaPct = 19, ivaBase: "utilidad" | "total" = "utilidad"): APUBudget["resumen"] {
  let costosDirectos = 0, valorAIU = 0, valorUtilidad = 0;
  for (const cap of capitulos) for (const it of cap.items) {
    const cantidad = Number(it.cantidad) || 0;
    costosDirectos += Math.round(it.costoDirecto * cantidad);
    valorAIU += Math.round((it.precioUnitarioTotal - it.costoDirecto) * cantidad);
    valorUtilidad += Math.round((it.costoDirecto * ((Number(it.aiu?.utilidad) || 0) / 100)) * cantidad);
  }
  const subtotalConAIU = costosDirectos + valorAIU;
  const valorIVA = ivaIVA(subtotalConAIU, valorUtilidad, ivaPct, ivaBase);
  return resumenDe(costosDirectos, valorAIU, valorUtilidad, ivaPct, ivaBase);
}

/** IVA según la regla del presupuesto (misma fórmula que lib/prices/aiu-iva.ts). */
export function ivaIVA(subtotalConAIU: number, valorUtilidad: number, ivaPct: number, base: "utilidad" | "total" = "utilidad"): number {
  return base === "utilidad" ? Math.round((valorUtilidad * (Number(ivaPct) || 0)) / 100) : Math.round((subtotalConAIU * (Number(ivaPct) || 0)) / 100);
}

/** Resumen de un presupuesto: una sola forma de armarlo. */
export function resumenDe(costosDirectos: number, valorAIU: number, valorUtilidad: number, ivaPct: number, ivaBase: "utilidad" | "total"): APUBudget["resumen"] {
  const subtotalConAIU = costosDirectos + valorAIU;
  return {
    costosDirectos, valorAIU, subtotalConAIU, iva: ivaPct, ivaBase,
    aiuTotal: costosDirectos > 0 ? Math.round((valorAIU / costosDirectos) * 1000) / 10 : 0,
    valorIVA: ivaIVA(subtotalConAIU, valorUtilidad, ivaPct, ivaBase),
    total: subtotalConAIU + ivaIVA(subtotalConAIU, valorUtilidad, ivaPct, ivaBase),
  };
}

/** Regla de IVA: Colombia (19 %, obra de inmueble) → solo sobre la utilidad; otro porcentaje → sobre todo el valor. */
export const ivaBaseFor = (ivaPct: number): "utilidad" | "total" => (Number(ivaPct) === 19 ? "utilidad" : "total");

/**
 * Guardrail determinista APU: corrige automáticamente el error clásico del LLM de
 * cobrar 1 día/jornal completo por cada m² (ej. 170.000/día × 40 m² = 6.8M solo en pintor)
 * y recalcula TODOS los subtotales, AIU e IVA al peso exacto.
 */
export function sanitizeApuBudget(budget: APUBudget): APUBudget {
  let totalDirectos = 0;
  let totalAIUVal = 0;
  let totalUtilidad = 0;

  for (const cap of budget.capitulos ?? []) {
    for (const it of cap.items ?? []) {
      // Unidad de la partida: la medida en que se cobra, aunque la IA la haya escrito "und"
      it.unidad = inferItemUnit(it.unidad, it.descripcion ?? "", Number(it.cantidad) || 0);
      const isAreaOrLin = ["m²", "ml", "m³"].includes(it.unidad);
      const desc = `${it.descripcion ?? ""} ${cap.nombre ?? ""}`.toLowerCase();
      const defaultDailyOutput = /pint|vinil|esmalte|estuco|sellador|imprim|limpieza|aseo/.test(desc)
        ? 30
        : /enchap|cer[aá]m|porcelan|pañet|repello|mamposter|ladrill/.test(desc)
          ? 12
          : it.unidad === "m³"
          ? (/concreto|vaciad|mortero/.test(desc) ? 7 : 12) // m³ vaciado o excavado por día
          : 15;

      const fixLines = (lines: APULineItem[] | undefined, isLaborOrEquip: boolean) => {
        if (!Array.isArray(lines)) return 0;
        let sum = 0;
        for (const ln of lines) {
          let qty = Number(ln.qty) || 0;
          const original = qty;
          const unitPrice = Number(ln.unitPrice) || 0;
          if (
            isAreaOrLin &&
            isLaborOrEquip &&
            /d[ií]a|jornal/i.test(ln.unit ?? "") &&
            qty > 3 / defaultDailyOutput
          ) {
            qty = Number((1 / defaultDailyOutput).toFixed(4));
            ln.qty = qty;
            ln.nota = `Venía ${original} día(s) por cada ${it.unidad}; se corrige a 1/${defaultDailyOutput} de día (lo que realmente se trabaja en 1 ${it.unidad}).`;
          }
          // Totales del trabajo escritos como consumo por unidad: se corrigen por renglón
          // Un renglón de APU OFICIAL no se corrige con reglas de ojo: ya viene del catálogo
          const fixed = /^Oficial /.test(ln.source ?? "") ? { qty } : fixLineQuantity(it.unidad, Number(it.cantidad) || 0, { name: ln.name, unit: ln.unit, qty });
          if (fixed.qty !== qty) {
            qty = fixed.qty;
            ln.qty = qty;
            if (fixed.nota) ln.nota = fixed.nota;
          }
          ln.subtotal = Math.round(qty * unitPrice);
          sum += ln.subtotal;
        }
        return sum;
      };

      const mSum = fixLines(it.materiales, false);
      const lSum = fixLines(it.manoObra, true);
      const eSum = fixLines(it.equipos, true);
      const cd = Math.round(mSum + lSum + eSum);
      if (cd > 0) it.costoDirecto = cd;

      const aiuPct =
        (Number(it.aiu?.administracion) || 0) +
        (Number(it.aiu?.imprevistos) || 0) +
        (Number(it.aiu?.utilidad) || 0);
      it.precioUnitarioTotal = Math.round(it.costoDirecto * (1 + aiuPct / 100));
      const itemQty = Number(it.cantidad) || 0;
      it.subtotal = Math.round(it.precioUnitarioTotal * itemQty);
      const alerta = unitCostAlert(it.unidad, it.descripcion ?? "", it.costoDirecto);
      if (alerta) it.alerta = alerta; else delete it.alerta;
      it.escenarios = escenariosDe(it);

      totalDirectos += Math.round(it.costoDirecto * itemQty);
      totalAIUVal += Math.round((it.precioUnitarioTotal - it.costoDirecto) * itemQty);
      totalUtilidad += Math.round(((it.costoDirecto * (Number(it.aiu?.utilidad) || 0)) / 100) * itemQty);
    }
  }

  if (budget.resumen) {
    const ivaPct = Number(budget.resumen.iva) || 19;
    budget.resumen = resumenDe(totalDirectos, totalAIUVal, totalUtilidad, ivaPct, budget.resumen.ivaBase ?? ivaBaseFor(ivaPct));
  }

  return budget;
}
