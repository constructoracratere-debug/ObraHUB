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
