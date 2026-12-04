/**
 * 📍 EL PLANO DICE DÓNDE — unión plano ↔ espacios ↔ partidas.
 *
 * Para quien ejecuta la obra sin saber leer planos: cada partida sabe en qué
 * espacio(s) se hace (o si es de toda la obra) y el plano se muestra con esos
 * espacios pintados. Puro y determinístico: lo usa el lector de planos, el
 * presupuesto, el cronograma, el PDF y el enlace del cliente.
 */

import type { APUBudget } from "./budget";

/** Un espacio del plano: rectángulo en coordenadas de la IMAGEN (0 a 1; x de izquierda a derecha, y de arriba abajo). */
export type PlanSpace = { id: number; nombre: string; x: number; y: number; w: number; h: number };
/** El plano que viaja con el presupuesto: su imagen y sus espacios numerados. */
export type PlanMap = { imagen: string; espacios: PlanSpace[] };

const clamp01 = (v: number) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));

/** Nombre normalizado para comparar: sin acentos, sin mayúsculas, sin plural simple. */
export const normName = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9ñ]+/g, " ").trim();

const singular = (w: string) => (w.length > 4 && w.endsWith("s") ? w.slice(0, -1) : w);

/** Palabra principal del espacio, sin números ni modificadores: "ALCOBA PRINCIPAL" → "alcoba". */
const headWord = (nombre: string) =>
  normName(nombre).split(" ")
    .map(singular)
    .filter((w) => w && !/^\d+$/.test(w) && !["de", "del", "la", "el", "los", "las", "y", "en", "principal", "social"].includes(w))[0] ?? "";

/**
 * Espacios a partir de lo que vio la IA en la lámina. Se limpian: cajas dentro
 * de la imagen, sin nombres repetidos, con tamaño mínimo. La numeración (id)
 * es la que verá el usuario en las burbujas.
 */
export function spacesFromReading(pos: Array<{ nombre?: unknown; x0?: unknown; y0?: unknown; x1?: unknown; y1?: unknown }> | undefined): PlanSpace[] {
  const out: PlanSpace[] = [];
  const seen = new Set<string>();
  for (const p of pos ?? []) {
    const nombre = String(p?.nombre ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
    const key = normName(nombre);
    if (!key || seen.has(key)) continue;
    const x0 = clamp01(Number(p?.x0)), y0 = clamp01(Number(p?.y0)), x1 = clamp01(Number(p?.x1)), y1 = clamp01(Number(p?.y1));
    const x = Math.min(x0, x1), y = Math.min(y0, y1), w = Math.abs(x1 - x0), h = Math.abs(y1 - y0);
    if (w < 0.01 || h < 0.01 || x + w > 1.001 || y + h > 1.001) continue;
    seen.add(key);
    out.push({ id: out.length + 1, nombre: nombre.toUpperCase().slice(0, 28), x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000, w: Math.round(w * 1000) / 1000, h: Math.round(h * 1000) / 1000 });
  }
  return out.slice(0, 40);
}

/** Espacios que nombra (explícita o implícitamente) el texto de una partida. [] = no dice → toda la obra. */
export function spacesForItem(descripcion: string, espacios: PlanSpace[]): number[] {
  const d = normName(descripcion);
  if (!d || espacios.length === 0) return [];
  const hit = (t: string) => t.length >= 4 && new RegExp(`(^| )${t}( |$|s |s$)`).test(d);
  // nombra un espacio completo ("alcoba 2") → solo ese; si no, la palabra principal ("alcoba") liga todas las alcobas
  const exactos = espacios.filter((e) => hit(normName(e.nombre)));
  if (exactos.length > 0) return exactos.map((e) => e.id);
  return espacios.filter((e) => hit(headWord(e.nombre))).map((e) => e.id);
}

/**
 * Une el presupuesto con el plano: guarda el plano en el presupuesto y marca
 * cada partida con sus espacios. Devuelve un presupuesto nuevo.
 */
export function linkPlanToBudget(budget: APUBudget, plano: PlanMap | null | undefined): APUBudget {
  if (!plano || !Array.isArray(plano.espacios) || plano.espacios.length === 0) return budget;
  return {
    ...budget,
    plano,
    capitulos: budget.capitulos.map((c) => ({ ...c, items: c.items.map((it) => ({ ...it, espacios: spacesForItem(it.descripcion ?? "", plano.espacios) })) })),
  };
}

/** En palabras simples: dónde se hace una partida. */
export function whereText(ids: number[] | undefined, espacios: PlanSpace[]): string {
  const list = (ids ?? []).map((id) => espacios.find((e) => e.id === id)).filter((e): e is PlanSpace => !!e);
  if (list.length === 0) return "En toda la obra (no es un solo espacio).";
  const names = (arr: PlanSpace[]) => arr.map((e) => `${e.id} (${titleCase(e.nombre)})`).join(", ").replace(/, ([^,]*)$/, " y $1");
  return list.length === espacios.length ? `En toda la obra: los ${list.length} espacios.` : `En el espacio ${list.length === 1 ? names(list) : `espacios ${names(list)}`}.`;
}

const titleCase = (s: string) => s.toLowerCase().replace(/(^| )\p{L}/gu, (c) => c.toUpperCase());

/** Los espacios de una partida, como objetos. */
export const spacesOf = (ids: number[] | undefined, espacios: PlanSpace[] | undefined): PlanSpace[] =>
  (espacios ?? []).filter((e) => (ids ?? []).includes(e.id));
