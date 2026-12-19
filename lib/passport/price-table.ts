/**
 * 🇨🇴 TABLA DE PRECIOS EN RUNTIME — única fuente de precio de material (5D).
 *
 * Arranca con los valores BASE (referencia, sin fuente verificada) y acepta
 * una LISTA IMPORTADA (proveedor, APU propio, SIPSA) que SOBREESCRIBE por
 * material. Cada precio lleva fuente + fecha: lo importado se marca
 * `verified: true` con el nombre del archivo; lo base se marca `false`.
 *
 * El matching material→precio es por SINÓNIMOS (no por `includes`): así
 * "Pañete interior 1:4 e=1.5cm" casa con "PAÑETE" aunque el proveedor lo
 * escriba distinto. Determinista: mismo catálogo + misma lista → mismo precio.
 */

export type PriceLine = { cop: number; unit: string; source: string; updated: string; verified?: boolean };

/** clave canónica → sinónimos que la identifican en un takeoff o en una lista. */
export const PRICE_SYNONYMS: Record<string, string[]> = {
  "Ladrillo": ["ladrillo", "bloque h-10", "mamposteria tableado", "h-10", "h-10 tableado"],
  "Mortero de pega": ["mortero de pega", "mortero pega", "pegante", "mortero 1:4"],
  "Pañete": ["pañete", "repello", "pañete interior", "pañete exterior", "mortero de pañete"],
  "Estuco": ["estuco"],
  "Pintura": ["pintura", "vinilo", "vinilica", "acrílica", "acrilica", "esmalte"],
  "Concreto 3000 PSI": ["concreto 3000", "concreto", "concreto estructural", "fundida"],
  "Acero refuerzo": ["acero refuerzo", "acero 60000", "varilla", "acero corrugado", "barras"],
  "Flejes": ["fleje", "estribo", "estribos"],
  "DAL": ["dal", "acero horizontal", "malla dal"],
  "Alambre": ["alambre", "recocido", "alambre negro"],
  "Impermeabilización": ["impermeabiliz", "membrana", "asfáltica", "asfaltica"],
  "Mortero de nivelación": ["nivelación", "nivelacion", "solado", "mortero de nivelación"],
  "Puerta": ["puerta", "hoja de puerta"],
  "Ventana": ["ventana", "vidrio", "aluminio", "pvc"],
  "Cerámica": ["cerámica", "ceramica", "baldosa", "porcelanato"],
  "Acabado piso": ["acabado piso", "piso laminado", "lamina", "parquet"],
  "Tubería PVC presión": ["tubería presión", "tuberia presion", "pvc presión", "pvc presion", "acueducto", "alimentación"],
  "Tubería PVC sanitario": ["pvc sanitario", "sanitario", "desagüe", "desague", "alcantarillado"],
  "Cable THHN": ["cable", "thhn", "conductor", "cableado"],
  "Conduit": ["conduit", "tubería conduit", "tuberia conduit", "canalización", "canalizacion"],
  "Teja": ["teja", "fibrocemento", "fibra de cemento", "lámina", "lamina asphaltica", "teja de barro"],
  "Madera cercha": ["cercha", "lata de madera", "madera pino", "par", " alfarda "],
  "Panel metálico": ["panel metálico", "panel metalico", "panel prepintado"],
  "Aislante": ["aislante", "lana de roca", "lana de vidrio"],
};

/** Unidad de medida de cada material (los insumos se cotizan en una sola unidad). */
export const UNIT_OF: Record<string, string> = {
  Ladrillo: "und", "Mortero de pega": "m3", Pañete: "m2", Estuco: "m2", Pintura: "m2",
  "Concreto 3000 PSI": "m3", "Acero refuerzo": "kg", Flejes: "kg", DAL: "kg", Alambre: "kg",
  Impermeabilización: "m2", "Mortero de nivelación": "m3", Puerta: "und", Ventana: "m2",
  Cerámica: "m2", "Acabado piso": "m2", "Tubería PVC presión": "ml", "Tubería PVC sanitario": "ml",
  "Cable THHN": "ml", Conduit: "ml", Teja: "m2", "Madera cercha": "m2",
  "Panel metálico": "m2", "Aislante": "m2",
};

/** Valores BASE — REFERENCIA, sin fuente verificada. Se reemplazan por una
 *  lista importada. NO son cotización. */
const BASE_PRICES: Record<string, PriceLine> = {
  "Ladrillo": { cop: 1350, unit: "und", source: "Referencia (sin fuente verificada)", updated: "—", verified: false },
  "Mortero de pega": { cop: 210000, unit: "m3", source: "Referencia (sin fuente verificada)", updated: "—", verified: false },
  "Pañete": { cop: 21000, unit: "m2", source: "Referencia (sin fuente verificada)", updated: "—", verified: false },
  "Estuco": { cop: 12000, unit: "m2", source: "Referencia (sin fuente verificada)", updated: "—", verified: false },
  "Pintura": { cop: 9500, unit: "m2", source: "Referencia (sin fuente verificada)", updated: "—", verified: false },
  "Concreto 3000 PSI": { cop: 590000, unit: "m3", source: "Referencia (sin fuente verificada)", updated: "—", verified: false },
  "Acero refuerzo": { cop: 5300, unit: "kg", source: "Referencia (sin fuente verificada)", updated: "—", verified: false },
  "Flejes": { cop: 5300, unit: "kg", source: "Referencia (sin fuente verificada)", updated: "—", verified: false },
  "DAL": { cop: 5300, unit: "kg", source: "Referencia (sin fuente verificada)", updated: "—", verified: false },
  "Alambre": { cop: 4800, unit: "kg", source: "Referencia (sin fuente verificada)", updated: "—", verified: false },
  "Impermeabilización": { cop: 14000, unit: "m2", source: "Referencia (sin fuente verificada)", updated: "—", verified: false },
  "Mortero de nivelación": { cop: 210000, unit: "m3", source: "Referencia (sin fuente verificada)", updated: "—", verified: false },
  "Puerta": { cop: 390000, unit: "und", source: "Referencia (sin fuente verificada)", updated: "—", verified: false },
  "Ventana": { cop: 230000, unit: "m2", source: "Referencia (sin fuente verificada)", updated: "—", verified: false },
  "Cerámica": { cop: 46000, unit: "m2", source: "Referencia (sin fuente verificada)", updated: "—", verified: false },
  "Acabado piso": { cop: 38000, unit: "m2", source: "Referencia (sin fuente verificada)", updated: "—", verified: false },
  "Tubería PVC presión": { cop: 9800, unit: "ml", source: "Referencia (sin fuente verificada)", updated: "—", verified: false },
  "Tubería PVC sanitario": { cop: 8600, unit: "ml", source: "Referencia (sin fuente verificada)", updated: "—", verified: false },
  "Cable THHN": { cop: 4200, unit: "ml", source: "Referencia (sin fuente verificada)", updated: "—", verified: false },
  "Conduit": { cop: 3100, unit: "ml", source: "Referencia (sin fuente verificada)", updated: "—", verified: false },
  "Teja": { cop: 19500, unit: "m2", source: "Referencia (sin fuente verificada)", updated: "—", verified: false },
  "Panel metálico": { cop: 95000, unit: "m2", source: "Referencia (sin fuente verificada)", updated: "—", verified: false },
  "Aislante": { cop: 22000, unit: "m2", source: "Referencia (sin fuente verificada)", updated: "—", verified: false },
  "Madera cercha": { cop: 21500, unit: "m2", source: "Referencia (sin fuente verificada)", updated: "—", verified: false },
};

let table: Record<string, PriceLine> = { ...BASE_PRICES };

/** Catálogo vigente (clonado: nadie muta la tabla por accidente). */
export function PRICES(): Record<string, PriceLine> { return { ...table }; }

const normUnit = (u: string) => u.toLowerCase().replace("²", "2").replace("³", "3").replace(/\s/g, "");

/**
 * Casa un texto de material (del takeoff o de una lista) con su clave canónica.
 * Si se pasa la UNIDAD de la cantidad, gana la clave que se vende en esa misma
 * unidad: "Pañete mortero 1:4" medido en m² casa con PAÑETE ($/m²) y no con
 * "mortero 1:4" ($/m³) — antes salía 20 veces caro. Sin unidad compatible se
 * conserva el sinónimo más largo.
 */
export function matchPriceKey(material: string, unit?: string): string {
  const m = material.toLowerCase();
  const u = unit ? normUnit(unit) : "";
  // la clave con el sinónimo MÁS LARGO gana ("pañete exterior" > "pañete")
  let best = "", bestLen = 0, bestAny = "", bestAnyLen = 0;
  for (const [key, syns] of Object.entries(PRICE_SYNONYMS)) {
    for (const s of syns) {
      if (!m.includes(s)) continue;
      if (s.length > bestAnyLen) { bestAny = key; bestAnyLen = s.length; }
      if (u && table[key] && normUnit(table[key].unit) === u && s.length > bestLen) { best = key; bestLen = s.length; }
    }
  }
  return best || bestAny;
}

/** Precio vigente de un material (por sinónimos, en la unidad en que se mide). Sin match → cop 0. */
export function priceOf(material: string, unit?: string): PriceLine {
  const k = matchPriceKey(material, unit);
  return k && table[k] ? table[k] : { cop: 0, unit: "und", source: "—", updated: "?", verified: false };
}

export type ImportRow = { material: string; unit?: string; cop: number };

/**
 * Aplica una lista importada. Cada fila se casa con la clave canónica por
 * sinónimos; las que no casan se DEVUELVEN para que el usuario las vea (no se
 * descartan en silencio). Devuelve resumen trazable.
 */
export function applyImportedList(rows: ImportRow[], sourceLabel: string, dateIso: string): { applied: number; unmatched: string[]; lines: string[] } {
  let applied = 0; const unmatched: string[] = []; const lines: string[] = [];
  for (const r of rows) {
    if (!r || typeof r.cop !== "number" || !(r.cop > 0)) continue;
    const k = matchPriceKey(r.material ?? "");
    if (!k) { unmatched.push(r.material); continue; }
    const unit = r.unit && r.unit.trim() ? r.unit.trim() : table[k].unit;
    table[k] = { cop: Math.round(r.cop), unit, source: sourceLabel, updated: dateIso, verified: true };
    applied++; lines.push(`${k} → $${Math.round(r.cop).toLocaleString("es-CO")}/${unit} (${sourceLabel})`);
  }
  return { applied, unmatched, lines };
}

// ── Persistencia (navegador): la lista importada sobrevive al recargar ──────
const STORAGE_KEY = "obrahub-price-list-v1";
type StoredList = { label: string; date: string; rows: Array<{ material: string; unit?: string; cop: number }> };

/** Guarda la lista importada y la aplica. No-op en el servidor. */
export function persistImportedList(rows: ImportRow[], sourceLabel: string, dateIso: string): ReturnType<typeof applyImportedList> {
  if (typeof window !== "undefined") {
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ label: sourceLabel, date: dateIso, rows } satisfies StoredList)); } catch { /* cuota llena */ }
  }
  return applyImportedList(rows, sourceLabel, dateIso);
}

/** Vuelve a aplicar la lista guardada (al montar el cliente). True si había una. */
export function rehydrateImportedList(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    const st = JSON.parse(raw) as StoredList;
    if (!Array.isArray(st.rows)) return false;
    applyImportedList(st.rows, st.label, st.date);
    return true;
  } catch { return false; }
}

/** Nombre de la lista guardada (para mostrarla en la UI) o null. */
export function storedListLabel(): { label: string; date: string } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const st = JSON.parse(raw) as StoredList;
    return { label: st.label, date: st.date };
  } catch { return null; }
}

/** Quita la lista importada y vuelve a los valores base. */
export function clearImportedList(): void {
  resetPrices();
  if (typeof window === "undefined") return;
  try { window.localStorage.removeItem(STORAGE_KEY); } catch { /* */ }
}

/** Restaura los valores base (para tests y para "quitar lista"). */
export function resetPrices(): void { table = { ...BASE_PRICES }; }

/** Cuántas claves tienen precio verificado por una lista importada. */
export function verifiedCount(): { verified: number; total: number } {
  const all = Object.values(table);
  return { verified: all.filter((p) => p.verified).length, total: all.length };
}
