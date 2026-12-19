/**
 * 🇨🇴 PRECIOS UNITARIOS OFICIALES — la fuente de todo presupuesto medido.
 *
 * Hasta acá el presupuesto medido partía de precios "de referencia" y les
 * sumaba mano de obra como un porcentaje inventado sobre el material. Ahora
 * cada partida sale de un APU OFICIAL que ya trae materiales + mano de obra
 * (+ equipo cuando aplica), y se actualiza con el índice oficial del DANE:
 *
 *   CATÁLOGO  Lista oficial de precios unitarios fijos de obra pública y de
 *             consultoría — Departamento de Boyacá. Resolución 092 del
 *             03/08/2022 (modifica la 053 de 2020). Datos abiertos:
 *             https://www.datos.gov.co/d/ae7u-y7m2  (1.255 partidas).
 *             NO incluye AIU: el presupuesto lo agrega aparte (10/3/10).
 *   ÍNDICE    DANE — Índice de Costos de la Construcción de Edificaciones
 *             (ICOCED), total nacional, base diciembre 2021 = 100:
 *               ago-2022 (mes de la resolución) = 109,314
 *               oct-2026 (último boletín, publicado el 30/11/2026) = 136,310
 *             Boletín: https://www.dane.gov.co/files/operaciones/ICOCED/bol-ICOCED-oct2026.pdf
 *             Anexo con el número índice: …/ICOCED/anex-ICOCED-oct2026.xlsx
 *
 * Cada partida lleva su código oficial. La que NO tiene APU oficial se marca
 * como referencia ObraHub, para que nadie la confunda con una cifra oficial.
 * Para actualizar precios: cambiar el número índice en OFFICIAL_UPDATE (y, si
 * sale una resolución nueva, la tabla OFFICIAL_ITEMS).
 */
import type { FloorPlan } from "../design/schema";
import { buildElectricalAllLevels } from "../design/electrical";
import { buildPlumbingAllLevels } from "../design/plumbing";
import type { TakeoffLine } from "../passport/takeoff";

const r2 = (n: number) => Math.round(n * 100) / 100;

export const OFFICIAL_SOURCE = {
  catalogo: "Lista oficial de precios unitarios — Gobernación de Boyacá, Resolución 092 del 03/08/2022",
  url: "https://www.datos.gov.co/d/ae7u-y7m2",
  fecha: "agosto de 2022",
};

/** Actualización a precios corrientes: número índice ICOCED (base dic-2021 = 100). */
export const OFFICIAL_UPDATE = {
  indice: "DANE — ICOCED total nacional",
  base: 109.314,
  baseMes: "agosto 2022",
  actual: 136.31,
  actualMes: "octubre 2026",
  boletin: "https://www.dane.gov.co/files/operaciones/ICOCED/bol-ICOCED-oct2026.pdf",
  publicado: "30 de noviembre de 2026",
};
export const UPDATE_FACTOR = OFFICIAL_UPDATE.actual / OFFICIAL_UPDATE.base;

type OfficialItem = { code: string; item: string; unit: string; total: number; mo: number };

/** APU oficiales seleccionados (valores de la resolución, COP de ago-2022; `mo` = mano de obra incluida). */
export const OFFICIAL_ITEMS: OfficialItem[] = [
  { code: "1.01.68", item: "LOCALIZACION Y REPLANTEO OBRA ARQUITECTONICA", unit: "m2", total: 4829.44, mo: 4229.84 },
  { code: "1.01.03", item: "CERRAMIENTO ALAMBRE DE PUAS No. 12 5 HILOS POSTES DE MADERA. DISTANCIA ENTRE POSTES 2 M", unit: "ml", total: 32774.69, mo: 10844.80 },
  { code: "1.02.10", item: "CONCRETO DE ZAPATAS 21 MPa - (3000 PSI)", unit: "m3", total: 700084.61, mo: 189075.19 },
  { code: "1.02.04", item: "CAJAS DE INSPECCION DE 60x60x60 cm LADRILLO", unit: "und", total: 342016.05, mo: 100402.99 },
  { code: "1.02.39", item: "SUMINISTRO E INSTALACION TUBERIA SANITARIA DE DESAGUE PVC D=2\"", unit: "ml", total: 22485.91, mo: 7403.39 },
  { code: "1.02.38", item: "SUMINISTRO E INSTALACION TUBERIA PVC SANITARIA D= 3\"", unit: "ml", total: 22980.97, mo: 5402.15 },
  { code: "1.02.40", item: "SUMINISTRO E INSTALACION TUBERIA SANITARIA DE DESAGUE PVC D=4\"", unit: "ml", total: 40414.31, mo: 7403.39 },
  { code: "1.03.01", item: "COLUMNAS EN CONCRETO 21 MPa - (3000 PSI), ALTURA MENOR A TRES METROS-FORMALETA MADERA", unit: "m3", total: 1184917.93, mo: 252673.22 },
  { code: "1.03.02", item: "COLUMNAS EN CONCRETO 21 MPa (3000 PSI), ALTURA MAYOR A 3 mts-FORMALETA MADERA", unit: "m3", total: 1238546.75, mo: 313079.06 },
  { code: "1.03.06", item: "ESCALERAS MACIZA 21 MPa - (3000 PSI)", unit: "m3", total: 1230801.29, mo: 524253.95 },
  { code: "1.03.19", item: "PLACA MACIZA 21 MPa - (3000 PSI) E=0.10 MTS", unit: "m2", total: 252952.38, mo: 54021.49 },
  { code: "1.03.20", item: "PLACA MACIZA 21 MPa - (3000 PSI) E=0.12 MTS", unit: "m2", total: 257305.92, mo: 49110.44 },
  { code: "1.03.21", item: "PLACA MACIZA 21 MPa - (3000 PSI) E=0.15 MTS", unit: "m2", total: 297354.11, mo: 73665.66 },
  { code: "1.03.23", item: "VIGA AEREA 21 MPa - (3000 PSI)", unit: "m3", total: 1166084.99, mo: 454271.57 },
  { code: "1.04.11", item: "MURO EN BLOQUE CONCRETO E=0.10 MTS", unit: "m2", total: 66420.41, mo: 27501.85 },
  { code: "1.04.12", item: "MURO EN BLOQUE CONCRETO E=0.20 MTS", unit: "m2", total: 84920.95, mo: 27501.85 },
  { code: "1.04.14", item: "MURO EN BLOQUE No.4 E=0.25 MTS", unit: "m2", total: 101473.58, mo: 24555.22 },
  { code: "1.04.15", item: "MURO EN BLOQUE No.5 E=0.12 MTS", unit: "m2", total: 36971.25, mo: 12523.16 },
  { code: "1.04.19", item: "MURO EN LADRILLO ESTRUCTURAL E=0.15 MTS", unit: "m2", total: 96985.22, mo: 29273.88 },
  { code: "1.04.17", item: "MURO EN DRY WALL 1/2 DOBLE CARA E =0.10 MTS", unit: "m2", total: 56348.21, mo: 25347.01 },
  { code: "1.05.06", item: "PANETE BAJO MALLA 1:5", unit: "m2", total: 23528.14, mo: 14733.13 },
  { code: "1.05.13", item: "PANETE LISO MUROS 1:4", unit: "m2", total: 20187.71, mo: 11295.40 },
  { code: "1.05.15", item: "PANETE RUSTICO MUROS 1:5", unit: "m2", total: 26930.30, mo: 13750.92 },
  { code: "1.06.02", item: "SUMINISTRO E INSTALACION DE ACCESORIO SIFON EN PVC 4", unit: "und", total: 41349.88, mo: 21086.52 },
  { code: "1.06.13", item: "PUNTO AGUA CALIENTE CPVC 1/2 PARAL DE TECHO", unit: "und", total: 115446.95, mo: 64665.95 },
  { code: "1.06.14", item: "PUNTO AGUA FRIA PVC-P 1/2 PARAL DE TECHO", unit: "und", total: 86775.57, mo: 55427.95 },
  { code: "1.06.27", item: "REVENTILACION PVC 3", unit: "ml", total: 24485.40, mo: 10804.30 },
  { code: "1.07.14", item: "SALIDA TOMA GFCI CABLE 12AWG THHN PVC 1/2 INCLUYE TOMA", unit: "und", total: 180229.74, mo: 94537.62 },
  { code: "1.07.15", item: "SALIDA TOMA DOBLE CABLE 12AWG PVC 1/2 COMPLETA", unit: "und", total: 128062.74, mo: 94537.62 },
  { code: "1.07.16", item: "SUMINISTRO E INSTALACION PANEL LED INCRUSTAR 12W", unit: "und", total: 13883.85, mo: 810.33 },
  { code: "1.07.20", item: "SUMINISTRO E INSTALACION DE CONTADOR ELECTRICO MONOFASICO", unit: "und", total: 247819.73, mo: 162064.50 },
  { code: "1.07.28", item: "SALIDA LAMPARA-TOMA / ECONOMICA", unit: "und", total: 129604, mo: 54020 },
  { code: "1.07.44", item: "SUMINISTRO E INSTALACION DE TABLERO PARCIAL 12 CIRCUITOS", unit: "und", total: 355872.42, mo: 108043 },
  { code: "1.07.46", item: "SUMINISTRO E INSTALACION DE TABLERO PARCIAL 4 CIRCUITOS", unit: "und", total: 163298.31, mo: 81032.25 },
  { code: "1.07.52", item: "TIERRA TABLERO GENERAL (VARILLA COOPER WELL)", unit: "und", total: 353950.34, mo: 108043 },
  { code: "1.07.53", item: "SALIDA PARA INTERRUPTOR SENCILLO CABLE 12AWG THHN COBRE PVC 1/2. INCLUYE INTERRUPTOR", unit: "und", total: 75827.95, mo: 36951.97 },
  { code: "1.09.11", item: "ESTUCO MUROS", unit: "m2", total: 8079.58, mo: 5156.60 },
  { code: "1.09.12", item: "ESTUCO Y VINILO TRES MANOS BAJO PLACA", unit: "m2", total: 22298.98, mo: 7366.57 },
  { code: "1.09.17", item: "PINTURA FACHADA EN VINILO PARA EXTERIORES", unit: "m2", total: 14045.29, mo: 8471.32 },
  { code: "1.09.18", item: "VINILO TIPO I SOBRE ESTUCO, TRES MANOS", unit: "m2", total: 8284.07, mo: 4235.66 },
  { code: "1.11.04", item: "ALISTADO PISO E= 4 CM - 1:5", unit: "m2", total: 24941.36, mo: 9822.09 },
  { code: "1.11.15", item: "PISO CERAMICA 25*25 CM", unit: "m2", total: 49467.56, mo: 20871.94 },
  { code: "1.12.36", item: "SUMINISTRO E INSTALACION ENTRAMADO PARA TEJA DE BARRO", unit: "m2", total: 74634.38, mo: 45427.16 },
  { code: "1.12.42", item: "SUMINISTRO E INSTALACION MANTO FIBERGLASS", unit: "m2", total: 60211.51, mo: 20155.53 },
  { code: "1.12.46", item: "SUMINISTRO E INSTALACION TEJA DE BARRO TIPO ESPANOLA", unit: "m2", total: 107495.26, mo: 34377.31 },
  { code: "1.13.06", item: "CIELO RASO EN DRYWALL 1/2", unit: "m2", total: 60101.62, mo: 24555.22 },
  { code: "1.14.22", item: "MARCO Y PUERTA MADERA PINO ENTABL. TRIPLEX 70-90 * 200 CM", unit: "und", total: 370577.33, mo: 117865.08 },
  { code: "1.15.15", item: "VENTANA EN ALUMINIO CORREDIZA", unit: "m2", total: 224019.25, mo: 49110.44 },
  { code: "1.16.04", item: "COMBO SANITARIO + LAVAMANOS + GRIFERIA E INCRUSTACIONES", unit: "und", total: 325482.41, mo: 43217.20 },
  { code: "1.16.09", item: "SUMINISTRO E INSTALACION DUCHA SENCILLA", unit: "und", total: 46243.77, mo: 8103.23 },
  { code: "1.16.10", item: "SUMINISTRO E INSTALACION LAVAMANOS DE COLGAR INC. GRIFERIA", unit: "und", total: 106236.29, mo: 27010.75 },
  { code: "6.01.05", item: "MORTERO 1:4", unit: "m3", total: 409741.65, mo: 45186.65 },
  { code: "6.03.02", item: "SUMINISTRO FIGURADA Y AMARRE DE ACERO 60000 PSI 420 MPa", unit: "kg", total: 4427.28, mo: 1004.41 },
  // ── Skill 3 · casa en acero (Título F): pórtico, deck y cerramiento ──
  // (es del capítulo de vías: la única partida del catálogo con suministro, fabricación, ensamblaje y montaje por kg)
  { code: "3.13.22", item: "SUMINISTRO, TRANSPORTE, FABRICACION, ENSAMBLAJE Y MONTAJE DE ESTRUCTURA METALICA", unit: "kg", total: 17935.72, mo: 5598.29 },
  { code: "3.13.34", item: "PINTURA DE LA ESTRUCTURA METALICA", unit: "kg", total: 2981.73, mo: 489.81 },
  { code: "1.03.13", item: "PLACA CON STEEL DECK 21 MPa - (3000 PSI) E=0.10 MTS", unit: "m2", total: 103271.25, mo: 22507.01 },
  { code: "1.03.22", item: "REFUERZOS MALLA ELECTROSOLDADA", unit: "kg", total: 4814.83, mo: 834.88 },
];

/** Un APU oficial a precios de hoy. `mat` = materiales y equipo (total − mano de obra). */
export type OfficialApu = { code: string; item: string; unit: string; total: number; mo: number; mat: number };

export function officialApu(code: string): OfficialApu | null {
  const it = OFFICIAL_ITEMS.find((i) => i.code === code);
  if (!it) return null;
  const total = Math.round(it.total * UPDATE_FACTOR);
  const mo = Math.round(it.mo * UPDATE_FACTOR);
  return { code, item: it.item, unit: it.unit, total, mo, mat: total - mo };
}

/** Rótulo de fuente que viaja a la pantalla, al Excel y al Pasaporte. */
export function officialLabel(code: string): string {
  return `Oficial ${code} · Boyacá Res. 092/2022 × DANE ICOCED oct-2026`;
}

/** Lo que NO tiene partida oficial: referencia propia, marcada como tal. */
export const REFERENCE_LABEL = "Referencia ObraHub (sin partida oficial)";

const MUROS: Array<[number, string]> = [[0.1, "1.04.11"], [0.12, "1.04.15"], [0.15, "1.04.19"], [0.2, "1.04.12"], [0.25, "1.04.14"]];
const PLACAS: Array<[number, string]> = [[0.1, "1.03.19"], [0.12, "1.03.20"], [0.15, "1.03.21"]];
const nearest = (table: Array<[number, string]>, e: number) => table.reduce((b, r) => (Math.abs(r[0] - e) < Math.abs(b[0] - e) ? r : b))[1];

export type OfficialLine = { code: string; pu: number; nota?: string };

/**
 * Partida oficial que paga una línea del takeoff, con su precio POR LA UNIDAD
 * en que la línea se mide. El muro se cobra por m² (el APU oficial ya trae
 * ladrillo + mortero de pega); como en obra los ladrillos se cuentan, el
 * precio por unidad = APU del muro × m² ÷ ladrillos.
 */
export function officialForLine(l: TakeoffLine, floorToFloor = 2.8): OfficialLine | null {
  const m = l.material.toLowerCase();
  const pu = (code: string, nota?: string): OfficialLine | null => {
    const a = officialApu(code);
    return a ? { code, pu: a.total, nota } : null;
  };
  if (/ladrillo|mamposter/i.test(m)) {
    if (!l.m2 || l.e === undefined || !(l.qty > 0)) return null;
    const a = officialApu(nearest(MUROS, l.e / 100));
    return a ? { code: a.code, pu: a.total * l.m2 / l.qty, nota: `${a.item} × ${l.m2} m²` } : null;
  }
  // ── Skill 3 · acero estructural (PRIMERAS: el perfil A36 no es varilla ni pintura de muro) ──
  if (/estructura met[aá]lica.*(columna|viga|riostra)|perfil (i|l) a36/i.test(m)) return pu("3.13.22", "suministro, fabricación y montaje por kg (partida del capítulo de vías)");
  if (/pintura.*estructura met/i.test(m)) return pu("3.13.34");
  if (/steel deck|losa aligerada/i.test(m)) return pu("1.03.13");
  if (/malla electrosoldada/i.test(m)) return pu("1.03.22");
  // muro en drywall (el cielo raso en drywall es otra partida: 1.13.06, más abajo)
  if (!/cielorraso|cielo raso/i.test(m) && /dry ?wall|tablero yeso/i.test(m)) return pu("1.04.17");
  if (/bloquel/i.test(m)) return pu("1.04.15", "el bloquelón no está en el catálogo: se paga como muro en bloque No. 5 e=0,12");
  // ── acabados de muro ──
  if (/pa[nñ]ete.*malla/i.test(m)) return pu("1.05.06");
  if (/pa[nñ]ete exterior/i.test(m)) return pu("1.05.15");
  if (/pa[nñ]ete/i.test(m)) return pu("1.05.13");
  if (/estuco y vinilo/i.test(m)) return pu("1.09.12");
  if (/estuco/i.test(m)) return pu("1.09.11");
  if (/pintura.*(exter|fachada)/i.test(m)) return pu("1.09.17");
  if (/pintura|vinilo/i.test(m)) return pu("1.09.18");
  if (/cielorraso|cielo raso/i.test(m)) return pu("1.13.06");
  // ── estructura ──
  if (/concreto.*zapatas/i.test(m)) return pu("1.02.10");
  if (/concreto.*escalera/i.test(m)) return pu("1.03.06");
  if (/concreto.*columnas/i.test(m)) return pu(floorToFloor > 3 ? "1.03.02" : "1.03.01");
  if (/concreto.*vigas/i.test(m)) return pu("1.03.23");
  if (/concreto.*losas/i.test(m)) {
    const t = Number(/e=([0-9.]+)\s*cm/i.exec(l.detail)?.[1] ?? 12) / 100;
    const a = officialApu(nearest(PLACAS, t));
    return a ? { code: a.code, pu: a.total / t, nota: `${a.item}, por m³ (e=${t} m)` } : null;
  }
  if (/acero|flejes/i.test(m)) return pu("6.03.02", "incluye el alambre de amarre");
  if (/mortero de nivelaci/i.test(m)) return pu("6.01.05");
  if (/impermeabiliz/i.test(m)) return pu("1.12.42");
  // ── cubiertas ──
  if (/teja de barro/i.test(m)) return pu("1.12.46");
  if (/madera.*(cercha|lata)/i.test(m)) return pu("1.12.36");
  // ── carpintería ──
  if (/puerta madera/i.test(m)) return pu("1.14.22");
  if (/ventana/i.test(m)) return pu("1.15.15", "ventana en aluminio corrediza (similar)");
  // ── pisos ──
  if (/alistado/i.test(m)) return pu("1.11.04");
  if (/cer[áa]mica|acabado piso/i.test(m)) return pu("1.11.15");
  return null;
}

export type OfficialBudgetLine = { code: string; descripcion: string; unidad: string; cantidad: number; nota?: string };

/**
 * Instalaciones eléctrica e hidrosanitaria MEDIDAS: del mismo plano salen las
 * redes que dibujan los planos RETIE/RAS (lib/design/electrical y plumbing);
 * aquí se cuentan puntos, ml y aparatos y cada uno se paga con su partida
 * oficial. Si el plano no tiene puntos, devuelve [] (el llamador usa la
 * estimación por m² marcada como referencia).
 */
export function officialMepItems(plan: FloorPlan): OfficialBudgetLine[] {
  const out: OfficialBudgetLine[] = [];
  const push = (code: string, descripcion: string, unidad: string, cantidad: number, nota?: string) => {
    if (cantidad > 0.004) out.push({ code, descripcion, unidad, cantidad: r2(cantidad), nota });
  };
  // ── eléctrica ──
  const nets = buildElectricalAllLevels(plan);
  const n: Record<string, number> = {};
  for (const net of nets) for (const c of net.circuits) for (const q of c.points) n[q.kind] = (n[q.kind] ?? 0) + 1;
  const hayRed = nets.some((net) => net.circuits.length > 0);
  if (!hayRed) return [];
  push("1.07.28", "Salida para lámpara (canalización y conductores)", "und", n.iluminacion ?? 0);
  push("1.07.16", "Luminaria LED 12 W", "und", n.iluminacion ?? 0);
  push("1.07.53", "Salida para interruptor", "und", n.interruptor ?? 0);
  push("1.07.15", "Salida tomacorriente doble", "und", n.tomacorriente ?? 0);
  push("1.07.14", "Salida tomacorriente especial (GFCI)", "und", n.tomacorriente_especial ?? 0);
  for (const net of nets) {
    if (net.circuits.length) push(net.circuits.length <= 4 ? "1.07.46" : "1.07.44", `Tablero eléctrico (${net.circuits.length} circuitos)`, "und", 1);
  }
  push("1.07.20", "Contador eléctrico monofásico", "und", 1);
  push("1.07.52", "Puesta a tierra del tablero", "und", 1);

  // ── hidrosanitaria ──
  const puntos = plan.hydro?.points ?? [];
  push("1.06.13", "Punto de agua caliente", "und", puntos.filter((p) => p.kind === "calentador").length);
  push("1.06.14", "Punto de agua fría", "und", puntos.filter((p) => p.kind !== "calentador").length);
  const ml: Record<string, number> = {};
  const aparatos: Record<string, number> = {};
  let sifones = 0, registros = 0;
  for (const net of buildPlumbingAllLevels(plan)) {
    for (const f of net.fittings) {
      if (f.kind === "sifon") sifones++;
      if (f.kind === "registro") registros++;
    }
    for (const p of net.pipes) {
      const len = Math.hypot(p.to[0] - p.from[0], p.to[1] - p.from[1], p.to[2] - p.from[2]);
      const d = Math.round(p.dia * 1000);
      if (p.kind === "desague") {
        const code = d <= 60 ? "1.02.39" : d <= 85 ? "1.02.38" : "1.02.40";
        ml[code] = (ml[code] ?? 0) + len;
        if (p.fixture) aparatos[p.fixture] = (aparatos[p.fixture] ?? 0) + 1;
      }
      if (p.kind === "ventilacion") ml["1.06.27"] = (ml["1.06.27"] ?? 0) + len;
    }
  }
  push("1.02.39", "Tubería sanitaria PVC Ø2\" (desagües de aparatos)", "ml", ml["1.02.39"] ?? 0);
  push("1.02.38", "Tubería sanitaria PVC Ø3\" (desagüe de inodoro)", "ml", ml["1.02.38"] ?? 0);
  push("1.02.40", "Tubería sanitaria PVC Ø4\" (bajantes y colector)", "ml", ml["1.02.40"] ?? 0);
  push("1.06.27", "Reventilación PVC Ø3\"", "ml", ml["1.06.27"] ?? 0);
  push("1.06.02", "Sifón PVC", "und", sifones);
  push("1.02.04", "Caja de inspección 60×60×60 cm", "und", registros);
  const banos = aparatos.sanitario ?? 0;
  push("1.16.04", "Sanitario + lavamanos + grifería (por baño)", "und", banos);
  push("1.16.10", "Lavamanos con grifería (adicional)", "und", Math.max(0, (aparatos.lavamanos ?? 0) - banos));
  push("1.16.09", "Ducha sencilla", "und", aparatos.ducha ?? 0);
  return out;
}

/** De dónde salen los precios de un presupuesto medido. */
export type PriceFuentes = {
  /** partidas pagadas con APU oficial / de referencia propia */
  oficial: number; referencia: number;
  catalogo: string; url: string; fecha: string;
  indice: string; baseMes: string; actualMes: string; factor: number; boletin: string;
};

/** De dónde salen los precios de un presupuesto guardado, leído de sus renglones (cada uno cita su fuente). */
export function fuentesDe(items: Array<{ materiales?: Array<{ source?: string }> }>): (PriceFuentes & { noIncluye: string[] }) | null {
  let oficial = 0, referencia = 0;
  for (const it of items) {
    const src = it.materiales?.[0]?.source ?? "";
    if (src.startsWith("Oficial ")) oficial++;
    else if (src === REFERENCE_LABEL) referencia++;
  }
  if (oficial === 0) return null;
  return {
    oficial, referencia,
    catalogo: OFFICIAL_SOURCE.catalogo, url: OFFICIAL_SOURCE.url, fecha: OFFICIAL_SOURCE.fecha,
    indice: OFFICIAL_UPDATE.indice, baseMes: OFFICIAL_UPDATE.baseMes, actualMes: OFFICIAL_UPDATE.actualMes,
    factor: Math.round(UPDATE_FACTOR * 10000) / 10000, boletin: OFFICIAL_UPDATE.boletin,
    noIncluye: NO_INCLUYE,
  };
}

/** Lo que el catálogo oficial no cotiza y el presupuesto NO incluye (se le dice al usuario). */
export const NO_INCLUYE = [
  "muebles de cocina, lavadero y calentador",
  "cancha, jardines, vías y obras exteriores",
  "terrenos, servicios públicos y conexiones domiciliarias",
  "diseños, licencias, interventoría y estudios de suelos",
];
