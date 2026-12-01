/**
 * 🇨🇴 Estimador Referencial de Costos — Colombia (COP).
 *
 * IMPORTANTE: Los valores marcados "sin fuente verificada" son estimaciones
 * referenciales preliminares y NO sustituyen cotizaciones ni listas oficiales.
 * Solo las líneas con fuente verificada (URL/documento + fecha real) tienen
 * respaldo externo.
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
  verified: boolean;
};

/** Factores regionales preliminares (sin fuente ICOCED verificada aún — base 1.00). */
export const REGIONAL_INDEX: Record<ColombianCity, RegionalIndex> = {
  "Bogotá":        { city: "Bogotá",        factor: 1.00, source: "Referencia base (sin fuente verificada)", verified: false },
  "Medellín":      { city: "Medellín",      factor: 1.00, source: "Referencia base (sin fuente verificada)", verified: false },
  "Cali":          { city: "Cali",          factor: 1.00, source: "Referencia base (sin fuente verificada)", verified: false },
  "Barranquilla":  { city: "Barranquilla",  factor: 1.00, source: "Referencia base (sin fuente verificada)", verified: false },
  "Pereira":       { city: "Pereira",       factor: 1.00, source: "Referencia base (sin fuente verificada)", verified: false },
  "Manizales":     { city: "Manizales",     factor: 1.00, source: "Referencia base (sin fuente verificada)", verified: false },
  "Armenia":       { city: "Armenia",       factor: 1.00, source: "Referencia base (sin fuente verificada)", verified: false },
  "Bucaramanga":   { city: "Bucaramanga",   factor: 1.00, source: "Referencia base (sin fuente verificada)", verified: false },
  "Cartagena":     { city: "Cartagena",     factor: 1.00, source: "Referencia base (sin fuente verificada)", verified: false },
  "Villavicencio": { city: "Villavicencio", factor: 1.00, source: "Referencia base (sin fuente verificada)", verified: false },
};

export type OfficialPriceItem = {
  key: string;
  match: RegExp;
  unit: string;
  baseCop: number;
  source: string;
  updated: string;
  verified: boolean;
};

export const OFFICIAL_CATALOG: OfficialPriceItem[] = [
  // ── Skill 0.0 Freestyle (Guadua · Timberframe · Steelframe) ──
  { key: "guadua_ml",     match: /guadua.*preserv|guadua.*angustifolia/i, unit: "ml",  baseCop: 24500,  source: "Estimación referencial (sin fuente verificada)", updated: "sin fecha", verified: false },
  { key: "madera_ml",     match: /madera estructural/i,                    unit: "ml",  baseCop: 48000,  source: "Estimación referencial (sin fuente verificada)", updated: "sin fecha", verified: false },
  { key: "acero_perfil",  match: /acero estructural a36.*perfil/i,         unit: "ml",  baseCop: 92000,  source: "Estimación referencial (sin fuente verificada)", updated: "sin fecha", verified: false },
  { key: "pletinas_kg",   match: /pletinas|herrajes.*acero/i,              unit: "kg",  baseCop: 14800,  source: "Estimación referencial (sin fuente verificada)", updated: "sin fecha", verified: false },
  { key: "pernos_und",    match: /pernos pasantes/i,                       unit: "und", baseCop: 8500,   source: "Estimación referencial (sin fuente verificada)", updated: "sin fecha", verified: false },
  { key: "grout_l",       match: /grout|mortero fluido/i,                  unit: "L",   baseCop: 4200,   source: "Estimación referencial (sin fuente verificada)", updated: "sin fecha", verified: false },
  { key: "esterilla_m2",  match: /esterilla/i,                             unit: "m2",  baseCop: 36000,  source: "Estimación referencial (sin fuente verificada)", updated: "sin fecha", verified: false },
  { key: "cubierta_m2",   match: /cubierta|teja|standing seam/i,           unit: "m2",  baseCop: 118000, source: "Estimación referencial (sin fuente verificada)", updated: "sin fecha", verified: false },
  { key: "grada_m2",      match: /grada concreto/i,                        unit: "m2",  baseCop: 195000, source: "Estimación referencial (sin fuente verificada)", updated: "sin fecha", verified: false },
  { key: "panel_m2",      match: /panel/i,                                 unit: "m2",  baseCop: 135000, source: "Estimación referencial (sin fuente verificada)", updated: "sin fecha", verified: false },
  // ── Obra gris y acabados (Skill 1 / Skill 2) ──
  { key: "concreto_m3",   match: /concreto 3000|dados de apoyo/i,          unit: "m3",  baseCop: 590000, source: "Estimación referencial (sin fuente verificada)", updated: "sin fecha", verified: false },
  { key: "acero_ref_kg",  match: /acero refuerzo/i,                        unit: "kg",  baseCop: 5300,   source: "Estimación referencial (sin fuente verificada)", updated: "sin fecha", verified: false },
  { key: "ladrillo_und",  match: /ladrillo/i,                              unit: "und", baseCop: 1350,   source: "Estimación referencial (sin fuente verificada)", updated: "sin fecha", verified: false },
  { key: "panete_m2",     match: /pañete|repello/i,                        unit: "m2",  baseCop: 21000,  source: "Estimación referencial (sin fuente verificada)", updated: "sin fecha", verified: false },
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
