/**
 * 📊 Takeoff determinístico para Skill 0.0 Freestyle.
 *
 * Calcula cantidades exactas desde el mismo FreestyleModel:
 *  - Longitud (ml) por material y perfil
 *  - Concreto en dados (m³)
 *  - Acero en pletinas/herrajes (kg)
 *  - Pernos/arandelas/tuercas (und)
 *  - Grout fluido 1:3 en uniones de guadua (L)
 *  - Superficies de cubierta/esterilla/paneles/gradas (m²)
 */

import type { FreestyleModel } from "./schema";
import { memberLength } from "./schema";
import { JOINT_CATALOG } from "./joints";

export type FreestyleTakeoffRow = {
  category: "estructura" | "uniones" | "cimentacion" | "cubierta";
  item: string;
  unit: "ml" | "m3" | "m2" | "kg" | "und" | "L";
  qty: number;
  detail: string;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

export function freestyleTakeoff(model: FreestyleModel): FreestyleTakeoffRow[] {
  const rows: FreestyleTakeoffRow[] = [];
  const nodeMap = new Map(model.nodes.map((n) => [n.id, n]));

  // 1. Barras por material
  const byMat = new Map<string, { ml: number; count: number }>();
  for (const m of model.members) {
    const L = memberLength(m, nodeMap);
    const cur = byMat.get(m.material) ?? { ml: 0, count: 0 };
    cur.ml += L;
    cur.count += 1;
    byMat.set(m.material, cur);
  }
  for (const [mat, info] of byMat.entries()) {
    const label =
      mat === "guadua" ? "Guadua angustifolia preservada Ø10-12cm"
      : mat === "madera" ? "Madera estructural inmunizada"
      : "Acero estructural A36 (perfiles)";
    rows.push({
      category: "estructura",
      item: label,
      unit: "ml",
      qty: r2(info.ml),
      detail: `${info.count} barras estructurales`,
    });
  }

  // 2. Dados de concreto
  const footVol = model.footings.reduce((s, ft) => s + ft.w * ft.d * ft.h, 0);
  if (footVol > 0) {
    rows.push({
      category: "cimentacion",
      item: "Concreto 3000 PSI — dados de apoyo",
      unit: "m3",
      qty: r2(footVol),
      detail: `${model.footings.length} dados de concreto`,
    });
  }

  // 3. Uniones: pletinas (kg), pernos (und), grout (L)
  let plateKg = 0, totalBolts = 0, groutL = 0;
  for (const j of model.joints) {
    const spec = JOINT_CATALOG[j.type];
    plateKg += spec?.plateKg ?? 2.0;
    totalBolts += j.bolts;
    if (j.grout) groutL += spec?.groutLiters ?? 3.0;
  }
  if (plateKg > 0) {
    rows.push({
      category: "uniones",
      item: "Pletinas y herrajes en acero A36",
      unit: "kg",
      qty: r2(plateKg),
      detail: `${model.joints.length} uniones constructivas`,
    });
  }
  if (totalBolts > 0) {
    rows.push({
      category: "uniones",
      item: "Pernos pasantes + arandelas + tuercas",
      unit: "und",
      qty: totalBolts,
      detail: `Ø1/2" – Ø5/8" según catálogo de uniones`,
    });
  }
  if (groutL > 0) {
    rows.push({
      category: "uniones",
      item: "Mortero fluido (grout 1:3) para canutos de guadua",
      unit: "L",
      qty: r2(groutL),
      detail: "Relleno obligatorio NSR-10 G.12.7 en entrenudos perforados",
    });
  }

  // 4. Superficies
  for (const sf of model.surfaces) {
    const xs = sf.corners.map((c) => c[0]);
    const ys = sf.corners.map((c) => c[1]);
    const zs = sf.corners.map((c) => c[2]);
    const w = Math.max(...xs) - Math.min(...xs);
    const d = Math.max(...ys) - Math.min(...ys);
    const h = Math.max(...zs) - Math.min(...zs);
    const area = Math.max(w * d, w * h, d * h);
    if (area > 0.05) {
      rows.push({
        category: "cubierta",
        item: sf.material,
        unit: "m2",
        qty: r2(area),
        detail: `${sf.kind} (${sf.id})`,
      });
    }
  }

  return rows;
}
