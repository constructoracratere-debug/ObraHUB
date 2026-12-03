/**
 * CONTROL DE UNIDADES Y CANTIDADES DEL LECTOR DE PLANOS — 100% código, sin IA.
 *
 * La IA propone partidas y materiales; AQUÍ se decide qué se publica:
 *  1. Unidades: toda unidad se normaliza (lib/units.ts) y cada material queda en la
 *     unidad EXACTA en que la base lo vende (bulto, tubo, lámina, galón…).
 *  2. Áreas: si la lámina trajo tramos de muro, los m² de muro, pañete y pintura
 *     se calculan aquí (Σ tramos × altura − vanos), no con la aritmética de la IA.
 *  3. Materiales con rendimiento conocido: la cantidad por unidad de partida se
 *     compara con el estándar. Fuera de banda (±60%) se reemplaza y se marca
 *     "ajustado". Los obligatorios que falten se agregan.
 *  4. Días: cada unidad tiene una banda físicamente posible (m²: 0.025–0.5 día).
 */

import type { PriceItem } from "@/lib/prices";
import { convertUnit, isKnownUnit, normalizeUnit, packSize } from "@/lib/units";
import type { CountItem, CountMaterial, SheetReading } from "./reader";

type RawMaterial = { nombre?: unknown; codigo?: unknown; cantidad?: unknown; unidad?: unknown; precioUnitarioCOP?: unknown };

const isM2 = (u: string) => normalizeUnit(u) === "m²";
const isUnd = (u: string) => normalizeUnit(u) === "und";
const isKg = (u: string) => normalizeUnit(u) === "kg";
const has = (s: string, re: RegExp) => re.test(s.toLowerCase());
const kgPerBulto = (db: PriceItem) => packSize(db.name)?.size || 50;
const r2 = (n: number) => Math.round(n * 100) / 100;

const PISO = /piso|enchap|cer[aá]m|porcelan|baldos|mosaic/;
const PARED = /muro|pared|pa[nñ]et|repello|estuco|masilla|enluc|pint/;
const PUNTO_ELEC = /punto|iluminaci|luz|luminaria|tomacorriente|toma\b|interruptor|salida/;
const APARATO = /aparato|inodoro|lavamanos|ducha|lavaplatos|lavadero|sanitario|punto|ba[nñ]o/;

/** Rendimiento de materiales por unidad de partida (vivienda, Colombia). */
const MATERIAL_RULES: Array<{ codes: string[]; per: (item: string, unit: string, db: PriceItem) => number | null }> = [
  { codes: ["MAT-003"], per: (i, u, db) => (isM2(u) ? ((has(i, /pa[nñ]et|repello|estuco|masilla|enluc/) ? 24 : has(i, /muro|ladrill|bloque/) ? 8 : 0) / kgPerBulto(db)) || null : null) },
  { codes: ["MAT-022"], per: (i, u) => (isM2(u) && has(i, PISO) ? 5 / 25 : null) }, // adhesivo: 5 kg/m², bulto 25 kg
  { codes: ["MAT-023"], per: (i, u) => (isM2(u) && has(i, PISO) ? 0.5 / 5 : null) }, // boquilla: 0.5 kg/m², bulto 5 kg
  { codes: ["MAT-015", "MAT-016", "MAT-017"], per: (i, u) => (isM2(u) && has(i, /pint|esmalte|vinil/) ? 1 / 15 : null) }, // dos manos: 15 m² por galón
  { codes: ["MAT-074"], per: (i, u) => (isM2(u) ? 1 / 30 : null) }, // sellador, una mano
  { codes: ["MAT-018"], per: (i, u) => (isM2(u) ? 1 / 14 : null) }, // masilla: bulto de 25 kg rinde 14 m²
  { codes: ["MAT-020", "MAT-021"], per: (i, u) => (isM2(u) ? 1.08 : null) }, // 8% de desperdicio
  { codes: ["MAT-011", "MAT-013", "MAT-014"], per: (i, u) => (isM2(u) && has(i, /muro|pared/) ? 12.5 * 1.05 : null) }, // 12.5 und/m² + 5%
  { codes: ["MAT-008"], per: (i, u) => (isKg(u) && has(i, /varilla|acero|fierro|armadura|estrib|fleje|refuerzo/) ? 1 : null) },
  { codes: ["MAT-010"], per: (i, u) => (isKg(u) && has(i, /varilla|acero|fierro|armadura|estrib|fleje|zapata|viga|columna|refuerzo/) ? 12 / 1000 : null) }, // 12 kg de alambre por tonelada
  { codes: ["MAT-039", "MAT-040"], per: (i, u) => (isUnd(u) && has(i, PUNTO_ELEC) ? 3 / 6 : null) }, // 3 m de conduit por punto, tubo de 6 m
  { codes: ["MAT-032", "MAT-033", "MAT-051", "MAT-052", "MAT-053"], per: (i, u) => (isUnd(u) && has(i, PUNTO_ELEC) ? (has(i, /iluminaci|luz|luminaria/) ? 20 : 30) : null) }, // 2 o 3 conductores × ~10 m
  { codes: ["MAT-041", "MAT-042", "MAT-034", "MAT-035", "MAT-054", "MAT-055", "MAT-056"], per: (i, u) => (isUnd(u) && has(i, PUNTO_ELEC) ? 1 : null) },
  { codes: ["MAT-030"], per: (i, u) => (isUnd(u) && has(i, APARATO) ? 6 / 6 : null) }, // 6 m de tubería de agua por aparato
  { codes: ["MAT-031"], per: (i, u) => (isUnd(u) && has(i, APARATO) ? (has(i, /inodoro|sanitario|ba[nñ]o/) ? 6 : 3) / 6 : null) },
  // concreto 1:2:3 por m³ vaciado: 7 bultos de cemento, 0.55 m³ de arena, 0.75 m³ de gravilla
  // mortero de cemento y arena (cuando no hay premezclado): pañete de 1.5 cm ≈ 4.3 kg de cemento y 0.012 m³ de arena por m²
  { codes: ["MAT-001"], per: (i, u) => (normalizeUnit(u) === "m³" && has(i, /concreto|vaciad|losa|zapata|columna|viga/) ? 7 : isM2(u) && has(i, /pa[nñ]et|repello|estuco|enluc/) ? 4.3 / 50 : null) },
  { codes: ["MAT-004", "MAT-005"], per: (i, u) => (normalizeUnit(u) === "m³" && has(i, /concreto|vaciad/) ? 0.55 : isM2(u) && has(i, /pa[nñ]et|repello|estuco|enluc/) ? 0.012 : null) },
  { codes: ["MAT-006", "MAT-077"], per: (i, u) => (normalizeUnit(u) === "m³" && has(i, /concreto|vaciad/) ? 0.75 : null) },
];

/**
 * Materiales que una partida no puede dejar por fuera, por TIPO (cualquiera de la lista sirve:
 * si la IA eligió bloque no se le agrega ladrillo). Solo aplican a la partida que corresponde.
 */
const MURO = /muro|ladrill|bloque|mamposter/;
const ACABADO_PARED = /pa[nñ]et|repello|estuco|masilla|enluc|pint/;
const PUNTO_AGUA = /aparato|inodoro|lavamanos|ducha|lavaplatos|lavadero|sanitario|punto (de )?(agua|desag|sanitario)/;
const REQUIRED: Array<{ when: (item: string) => boolean; unit: (u: string) => boolean; anyOf: string[][] }> = [
  { when: (i) => MURO.test(i) && !ACABADO_PARED.test(i), unit: isM2, anyOf: [["MAT-011", "MAT-012", "MAT-013", "MAT-014"], ["MAT-003", "MAT-001"]] },
  { when: (i) => PUNTO_ELEC.test(i), unit: isUnd, anyOf: [["MAT-039", "MAT-040"], ["MAT-041", "MAT-042"], ["MAT-032", "MAT-033", "MAT-051", "MAT-052", "MAT-053"]] },
  { when: (i) => /varilla|acero|fierro|armadura|estrib|fleje/.test(i), unit: isKg, anyOf: [["MAT-010"]] },
  { when: (i) => PISO.test(i), unit: isM2, anyOf: [["MAT-020", "MAT-021"], ["MAT-022"], ["MAT-023"]] },
  { when: (i) => /pint|esmalte|vinil/.test(i), unit: isM2, anyOf: [["MAT-015", "MAT-016", "MAT-017"]] },
  { when: (i) => PUNTO_AGUA.test(i) && !PUNTO_ELEC.test(i), unit: isUnd, anyOf: [["MAT-030", "MAT-031"]] },
  { when: () => true, unit: (u) => normalizeUnit(u) === "m³", anyOf: [["MAT-001"], ["MAT-004", "MAT-005"], ["MAT-006", "MAT-077"]] },
];
/** Del grupo "concreto" solo se exige cuando la partida es concreto; se filtra abajo por el nombre. */

/** Días por unidad de partida: mínimo y máximo posibles para una cuadrilla. */
const DAY_BAND: Record<string, [number, number]> = {
  "m²": [1 / 40, 1 / 2],
  "m³": [1 / 20, 1 / 0.25],
  und: [1 / 30, 4],
  par: [1 / 30, 4],
  kg: [1 / 400, 1 / 50],
  m: [1 / 60, 1 / 0.5],
  ml: [1 / 60, 1 / 0.5],
};

const BAND = 1.6; // la cifra de la IA se acepta si está entre 0.6× y 1.6× el estándar

/** Coloca (o corrige) en la partida el material de la base `db`, en la unidad de la base. */
function fixMaterial(list: CountMaterial[], db: PriceItem, raw: RawMaterial | undefined, item: string, unidad: string, cantidad: number, flags: { ajustados: number; dudosos: number }): void {
  const rule = MATERIAL_RULES.find((r) => r.codes.includes(db.code ?? ""));
  const std = rule ? rule.per(item, unidad, db) : null;
  const from = normalizeUnit(raw?.unidad == null ? "" : String(raw.unidad), "");
  let qty = raw ? Number(raw.cantidad) || 0 : 0;
  let ajustado = !raw;

  // La IA escribió otra unidad: se convierte con el empaque del ítem, o se avisa.
  if (raw && from && from !== normalizeUnit(db.unit)) {
    const conv = convertUnit(qty, from, db.unit, db.name);
    if (conv != null) qty = conv;
    else flags.dudosos++;
  } else if (raw && from && !isKnownUnit(from)) flags.dudosos++;

  if (std != null) {
    const target = std * cantidad;
    if (qty <= 0 || qty < target / BAND || qty > target * BAND) {
      qty = target;
      ajustado = true;
    }
  }
  const mat: CountMaterial = { nombre: db.name, codigo: db.code ?? null, cantidad: r2(qty), unidad: db.unit, precioUnitarioCOP: db.priceCop, esEstimado: false };
  if (ajustado) {
    mat.ajustado = true;
    flags.ajustados++;
  }
  const idx = list.findIndex((m) => m.codigo === db.code);
  if (idx >= 0) list[idx] = mat; else list.push(mat);
}

export function sanitizeCounts(rawItems: any[], ctx: { prices: PriceItem[]; lecturas: SheetReading[] }): { conteo: CountItem[]; advertencias: string[] } {
  const byCode = new Map<string, PriceItem>();
  for (const p of ctx.prices) if (p.code && !byCode.has(p.code)) byCode.set(p.code, p);
  const advertencias: string[] = [];
  const flags = { ajustados: 0, dudosos: 0 };

  // ── Geometría leída en las láminas ──
  const alturas = ctx.lecturas.map((l) => l.alturaLibreM).filter((h): h is number => h != null && h >= 2.2 && h <= 3.5);
  const altura = alturas[0] ?? 2.5;
  const tramos = ctx.lecturas.flatMap((l) => l.muros).filter((m) => m.longitudM > 0 && m.longitudM < 200);
  const vanosM2 = ctx.lecturas.flatMap((l) => l.vanos).reduce((s, v) => s + v.anchoM * (v.altoM ?? (/ventana/i.test(v.tipo) ? 1.2 : 2.1)), 0);
  const metrosMuro = tramos.reduce((s, m) => s + m.longitudM, 0);
  const muroM2 = tramos.length >= 3 ? Math.max(1, metrosMuro * altura - vanosM2) : null;
  const pisoAreas = ctx.lecturas.flatMap((l) => l.areas).map((a) => a.m2).filter((m2): m2 is number => m2 != null && m2 > 0 && m2 < 400);
  const pisoM2 = pisoAreas.length >= 2 ? Math.max(1, pisoAreas.reduce((s, a) => s + a, 0)) : null;

  // ── 1 · Partidas: unidad, días y área ──
  const conteo: CountItem[] = [];
  const fuente: any[] = []; // rawItem de origen, paralelo a conteo
  for (const it of rawItems) {
    const rawQty = Number(it?.cantidad);
    const cantidad = Number.isFinite(rawQty) ? rawQty : Number(String(it?.cantidad ?? "").replace(/[^\d.\-]/g, "")) || 0;
    const item = typeof it?.item === "string" ? it.item.trim() : "";
    if (cantidad <= 0 || !item) continue;

    let unidad = normalizeUnit(String(it?.unidad ?? ""), "");
    if (!unidad || !isKnownUnit(unidad)) {
      unidad = has(item, PISO) || has(item, PARED) ? "m²" : has(item, /concreto|excavaci|relleno|material granular/i) ? "m³" : has(item, /cable|tuber[ií]a|conduit|cerca|malla|borde|z[oó]calo|guardamisa/i) ? "m" : has(item, /varilla|acero|fierro|alambre/i) && cantidad > 50 ? "kg" : "und";
      advertencias.push(`La partida "${item}" venía sin unidad clara: se tomó como ${unidad}. Revísalo.`);
    }

    let dias = Math.max(0, Number(it?.dias) || 0);
    const notas: string[] = [];
    const banda = DAY_BAND[unidad];
    if (banda) {
      const min = banda[0] * cantidad, max = banda[1] * cantidad;
      if (dias > 0 && dias < min) { dias = min; notas.push(`días corregidos a ${r2(min)}: venían ${r2(Number(it.dias))}, muy pocos para ${cantidad} ${unidad}`); }
      else if (dias > max) { dias = max; notas.push(`días corregidos a ${r2(max)}: venían ${r2(Number(it.dias))}, demasiados para ${cantidad} ${unidad}`); }
    }
    if (dias <= 0) continue;

    fuente.push(it);
    conteo.push({
      item, cantidad: r2(cantidad), unidad,
      origen: typeof it.origen === "string" ? it.origen : "",
      rendimiento: typeof it.rendimiento === "string" ? it.rendimiento : "",
      dias: r2(dias),
      estimada: it.estimada === true,
      materiales: [],
      nota: [typeof it.nota === "string" ? it.nota : "", ...notas].filter(Boolean).join(" · "),
    });
  }

  // ── 2 · Áreas calculadas en código (la aritmética de la IA no se usa) ──
  const corregir = (c: CountItem, target: number, texto: string) => {
    const antes = c.cantidad;
    c.cantidad = r2(target);
    c.dias = r2(Math.max(0.25, c.dias * (target / antes)));
    c.estimada = true;
    c.origen = `${c.origen} · CORREGIDO: la IA dio ${antes} m²; ${texto}`;
  };
  /** Partidas que cubren cada una TODA la superficie (muro, pañete, pintura): se comparan una por una. */
  const revisarSuperficie = (grupo: CountItem[], target: number, texto: string, tol: [number, number] = [0.8, 1.25]) => {
    const suma = grupo.reduce((s, c) => s + c.cantidad, 0);
    // "muros perimetrales" + "muros interiores": cada línea es una parte, juntas dan el total → se respetan
    const esParticion = grupo.length > 1 && suma >= target * tol[0] && suma <= target * tol[1] && grupo.every((c) => c.cantidad < target * 0.95);
    if (esParticion) return;
    for (const c of grupo) if (c.cantidad < target * tol[0] || c.cantidad > target * tol[1]) corregir(c, target, texto);
  };
  /** Partidas que se reparten una superficie (piso por tipo de acabado): se compara la suma. */
  const revisarConjunto = (grupo: CountItem[], target: number, texto: string, tol: [number, number]) => {
    const suma = grupo.reduce((s, c) => s + c.cantidad, 0);
    if (suma <= 0 || suma >= target * tol[0] && suma <= target * tol[1]) return;
    for (const c of grupo) {
      const antes = c.cantidad;
      c.cantidad = r2(c.cantidad * (target / suma));
      c.dias = r2(Math.max(0.25, c.dias * (target / suma)));
      c.estimada = true;
      c.origen = `${c.origen} · CORREGIDO: la IA dio ${antes} m²; ${texto}`;
    }
    advertencias.push(`Área corregida en ${grupo.map((c) => c.item).join(", ")}: ${texto}`);
  };
  if (muroM2 != null) {
    const esPared = (c: CountItem) => c.unidad === "m²" && PARED.test(c.item.toLowerCase()) && !PISO.test(c.item.toLowerCase());
    const txtMuro = `${metrosMuro.toFixed(1)} m de muro leídos × ${altura.toFixed(2)} m de altura − vanos = ${muroM2.toFixed(1)} m²`;
    revisarSuperficie(conteo.filter((c) => esPared(c) && !/techo|cielo/i.test(c.item.toLowerCase())), muroM2, txtMuro);
    if (pisoM2 != null) {
      const t = muroM2 + pisoM2;
      revisarSuperficie(conteo.filter((c) => esPared(c) && /techo|cielo/i.test(c.item.toLowerCase())), t, `paredes ${muroM2.toFixed(1)} m² + techo ${pisoM2.toFixed(1)} m² = ${t.toFixed(1)} m²`);
    }
  }
  if (pisoM2 != null) {
    revisarConjunto(conteo.filter((c) => c.unidad === "m²" && PISO.test(c.item.toLowerCase()) && !/pared|muro/i.test(c.item.toLowerCase())), pisoM2, `el cuadro de áreas de la lámina suma ${pisoM2.toFixed(1)} m²`, [0.7, 1.3]);
  }

  // ── 3 · Materiales, en la unidad de la base y controlados por rendimiento ──
  conteo.forEach((c, k) => {
    const it = fuente[k];
    const rawMats: RawMaterial[] = Array.isArray(it?.materiales) ? it.materiales : [];
    const vistos = new Set<string>();
    for (const raw of rawMats) {
      const db = raw?.codigo != null ? byCode.get(String(raw.codigo)) : undefined;
      if (!db) {
        const u = normalizeUnit(String(raw?.unidad ?? ""));
        const q = Number(raw?.cantidad) || 0, pu = Number(raw?.precioUnitarioCOP) || 0;
        const nombre = typeof raw?.nombre === "string" ? raw.nombre.trim() : "";
        if (q > 0 && pu > 0 && nombre) c.materiales.push({ nombre, codigo: null, cantidad: r2(q), unidad: u, precioUnitarioCOP: pu, esEstimado: true });
        continue;
      }
      vistos.add(db.code!);
      fixMaterial(c.materiales, db, raw, c.item, c.unidad, c.cantidad, flags);
    }
    const li = c.item.toLowerCase();
    for (const req of REQUIRED) {
      if (!req.when(li) || !req.unit(c.unidad)) continue;
      if (req.anyOf[0][0] === "MAT-001" && !/concreto|vaciad/.test(li)) continue;
      for (const grupo of req.anyOf) {
        if (grupo.some((code) => vistos.has(code))) continue;
        // de los cables, calibre 14 para tomas y 12 para iluminación
        const code = grupo.includes("MAT-032") && /toma/.test(li) ? "MAT-051" : grupo[0];
        const db = byCode.get(code);
        if (db) { fixMaterial(c.materiales, db, undefined, c.item, c.unidad, c.cantidad, flags); vistos.add(code); }
      }
    }
  });

  if (flags.ajustados > 0) advertencias.push(`${flags.ajustados} material(es) se ajustaron al rendimiento estándar (marcados "ajustado"): la cifra de la IA no cuadraba con la unidad de la partida.`);
  if (flags.dudosos > 0) advertencias.push(`${flags.dudosos} material(es) venían en una unidad distinta a la de la base de precios; revisa esa línea.`);
  return { conteo, advertencias };
}
