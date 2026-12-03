/**
 * 🏘️ SKILL 2 — Mampostería Confinada en Masa (NSR-10 Título E · < 2,000 m²).
 *
 * Optimizado para conjuntos de vivienda en serie (objetivo 1,900 m² totales)
 * que cumplen NSR-10 Título E al 100% y se mantienen bajo el umbral de 2,000 m²
 * para no requerir Supervisión Técnica Independiente (Ley 1796 / NSR-10 Título I).
 *
 * Secuencia constructiva natural (9 fases sin dinteles ni dientes innecesarios,
 * alturas libres espaciosas >= 2.70 m):
 *   1. Excavación y mortero de nivelación
 *   2. Zapatas con parrilla Ø3/8"
 *   3. Vigas de cimentación (amarre inferior)
 *   4. Arranque de columnas de confinamiento
 *   5. Placa de piso + impermeabilización
 *   6. Levantar muros en mampostería (H-10 + mortero 1:4 + DAL c/2 hiladas)
 *   7. Fundir columnas de confinamiento (endientado contra muro)
 *   8. Vigas de amarre superior (corona)
 *   9. Losa de entrepiso / cubierta
 */

import type { FloorPlan } from "./schema";
import { takeoff, type TakeoffLine } from "../passport/takeoff";

export const STI_THRESHOLD_M2 = 2000;
export const DEFAULT_TARGET_M2 = 1900;
export const MAX_UNIT_AREA_M2 = 180;
export const MAX_UNIT_LEVELS = 2;

export type UrbanLayoutKind = "rotonda_circular" | "calle_central" | "cluster_plaza" | "pareadas";

export type PlacedUnit = {
  id: string;
  x: number;
  y: number;
  w: number;
  d: number;
  rotDeg: number;
};

export type MiniUrbanizacion = {
  layout: UrbanLayoutKind;
  layoutLabel: string;
  unitAreaM2: number;
  unitValid: boolean;
  unitRuleNote: string;
  units: PlacedUnit[];
  totalBuiltM2: number;
  exemptFromSTI: boolean;
  siteW: number;
  siteD: number;
  siteAreaM2: number;
  roadAreaM2: number;
  greenAreaM2: number;
  greenPct: number;
  /** Vías vehiculares internas exactas (x, y, w, d en metros) para 2D, 3D y U-01 */
  roads?: Array<{ x: number; y: number; w: number; d: number }>;
  /** Portería / acceso vehicular y peatonal en el ingreso sur */
  porteria: { x: number; y: number; w: number; d: number; rotDeg?: number };
  /** Espacio reservado en el parque central para Kiosko en Guadua (Skill 0.0) */
  kioskoPad: { cx: number; cy: number; r: number };
  /** Círculos vecinales pequeños (6–8 casas c/u) para layout rotonda_circular */
  clusters?: Array<{ cx: number; cy: number; plazaR: number; roadR: number }>;
  summary: MassHousingSummary;
};

export type MassPhase = {
  step: number;
  name: string;
  normRef: string;
  daysPerUnit: number;
  taktDaysTotal: number;
  keyCheck: string;
};

export type MassHousingSummary = {
  unitName: string;
  unitAreaM2: number;
  floorToFloorM: number;
  spaciousHeightOk: boolean;
  levels: number;
  targetTotalM2: number;
  recommendedUnits: number;
  totalBuiltM2: number;
  exemptFromSTI: boolean;
  stiNote: string;
  phases: MassPhase[];
  totalDurationDays: number;
  unitTakeoff: TakeoffLine[];
  massTakeoff: Array<TakeoffLine & { massQty: number }>;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

export function buildMassHousingPlan(plan: FloorPlan, targetTotalM2 = DEFAULT_TARGET_M2): MassHousingSummary {
  const levels = Math.max(1, Math.min(2, plan.levels ?? 1));
  const unitAreaM2 = r2(plan.outline.width * plan.outline.depth * levels);
  const safeTarget = Math.min(targetTotalM2, STI_THRESHOLD_M2 - 1);
  const recommendedUnits = Math.max(1, Math.floor(safeTarget / Math.max(unitAreaM2, 20)));
  const totalBuiltM2 = r2(recommendedUnits * unitAreaM2);
  const exemptFromSTI = totalBuiltM2 < STI_THRESHOLD_M2;
  const floorToFloorM = plan.floorToFloor || 2.8;
  const spaciousHeightOk = floorToFloorM >= 2.7;

  // Tren de trabajo en serie (takt = 2 días entre casas para cuadrillas paralelas)
  const taktOffset = 2;
  const rawPhases: Array<{ name: string; normRef: string; daysPerUnit: number; keyCheck: string }> = [
    { name: "1. Excavación y mortero de nivelación e=3cm", normRef: "NSR-10 E.2", daysPerUnit: 2, keyCheck: "Fondo firme limpio + solado 1:4 antes de armar acero" },
    { name: "2. Zapatas y parrilla Ø3/8\" @ 0.20m", normRef: "NSR-10 E.2.2", daysPerUnit: 2, keyCheck: "Recubrimiento mínimo 7.5 cm contra terreno" },
    { name: "3. Vigas de cimentación (amarre inferior)", normRef: "NSR-10 E.2.2", daysPerUnit: 2, keyCheck: "Malla cerrada continua bajo todos los muros estructurales" },
    { name: "4. Arranque de columnas de confinamiento", normRef: "NSR-10 E.4.3", daysPerUnit: 1, keyCheck: "4Ø3/8\" + flejes Ø1/4\" @0.10m en zona de confinamiento" },
    { name: "5. Placa de piso + impermeabilización asfáltica", normRef: "NSR-10 E.2", daysPerUnit: 2, keyCheck: "Barrera de humedad continua bajo contrapiso" },
    { name: "6. Levantar muros H-10 + DAL c/2 hiladas", normRef: "NSR-10 E.3", daysPerUnit: 4 * levels, keyCheck: "Sin dinteles ni dientes innecesarios; vanos limpios hasta viga" },
    { name: "7. Fundir columnas de confinamiento", normRef: "NSR-10 E.4.3", daysPerUnit: 2 * levels, keyCheck: "Vaciar DESPUÉS de levantar muros para traba monolítica" },
    { name: "8. Vigas de amarre superior (corona)", normRef: "NSR-10 E.4.4", daysPerUnit: 2 * levels, keyCheck: "Cierre perimetral continuo amarrando todas las columnas" },
    { name: levels > 1 ? "9. Losa de entrepiso y cubierta" : "9. Cubierta cerchada liviana", normRef: "NSR-10 E.5 / E.6", daysPerUnit: levels > 1 ? 5 : 3, keyCheck: "Altura libre espaciosa >= 2.70 m verificada" },
  ];

  const phases: MassPhase[] = rawPhases.map((p, i) => ({
    step: i + 1,
    ...p,
    taktDaysTotal: p.daysPerUnit + Math.max(0, recommendedUnits - 1) * taktOffset,
  }));

  const oneUnitDays = rawPhases.reduce((s, p) => s + p.daysPerUnit, 0);
  const totalDurationDays = oneUnitDays + Math.max(0, recommendedUnits - 1) * taktOffset;

  const unitTakeoff = takeoff(plan);
  const massTakeoff = unitTakeoff.map((item) => ({
    ...item,
    massQty: r2(item.qty * recommendedUnits),
  }));

  return {
    unitName: plan.name,
    unitAreaM2,
    floorToFloorM,
    spaciousHeightOk,
    levels,
    targetTotalM2: safeTarget,
    recommendedUnits,
    totalBuiltM2,
    exemptFromSTI,
    stiNote: exemptFromSTI
      ? `✓ ${totalBuiltM2} m² < ${STI_THRESHOLD_M2} m² — Exento de Supervisión Técnica Independiente (Ley 1796 / NSR-10 Título I).`
      : `⚠️ ${totalBuiltM2} m² ≥ ${STI_THRESHOLD_M2} m² — Requiere Supervisión Técnica Independiente.`,
    phases,
    totalDurationDays,
    unitTakeoff,
    massTakeoff,
  };
}

/**
 * 🏙️ Implantación urbana de Mini-Urbanización (≤ 1,900 m² · unidades ≤ 180 m² y ≤ 2 pisos).
 * Genera 3 distribuciones reales ("pequeña ciudad") con vías, retiros y zona verde.
 */
export function buildMiniUrbanizacion(
  plan: FloorPlan,
  layout: UrbanLayoutKind = "rotonda_circular",
  targetTotalM2 = DEFAULT_TARGET_M2,
): MiniUrbanizacion {
  const summary = buildMassHousingPlan(plan, targetTotalM2);
  const unitValid = summary.unitAreaM2 <= MAX_UNIT_AREA_M2 && summary.levels <= MAX_UNIT_LEVELS;
  const unitRuleNote = unitValid
    ? `✓ Unidad independiente ${summary.unitAreaM2} m² (≤ ${MAX_UNIT_AREA_M2} m²) · ${summary.levels} piso(s) (≤ ${MAX_UNIT_LEVELS}) — NSR-10 Título E.`
    : `⚠️ Unidad excede límite de mini-urbanización (máx. ${MAX_UNIT_AREA_M2} m² y ${MAX_UNIT_LEVELS} pisos).`;

  const uw = plan.outline.width;
  const ud = plan.outline.depth;
  const n = summary.recommendedUnits;
  const units: PlacedUnit[] = [];
  const roadW = 6.5; // vía interna vehicular + andenes peatonales
  const setback = 4.0; // retiro generoso entre casas para familias (jardín/ventilación)
  let siteW = 0, siteD = 0, roadAreaM2 = 0, greenAreaM2 = 0;
  let clusters: Array<{ cx: number; cy: number; plazaR: number; roadR: number }> | undefined;
  const roads: Array<{ x: number; y: number; w: number; d: number }> = [];

  if (layout === "rotonda_circular") {
    // Agrupaciones de CÍRCULOS PEQUEÑOS vecinales (4–6 casas por plazoleta para privacidad)
    const perCluster = n <= 6 ? n : Math.min(6, Math.max(4, Math.ceil(n / Math.ceil(n / 5))));
    const nClusters = Math.max(1, Math.ceil(n / perCluster));
    const cols = nClusters <= 2 ? nClusters : 2;
    const rows = Math.ceil(nClusters / cols);
    const arcSpan = Math.PI * 1.65;
    const innerR = Math.max(8.5, (perCluster * (uw + setback * 0.75)) / arcSpan);
    const midR = innerR + ud / 2;
    const cellR = innerR + ud + 3.0;
    const cellPitch = cellR * 2 + 4.0;
    clusters = [];
    let placed = 0;
    for (let ci = 0; ci < nClusters; ci++) {
      const col = ci % cols;
      const row = Math.floor(ci / cols);
      // Reservar franja norte de 16 m para el Parque Social Comunal (Kiosko + Parque Infantil)
      // y separación central de 12 m para la avenida vehicular + andenes peatonales.
      const cx = r2(cellR + 3 + col * (cellPitch + 8));
      const cy = r2(18 + cellR + row * cellPitch);
      const plazaR = Math.max(3.5, innerR - 5.2);
      clusters.push({ cx, cy, plazaR: r2(plazaR), roadR: r2(innerR) });
      const countHere = Math.min(perCluster, n - placed);
      // Abertura de acceso vehicular mirando DIRECTO hacia la avenida central:
      // col=0 (izquierda) abre al Este (0 rad); col=1 (derecha) abre al Oeste (PI rad).
      const gapCenter = col === 0 ? 0 : Math.PI;
      const startAngle = gapCenter + (2 * Math.PI - arcSpan) / 2;
      for (let i = 0; i < countHere; i++) {
        const t = countHere > 1 ? i / (countHere - 1) : 0.5;
        const theta = startAngle + t * arcSpan;
        const ux = cx + midR * Math.cos(theta);
        const uy = cy + midR * Math.sin(theta);
        const rotDeg = r2((((theta * 180) / Math.PI) + 90 + 360) % 360);
        units.push({
          id: `C-${String(placed + 1).padStart(2, "0")}`,
          x: r2(ux - uw / 2),
          y: r2(uy - ud / 2),
          w: uw,
          d: ud,
          rotDeg,
        });
        placed++;
      }
    }
    siteW = r2(cols * (cellPitch + 8) + 6);
    siteD = r2(18 + rows * cellPitch + 12);
    roadAreaM2 = r2(clusters.length * Math.PI * (innerR * innerR - Math.max(3.5, innerR - 5.2) ** 2) + siteD * 6.0);
    greenAreaM2 = r2(Math.max(0, siteW * siteD - roadAreaM2 - n * uw * ud) * 0.55);
  } else if (layout === "calle_central") {
    const parkTop = 18; // franja norte reservada para Parque Social (Kiosko + Parque Infantil)
    const perRow = Math.ceil(n / 2);
    for (let i = 0; i < n; i++) {
      const row = i < perRow ? 0 : 1;
      const col = i < perRow ? i : i - perRow;
      units.push({
        id: `C-${String(i + 1).padStart(2, "0")}`,
        x: r2(setback + col * (uw + setback)),
        y: r2(parkTop + (row === 0 ? setback : setback + ud + roadW)),
        w: uw,
        d: ud,
        rotDeg: row === 0 ? 180 : 0, // frente mirando directo hacia la calle central
      });
    }
    siteW = r2(setback + perRow * (uw + setback));
    siteD = r2(parkTop + setback * 2 + ud * 2 + roadW + 6);
    roads.push({ x: 0, y: r2(parkTop + setback + ud), w: siteW, d: roadW });
    roadAreaM2 = r2(siteW * roadW);
    greenAreaM2 = r2(Math.max(0, siteW * siteD - roadAreaM2 - n * uw * ud) * 0.5);
  } else if (layout === "cluster_plaza") {
    // MINI-CIUDAD EN CUADRÍCULA: manzanas privadas de 4 a 6 casas (3×2) con
    // calle vehicular de 6.5 m entre TODAS las filas + Parque Social Norte limpio.
    const parkTop = 18;
    const perBlock = n <= 6 ? n : 6;
    const nBlocks = Math.max(1, Math.ceil(n / perBlock));
    const bCols = Math.max(1, Math.ceil(Math.sqrt(nBlocks)));
    const bRows = Math.ceil(nBlocks / bCols);
    const blockW = 3 * uw + 2 * setback;
    const blockD = 2 * ud + roadW; // calle interna de 6.5 m entre las 2 filas: 100% acceso vehicular
    const pitchX = blockW + roadW;
    const pitchY = blockD + roadW;
    let placed = 0;
    for (let bi = 0; bi < nBlocks; bi++) {
      const bc = bi % bCols;
      const br = Math.floor(bi / bCols);
      const bx0 = setback + bc * pitchX;
      const by0 = parkTop + setback + br * pitchY;
      const countHere = Math.min(perBlock, n - placed);
      for (let i = 0; i < countHere; i++) {
        const r = i < 3 ? 0 : 1;
        const c = i % 3;
        units.push({
          id: `C-${String(placed + 1).padStart(2, "0")}`,
          x: r2(bx0 + c * (uw + setback)),
          y: r2(by0 + (r === 0 ? 0 : ud + roadW)),
          w: uw,
          d: ud,
          rotDeg: r === 0 ? 180 : 0, // ambas filas miran de frente a su calle vehicular
        });
        placed++;
      }
    }
    siteW = r2(setback * 2 + bCols * blockW + Math.max(0, bCols - 1) * roadW);
    siteD = r2(parkTop + setback * 2 + bRows * blockD + Math.max(0, bRows - 1) * roadW + 6);
    for (let br = 0; br < bRows; br++) {
      const by0 = parkTop + setback + br * pitchY;
      roads.push({ x: 0, y: r2(by0 + ud), w: siteW, d: roadW });
    }
    for (let bc = 0; bc < bCols - 1; bc++) {
      const rx = setback + (bc + 1) * blockW + bc * roadW;
      roads.push({ x: r2(rx), y: parkTop, w: roadW, d: r2(siteD - parkTop) });
    }
    roadAreaM2 = r2((Math.max(1, bCols - 1) * siteD + Math.max(1, bRows) * siteW) * roadW * 0.65);
    greenAreaM2 = r2(Math.max(0, siteW * siteD - roadAreaM2 - n * uw * ud) * 0.55);
  } else {
    // CUADRAS PRIVADAS PAREADAS: grupitos de 4 casas (2 dúplex por manzana) con calle 6.5 m + Parque Norte
    const parkTop = 18;
    const perBlock = 4;
    const nBlocks = Math.max(1, Math.ceil(n / perBlock));
    const bCols = Math.max(1, Math.ceil(Math.sqrt(nBlocks)));
    const bRows = Math.ceil(nBlocks / bCols);
    const blockW = uw * 2 + setback;
    const blockD = ud * 2 + roadW;
    const pitchX = blockW + roadW;
    const pitchY = blockD + roadW;
    let placed = 0;
    for (let bi = 0; bi < nBlocks; bi++) {
      const bc = bi % bCols;
      const br = Math.floor(bi / bCols);
      const bx0 = setback + bc * pitchX;
      const by0 = parkTop + setback + br * pitchY;
      const countHere = Math.min(perBlock, n - placed);
      for (let i = 0; i < countHere; i++) {
        const r = i < 2 ? 0 : 1;
        const c = i % 2;
        units.push({
          id: `C-${String(placed + 1).padStart(2, "0")}`,
          x: r2(bx0 + c * uw),
          y: r2(by0 + (r === 0 ? 0 : ud + roadW)),
          w: uw,
          d: ud,
          rotDeg: r === 0 ? 180 : 0,
        });
        placed++;
      }
    }
    siteW = r2(setback * 2 + bCols * blockW + Math.max(0, bCols - 1) * roadW);
    siteD = r2(parkTop + setback * 2 + bRows * blockD + Math.max(0, bRows - 1) * roadW + 6);
    for (let br = 0; br < bRows; br++) {
      const by0 = parkTop + setback + br * pitchY;
      roads.push({ x: 0, y: r2(by0 + ud), w: siteW, d: roadW });
    }
    for (let bc = 0; bc < bCols - 1; bc++) {
      const rx = setback + (bc + 1) * blockW + bc * roadW;
      roads.push({ x: r2(rx), y: parkTop, w: roadW, d: r2(siteD - parkTop) });
    }
    roadAreaM2 = r2((Math.max(1, bCols - 1) * siteD + Math.max(1, bRows) * siteW) * roadW * 0.65);
    greenAreaM2 = r2(Math.max(0, siteW * siteD - roadAreaM2 - n * uw * ud) * 0.55);
  }

  const siteAreaM2 = r2(siteW * siteD);
  const greenPct = siteAreaM2 > 0 ? r2((greenAreaM2 / siteAreaM2) * 100) : 0;
  const LABELS: Record<UrbanLayoutKind, string> = {
    rotonda_circular: "Anillo circular (Rotonda + parque central)",
    calle_central: "Calle central (Bulevar 2 filas)",
    cluster_plaza: "Clúster con plaza verde central",
    pareadas: "Manzanas pareadas (Duplex eficientes)",
  };

  const porteria = layout === "rotonda_circular"
    ? { x: r2(siteW / 2 - 5.5), y: r2(siteD - 5.0), w: 4.5, d: 3.5 }
    : { x: 1.5, y: r2(siteD / 2 - 5.2), w: 4.5, d: 3.5 };
  // Parque Social Comunal (Kiosko en Guadua + Parque Infantil) al Norte, FUERA de la vía de carros
  const kioskoPad = layout === "rotonda_circular"
    ? { cx: r2(siteW / 2 - 6.0), cy: 9.0, r: 4.5 }
    : { cx: r2(siteW / 2), cy: 8.5, r: 4.5 };

  return {
    layout,
    layoutLabel: LABELS[layout],
    unitAreaM2: summary.unitAreaM2,
    unitValid,
    unitRuleNote,
    units,
    totalBuiltM2: summary.totalBuiltM2,
    exemptFromSTI: summary.exemptFromSTI,
    siteW,
    siteD,
    siteAreaM2,
    roadAreaM2,
    greenAreaM2,
    greenPct,
    porteria,
    kioskoPad,
    clusters,
    roads: roads.length ? roads : undefined,
    summary,
  };
}
