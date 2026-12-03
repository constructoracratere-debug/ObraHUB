/**
 * UNIDADES DE MEDIDA — un solo lugar para nombrarlas, convertirlas y validarlas.
 *
 * La IA y la base de precios escriben la misma unidad de varias formas ("m2", "M²",
 * "metros cuadrados"). Aquí se normalizan a UNA escritura por unidad, se dice qué
 * dimensiones son compatibles entre sí y cómo se convierten los empaques.
 * Ningún precio ni cantidad se multiplica sin antes pasar por aquí.
 */

/** Unidades tal como las maneja la base de precios (price_items.unit). */
export const DB_UNITS = [
  "und", "m", "ml", "m²", "m³", "kg", "bulto", "litro", "galón", "lamina", "tabla", "tubo", "rollo", "caja", "par", "dia", "hora",
] as const;

/** escritura libre → unidad canónica */
const ALIASES: Record<string, string> = {
  // unidad
  unidad: "und", unidades: "und", und: "und", unid: "und", ud: "und", uds: "und", un: "und", u: "und", unit: "und", pza: "und", pieza: "und", piezas: "und", juego: "und", jgo: "und", global: "global",
  // metro cuadrado
  "m2": "m²", "m²": "m²", mtr2: "m²", metro2: "m²", mt2: "m²", "m^2": "m²", mtro2: "m²", "metro cuadrado": "m²", "metros cuadrados": "m²", "m cuadrado": "m²", "metros2": "m²", "mc": "m²",
  // metro cúbico
  m3: "m³", "m³": "m³", mtr3: "m³", metro3: "m³", mt3: "m³", "m^3": "m³", "metro cubico": "m³", "metros cubicos": "m³", "metro cúbico": "m³", "metros cúbicos": "m³",
  // metro lineal
  ml: "ml", "m.l": "ml", "ml.": "ml", mlineal: "ml", "metro lineal": "ml", "metros lineales": "ml", "m lineal": "ml", "m. lineal": "ml", "metroLineal": "ml", "mtro lineal": "ml", "mlr": "ml",
  // metro
  m: "m", mt: "m", mtro: "m", metro: "m", metros: "m", "m.": "m", mts: "m", "mtr": "m", "mtr.": "m",
  // kilo
  kg: "kg", kgs: "kg", kilo: "kg", kilos: "kg", kilogramo: "kg", kilogramos: "kg", k: "kg",
  // bulto
  bulto: "bulto", bultos: "bulto", saco: "bulto", sacos: "bulto",
  // litro
  l: "litro", lt: "litro", lts: "litro", litro: "litro", litros: "litro", lit: "litro",
  // galón
  "galón": "galón", galon: "galón", gal: "galón", galones: "galón", gln: "galón", gl: "galón",
  // lámina / tabla / tubo / rollo / caja
  lamina: "lamina", "lámina": "lamina", laminas: "lamina", "láminas": "lamina", plancha: "lamina", tablero: "lamina",
  tabla: "tabla", tablas: "tabla", tableta: "tabla",
  tubo: "tubo", tubos: "tubo", tramo: "tubo",
  rollo: "rollo", rollos: "rollo",
  caja: "caja", cajas: "caja",
  par: "par", pares: "par",
  // tiempo
  dia: "dia", día: "dia", dias: "dia", días: "dia", jornal: "dia", jornada: "dia", d: "dia", hr: "hora", hora: "hora", horas: "hora", h: "hora",
};

/** Dimensión de cada unidad: solo se puede convertir dentro de la misma dimensión. */
const DIMENSION: Record<string, string> = {
  und: "cantidad", par: "cantidad", gl: "cantidad", juego: "cantidad", pieza: "cantidad",
  m: "longitud", ml: "longitud",
  "m²": "superficie",
  "m³": "volumen",
  kg: "masa",
  bulto: "empaque", lamina: "empaque", tubo: "empaque", rollo: "empaque", caja: "empaque", tabla: "empaque",
  litro: "volumen", galón: "volumen",
  dia: "tiempo", hora: "tiempo",
};
// Nota: "bulto/lamina/tubo..." son empaques de otra unidad; la conversión real
// (cuántos kg o m trae cada uno) se resuelve con packSize().

/** Devuelve la unidad en su escritura canónica. Si no se reconoce, la devuelve en minúsculas sin espacios. */
export function normalizeUnit(raw: string | undefined | null, fallback = "und"): string {
  const key = (raw ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  if (!key) return fallback;
  return ALIASES[key] ?? ALIASES[key.replace(/[.,;]+$/, "")] ?? key;
}

export const isAreaUnit = (u: string | undefined | null) => normalizeUnit(u) === "m²";
export const isLinearUnit = (u: string | undefined | null) => ["m", "ml"].includes(normalizeUnit(u));
export const isVolumeUnit = (u: string | undefined | null) => normalizeUnit(u) === "m³";
export const isCountUnit = (u: string | undefined | null) => ["und", "par"].includes(normalizeUnit(u));
export const isDayUnit = (u: string | undefined | null) => normalizeUnit(u) === "dia";

/** ¿La unidad es una de las que maneja la base de precios? */
export const isKnownUnit = (u: string | undefined | null) => DB_UNITS.includes(normalizeUnit(u) as (typeof DB_UNITS)[number]) || ["unidad", "m2"].includes((u ?? "").trim());

/** Muestra una unidad para el usuario. */
export function displayUnit(u: string | undefined | null): string {
  const n = normalizeUnit(u);
  return { und: "und", ml: "ml", "m²": "m²", "m³": "m³", galón: "galón", lamina: "lámina", dia: "día" }[n] ?? n;
}

/**
 * Cuánto trae un empaque, leído del NOMBRE del ítem de la base:
 *   "(bulto 50kg)" → { dim: "kg", size: 50 } · "(6m)" → { dim: "m", size: 6 }
 *   "(lámina 1.22x2.44m)" o "(2.44x1.10m)" → { dim: "m²", size: 2.97 }
 *   "(caja 100)" o "caja 100 und" → { dim: "und", size: 100 } · "(rollo 20m)" → { dim: "m", size: 20 }
 */
export function packSize(name: string, unit?: string): { dim: string; size: number } | null {
  const s = name.toLowerCase();
  const n = (re: RegExp) => {
    const m = s.match(re);
    return m ? Number(m[1].replace(",", ".")) : NaN;
  };
  const kg = n(/(\d+(?:[.,]\d+)?)\s*kg/);
  if (Number.isFinite(kg)) return { dim: "kg", size: kg };
  const lam = s.match(/(\d+(?:[.,]\d+)?)\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*m/);
  if (lam) return { dim: "m²", size: Number(lam[1].replace(",", ".")) * Number(lam[2].replace(",", ".")) };
  const m = n(/(\d+(?:[.,]\d+)?)\s*m\b/);
  if (Number.isFinite(m) && /tubo|rollo|tabla/.test(s)) return { dim: "m", size: m };
  const und = n(/\b(?:caja|rollo|paquete|bolsa)\s*(\d+(?:[.,]\d+)?)\s*(?:und|unid|unidad|unidades)?\b/);
  if (Number.isFinite(und) && /caja|bolsa|paquete/.test(s)) return { dim: "und", size: und };
  // "(tabla 2"x4"x3m)" → los metros del largo
  if (/tabla/.test(s)) {
    const len = s.match(/(\d+(?:[.,]\d+)?)\s*m\)/);
    if (len) return { dim: "m", size: Number(len[1].replace(",", ".")) };
  }
  if (/bulto|saco/.test(s)) return { dim: "kg", size: 50 };
  if (/tubo/.test(s)) return { dim: "m", size: 6 };
  if (/rollo/.test(s)) return { dim: "m", size: 20 }; // cinta aislante
  return null;
}

/**
 * Convierte `qty` de `from` a la unidad `to` de un ítem cuyo nombre dice el empaque.
 * Devuelve null si no hay conversión confiable (dimensiones distintas sin empaque).
 */
export function convertUnit(qty: number, from: string, to: string, itemName = ""): number | null {
  const a = normalizeUnit(from, ""), b = normalizeUnit(to, "");
  if (qty <= 0 || !a || !b) return null;
  if (a === b) return qty;
  const da = DIMENSION[a] ?? a, dbb = DIMENSION[b] ?? b;
  if (da === dbb) {
    // misma dimensión: litro ↔ galón (1 galón = 3.785 L)
    if (a === "litro" && b === "galón") return qty / 3.785;
    if (a === "galón" && b === "litro") return qty * 3.785;
    if (a === "ml" && b === "m") return qty;
    if (a === "m" && b === "ml") return qty;
  }
  // contenido → empaque (kg → bulto, m → tubo, m² → lámina, und → caja)
  const pack = packSize(itemName, b);
  if (pack && pack.size > 0 && (DIMENSION[pack.dim] ?? pack.dim) === da) return qty / pack.size;
  // empaque → contenido
  const packA = packSize(itemName, a);
  if (packA && packA.size > 0 && (DIMENSION[packA.dim] ?? packA.dim) === dbb) return qty * packA.size;
  return null;
}

/** ¿Se puede pasar de una unidad a otra sin inventar nada? */
export const canConvert = (from: string, to: string, itemName = "") => convertUnit(1, from, to, itemName) !== null;

/** Unidad del contenido de un empaque: "(bulto 50kg)" → "kg", "(6m)" → "m". Null si no es empaque. */
export function contentUnit(itemName: string): string | null {
  return packSize(itemName)?.dim ?? null;
}

/**
 * Unidad de una partida de presupuesto cuando la IA puede haberla escrito mal.
 * Si la unidad declarada es una medida real (m², m³, ml, kg…) se normaliza y se respeta.
 * Si dijo "und"/"global"/nada, se mira si la descripción trae la medida
 * ("Pintar 40 m2 de muro" con cantidad 40 → m²) para no cobrar un jornal por unidad.
 */
export function inferItemUnit(declared: string | undefined | null, text: string, qty = 0): string {
  const d = normalizeUnit(declared, "");
  if (d && !["und", "global"].includes(d) && isKnownUnit(d)) return d;
  const re = /(\d+(?:[.,]\d+)?)\s*(m2|m²|m\^2|metros? cuadrados?|m3|m³|metros? c[uú]bicos?|ml|m\.l\.?|metros? lineales?|m\b|metros?\b|kg|kilos?)/gi;
  for (const m of text.matchAll(re)) {
    const n = Number(m[1].replace(",", "."));
    if (qty > 0 && Math.abs(n - qty) > Math.max(0.01, qty * 0.02)) continue;
    return normalizeUnit(m[2]);
  }
  return d || "und";
}
