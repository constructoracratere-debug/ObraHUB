/**
 * GUARDAS DE CANTIDAD POR REGLÓN (APU) — 100% código, sin IA.
 *
 * La IA mezcla, en una misma partida, cantidades TOTALES del trabajo ("50 m² de
 * estuco", "2 galones de pintura") con consumos POR UNIDAD ("0,5 día/m²"). El
 * presupuesto multiplica todo por la cantidad de la partida y sale 10 o 100 veces
 * más caro. Aquí cada renglón se revisa contra el consumo máximo físicamente
 * posible por unidad de partida:
 *   - si pasa del máximo y dividido entre la cantidad sí es posible → era un total,
 *     se convierte a consumo por unidad;
 *   - si ni así es posible → se recorta al máximo;
 *   - las herramientas de consumo (brochas, lijas…) se toman como total del trabajo.
 */

import type { APULineItem } from "./budget";
import { normalizeUnit } from "./units";

/** Consumo máximo por unidad de partida, según el producto. */
const BY_NAME: Array<{ test: RegExp; caps: Record<string, number> }> = [
  { test: /pint|esmalte|sellador|imprim|barniz|laca|stain|diluyente|thinner/, caps: { galón: 0.3, litro: 1.2 } },
  { test: /estuco|masilla|yeso/, caps: { kg: 1, bulto: 0.3 } },
  { test: /mortero|cemento/, caps: { kg: 25, bulto: 0.6 } },
  { test: /adhesivo|pegante|boquilla|lechada/, caps: { bulto: 0.4, kg: 12 } },
  { test: /ladrillo|bloque/, caps: { und: 30 } },
  { test: /cer[aá]m|porcelan|baldos|mosaic/, caps: { "m²": 1.3 } },
  { test: /arena|gravilla|recebo|material granular/, caps: { "m³": 1.1 } },
  { test: /cable|alambre.*cobre/, caps: { m: 3, und: 40 } },
  { test: /conduit|tubo|tuber/, caps: { tubo: 2, m: 8 } },
  { test: /tornillo|clavo|taco\b|lija|cinta|grapa|remache/, caps: { und: 30, rollo: 0.5 } },
  { test: /varilla|acero|fierro|estrib|malla/, caps: { kg: 450, "m²": 60 } },
  { test: /alambre/, caps: { kg: 12 } },
  { test: /formalet|machimbr/, caps: { "m²": 9 } },
  { test: /mezcladora|vibrador|grúa|retro|compactador/, caps: { hora: 8 } },
];

/** Máximos genéricos por unidad del renglón y unidad de la partida. */
const GENERIC: Record<string, Record<string, number>> = {
  "m²": { dia: 0.5, hora: 4, kg: 30, galón: 0.5, litro: 4, bulto: 0.8, und: 30, m: 15, tubo: 3, "m²": 2, "m³": 0.5, caja: 1, rollo: 0.5, par: 5 },
  ml: { dia: 0.5, hora: 4, kg: 30, galón: 0.5, litro: 4, bulto: 0.8, und: 30, m: 3, tubo: 1, "m²": 2, "m³": 0.5, caja: 1, rollo: 0.5, par: 5 },
  "m³": { dia: 4, hora: 8, kg: 500, galón: 6, litro: 25, bulto: 12, und: 100, m: 60, tubo: 12, "m²": 10, "m³": 1.1, caja: 2, rollo: 1, par: 10 },
  und: { dia: 3, hora: 24 },
};

const TOOLS = /brocha|rodillo|bandeja|esp[aá]tula|guante|trapo|pa[nñ]o|pl[aá]stico|masking|cubeta|balde|masillador|lixador|pistola/;

/** Máximo permitido de `lineUnit` por unidad de partida. null = sin tope. */
export function maxPerUnit(itemUnit: string, lineName: string, lineUnit: string): number | null {
  const iu = normalizeUnit(itemUnit), lu = normalizeUnit(lineUnit);
  const name = (lineName ?? "").toLowerCase();
  const gen = GENERIC[iu];
  if (!gen) return null;
  for (const rule of BY_NAME) {
    if (!rule.test.test(name)) continue;
    // arena por m² de losa: 0,5 m³; los demás, el tope del producto si la partida lo permite
    if (iu === "m²" || iu === "ml") return rule.caps[lu] ? Math.min(rule.caps[lu], gen[lu] ?? Infinity) : gen[lu] ?? null;
    // por m³ el consumo es del orden del volumen (7 bultos de cemento por m³): manda el mayor de los dos
    return Math.max(rule.caps[lu] ?? 0, gen[lu] ?? 0) || null;
  }
  return gen[lu] ?? null;
}

/**
 * Corrige la cantidad de un renglón. Devuelve la cantidad por unidad de partida
 * y, si cambió, una nota que explica por qué.
 */
export function fixLineQuantity(itemUnit: string, itemQty: number, line: Pick<APULineItem, "name" | "unit" | "qty">): { qty: number; nota?: string } {
  const raw = Number(line.qty) || 0;
  const iu = normalizeUnit(itemUnit);
  const lu = normalizeUnit(line.unit);
  const name = (line.name ?? "").toLowerCase();
  const esTiempo = lu === "dia" || lu === "hora";
  const masDeUna = itemQty > 1.001;
  const measured = iu === "m²" || iu === "ml" || iu === "m³";

  // Herramientas de consumo en partidas medidas: se compran para el trabajo, no para cada m²
  if (measured && masDeUna && TOOLS.test(name) && raw >= 1 && raw <= 100) {
    const per = raw / itemQty;
    if (per < raw) return { qty: Number(per.toFixed(5)), nota: `Era el total del trabajo (${raw} ${line.unit}); se reparte entre las ${itemQty} ${itemUnit}.` };
  }

  const cap = maxPerUnit(itemUnit, line.name ?? "", line.unit ?? "");
  if (cap == null || raw <= 0 || raw <= cap) return { qty: raw };

  // un total del trabajo nunca es menor que 1: una fracción (0,25 bulto/m²) es un consumo unitario
  if (masDeUna && raw >= 1 && raw / itemQty <= cap) {
    const per = Number((raw / itemQty).toFixed(5));
    return { qty: per, nota: `La IA puso ${raw} ${line.unit} por ${itemUnit} (el total del trabajo); se corrige a ${per} por ${itemUnit}.` };
  }
  if (esTiempo) return { qty: cap, nota: `Venía ${raw} ${line.unit} por ${itemUnit}; se recorta a ${cap} (nadie trabaja ese tiempo en 1 ${itemUnit}).` };
  return { qty: cap, nota: `Venía ${raw} ${line.unit} por ${itemUnit}; se recorta al consumo máximo posible (${cap}).` };
}

/** Costo directo por unidad que no se explica para ese tipo de partida. */
export function unitCostAlert(unidad: string, descripcion: string, costoDirecto: number): string | null {
  const d = (descripcion ?? "").toLowerCase();
  const u = normalizeUnit(unidad);
  const lim =
    /pint|vinil|esmalte|estuco|sellador|imprim|pañet|repello|enchap|cer[aá]m|porcelan|limpieza/.test(d)
      ? 120000
      : u === "m³"
      ? 2500000
      : u === "m²" || u === "ml"
      ? 2000000
      : u === "und"
      ? 12000000
      : Infinity;
  return costoDirecto > lim ? `Este precio por ${unidad} queda muy alto para "${descripcion}". Revísalo antes de enviarlo.` : null;
}
