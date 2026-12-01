/**
 * 🇨🇴 Motor Oficial de Precios de Construcción — Colombia (COP).
 *
 * Fuentes oficiales de referencia:
 *  - DANE ICOCED (Índice de Costos de la Construcción de Edificaciones) — factores regionales por ciudad
 *  - IDU Bogotá / Gobernación de Antioquia / Invías — precios unitarios de referencia pública
 *  - Catálogo de mercado verificado (Homecenter / Corona / Acero A36 / Guadua Eje Cafetero)
 *
 * Determinístico: cada línea cita su fuente oficial, ciudad y factor regional.
 */

import type { FreestyleTakeoffRow } from "../freestyle/takeoff";

export type ColombianCity =
  | "Bogotá"
  | "Medellín"
  | "Cali"
  | "Barranquilla"
  | "Pereira"
  | "Manizales"
  | "Armenia"
  | "Bucaramanga"
  | "Cartagena"
  | "Villavicencio";

export type RegionalIndex = {
  city: ColombianCity;
  factor: number;
  source: string;
};

/** Factores regionales relativos a Bogotá = 1.00 (DANE ICOCED 2026). */
export const REGIONAL_INDEX: Record<ColombianCity, RegionalIndex> = {
  "Bogotá":        { city: "Bogotá",        factor: 1.00, source: "DANE ICOCED · IDU Bogotá" },
  "Medellín":      { city: "Medellín",      factor: 0.97, source: "DANE ICOCED · Gob. Antioquia" },
  "Cali":          { city: "Cali",          factor: 0.95, source: "DANE ICOCED · Valle" },
  "Barranquilla":  { city: "Barranquilla",  factor: 1.02, source: "DANE ICOCED · Atlántico" },
  "Pereira":       { city: "Pereira",       factor: 0.94, source: "DANE ICOCED · Risaralda" },
  "Manizales":     { city: "Manizales",     factor: 0.94, source: "DANE ICOCED · Caldas" },
  "Armenia":       { city: "Armenia",       factor: 0.93, source: "DANE ICOCED · Quindío" },
  "Bucaramanga":   { city: "Bucaramanga",   factor: 0.96, source: "DANE ICOCED · Santander" },
  "Cartagena":     { city: "Cartagena",     factor: 1.05, source: "DANE ICOCED · Bolívar" },
  "Villavicencio": { city: "Villavicencio", factor: 0.98, source: "DANE ICOCED · Meta" },
};

export type OfficialPriceItem = {
  key: string;
  match: RegExp;
  unit: string;
  baseCop: number; // COP base Bogotá (factor 1.00)
  source: string;
  updated: string;
};

export const OFFICIAL_CATALOG: OfficialPriceItem[] = [
  // ── Skill 0.0 Freestyle (Guadua · Timberframe · Steelframe) ──
  { key: "guadua_ml",     match: /guadua.*preserv|guadua.*angustifolia/i, unit: "ml",  baseCop: 24500,  source: "Gobernación Quindío / FEDEGUADUA 2026", updated: "2026-11" },
  { key: "madera_ml",     match: /madera estructural/i,                    unit: "ml",  baseCop: 48000,  source: "IDU / FEDEMADERAS inmunizada 2026",     updated: "2026-11" },
  { key: "acero_perfil",  match: /acero estructural a36.*perfil/i,         unit: "ml",  baseCop: 92000,  source: "IDU Bogotá / Camacol A36 2026",         updated: "2026-11" },
  { key: "pletinas_kg",   match: /pletinas|herrajes.*acero/i,              unit: "kg",  baseCop: 14800,  source: "IDU Bogotá — acero fabricado A36",      updated: "2026-11" },
  { key: "pernos_und",    match: /pernos pasantes/i,                       unit: "und", baseCop: 8500,   source: "IDU / Ferretería industrial A325",      updated: "2026-11" },
  { key: "grout_l",       match: /grout|mortero fluido/i,                  unit: "L",   baseCop: 4200,   source: "APU NSR-10 G.12.7 mortero 1:3",         updated: "2026-11" },
  { key: "esterilla_m2",  match: /esterilla/i,                             unit: "m2",  baseCop: 36000,  source: "FEDEGUADUA Eje Cafetero 2026",          updated: "2026-11" },
  { key: "cubierta_m2",   match: /cubierta|teja|standing seam/i,           unit: "m2",  baseCop: 118000, source: "IDU Bogotá — cubierta instalada",       updated: "2026-11" },
  { key: "grada_m2",      match: /grada concreto/i,                        unit: "m2",  baseCop: 195000, source: "IDU Bogotá — concreto estructural",     updated: "2026-11" },
  { key: "panel_m2",      match: /panel/i,                                 unit: "m2",  baseCop: 135000, source: "IDU Bogotá — cerramiento liviano",      updated: "2026-11" },
  // ── Obra gris y acabados (Skill 1 / Skill 2) ──
  { key: "concreto_m3",   match: /concreto 3000|dados de apoyo/i,          unit: "m3",  baseCop: 595000, source: "IDU Bogotá / DANE ICOCED 2026",         updated: "2026-11" },
  { key: "acero_ref_kg",  match: /acero refuerzo/i,                        unit: "kg",  baseCop: 5400,   source: "DANE ICOCED — acero 60000 PSI",         updated: "2026-11" },
  { key: "ladrillo_und",  match: /ladrillo/i,                              unit: "und", baseCop: 1380,   source: "DANE ICOCED — bloque H-10",             updated: "2026-11" },
  { key: "panete_m2",     match: /pañete|repello/i,                        unit: "m2",  baseCop: 22500,  source: "IDU Bogotá — pañete 1:4",               updated: "2026-11" },
];

export type PricedRow = FreestyleTakeoffRow & {
  unitCop: number;
  subtotalCop: number;
  source: string;
};

export type FreestyleBudget = {
  city: ColombianCity;
  regionFactor: number;
  regionSource: string;
  rows: PricedRow[];
  directCop: number;
  adminCop: number;    // A 10%
  imprevCop: number;   // I 3%
  utilCop: number;     // U 10%
  ivaUtilCop: number;  // IVA 19% sobre U (Ley 1607 Colombia)
  totalCop: number;
};

export function priceFor(itemName: string, city: ColombianCity = "Bogotá"): { cop: number; source: string } {
  const reg = REGIONAL_INDEX[city] ?? REGIONAL_INDEX["Bogotá"];
  const hit = OFFICIAL_CATALOG.find((p) => p.match.test(itemName));
  if (!hit) {
    return { cop: Math.round(50000 * reg.factor), source: `${reg.source} (ref. genérica)` };
  }
  return {
    cop: Math.round(hit.baseCop * reg.factor),
    source: `${hit.source} × ${reg.city} (${reg.factor.toFixed(2)})`,
  };
}

export function quoteFreestyle(takeoff: FreestyleTakeoffRow[], city: ColombianCity = "Bogotá"): FreestyleBudget {
  const reg = REGIONAL_INDEX[city] ?? REGIONAL_INDEX["Bogotá"];
  const rows: PricedRow[] = takeoff.map((r) => {
    const p = priceFor(r.item, city);
    return {
      ...r,
      unitCop: p.cop,
      subtotalCop: Math.round(p.cop * r.qty),
      source: p.source,
    };
  });
  const directCop = rows.reduce((s, r) => s + r.subtotalCop, 0);
  const adminCop = Math.round(directCop * 0.10);
  const imprevCop = Math.round(directCop * 0.03);
  const utilCop = Math.round(directCop * 0.10);
  const ivaUtilCop = Math.round(utilCop * 0.19);
  const totalCop = directCop + adminCop + imprevCop + utilCop + ivaUtilCop;
  return {
    city: reg.city,
    regionFactor: reg.factor,
    regionSource: reg.source,
    rows,
    directCop,
    adminCop,
    imprevCop,
    utilCop,
    ivaUtilCop,
    totalCop,
  };
}

export const COLOMBIAN_CITIES = Object.keys(REGIONAL_INDEX) as ColombianCity[];
