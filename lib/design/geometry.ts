/**
 * 📐 GEOMETRÍA ESTRUCTURAL — FUENTE ÚNICA (SSOT) de ObraHub.
 *
 * 2D (design-tool), 3D/IFC (ifc.ts) y takeoff (pasaporte) consumen ESTAS
 * coordenadas. Aquí no se dibuja nada: sólo se calcula, una vez, dónde está
 * cada nodo/columna. Antes cada motor tenía su propia fórmula (2D daba 16
 * columnas, el IFC 6) — ahora es imposible divergir.
 *
 * Regla milimétrica: un eje de retícula en el borde (x=0 o x=W) se ASIENTA
 * en el eje medio del muro exterior (te/2) — la columna de confinamiento va
 * DENTRO del muro, nunca medio fuera del edificio.
 */

import type { FloorPlan } from "./schema";
import { CONCRETE } from "./materials";

export type GeoNode = { x: number; y: number };
export type GeoEdge = { x1: number; y1: number; x2: number; y2: number; horiz: boolean };

export type GeoSystem = "rc" | "steel" | "timber" | "guadua";

/** Familia de esqueleto por sistema constructivo. */
export function systemKind(system: string | undefined): GeoSystem {
  if (system === "acero_estructural") return "steel";
  if (system === "guadua") return "guadua";
  if (system === "madera") return "timber";
  return "rc"; // concreto · mixto · mamposteria_confinada (E.3) · bahareque · tierra
}

/** Sección de columna por sistema (m). */
export function columnSection(system: string | undefined): { w: number; d: number } {
  return system === "acero_liviano" ? CONCRETE.columnLigero : CONCRETE.column;
}

/** Clampa una lista de ejes a [lo, hi] y fusiona los que queden a <5 cm. */
export function clampAxes(vals: number[], lo: number, hi: number): number[] {
  const out: number[] = [];
  for (const v of vals) {
    const c = Math.max(lo, Math.min(hi, v));
    if (!out.some((u) => Math.abs(u - c) < 0.05)) out.push(c);
  }
  return out;
}

export type StructureGeo = {
  kind: GeoSystem;
  /** Ejes X/Y ya clampados a la huella (centros de columna). */
  xs: number[];
  ys: number[];
  /** Una por intersección X×Y — EXACTO para 2D, 3D y conteo. */
  nodes: GeoNode[];
  colW: number;
  colD: number;
  /** Te=espesor muro ext, W/D huella. */
  W: number;
  D: number;
  te: number;
};

/** Geometría estructural de un plan (determinista, sin estado). */
export function structureOf(plan: FloorPlan): StructureGeo {
  const { width: W, depth: D } = plan.outline;
  const te = plan.wallThickness?.exterior ?? 0.15;
  const system = plan.structure?.system ?? "concreto";
  const kind = systemKind(system);
  const { w: colW, d: colD } = columnSection(system);
  const axes = plan.structure?.axes ?? [];
  const rawXs = axes.filter((a) => a.orientation === "vertical").map((a) => a.at);
  const rawYs = axes.filter((a) => a.orientation === "horizontal").map((a) => a.at);
  // Sin retícula: dos ejes en los muros perimetrales (casa mínima 4 columnas).
  // NSR-10 E.4.3.3: separación máxima entre columnas de amarre =
  //   min(35·t, 1.5·h, 4.0 m)  (t = espesor del muro, h = altura libre).
  // Si la retícula del LLM (o su ausencia) deja luces mayores, se SUBDIVIDE
  // con ejes intermedios — antes una casa 12×9 sin retícula salía con 4
  // columnas y luces de 9 m: ilegal.
  const hLibre = plan.floorToFloor - 0.25; // menos el canto de la viga de amarre
  // En acero (Título F) manda el pórtico: luces de hasta 6.0 m sin columnas de confinamiento.
  const maxSpan = kind === "steel" ? 6.0 : Math.min(35 * te, 1.5 * hLibre, 4.0);
  // Tolerancia de 0.30 m cuando el plano YA trae ejes definidos para no
  // duplicar columnas en un vano de 4.10 m.
  const triggerSpan = rawXs.length >= 2 || rawYs.length >= 2 ? maxSpan + 0.30 : maxSpan;
  const fillSpans = (vals: number[]): number[] => {
    const out: number[] = [];
    for (let i = 0; i < vals.length; i++) {
      out.push(vals[i]);
      if (i === vals.length - 1) break;
      const gap = vals[i + 1] - vals[i];
      if (gap <= triggerSpan) continue;
      const nAdd = Math.ceil(gap / maxSpan - 1e-9) - 1;
      for (let k = 1; k <= nAdd; k++) out.push(Math.round((vals[i] + (gap * k) / (nAdd + 1)) * 100) / 100); // a cm
    }
    return out;
  };
  const xs = fillSpans(clampAxes(rawXs.length ? rawXs : [te / 2, W - te / 2], colW / 2, W - colW / 2));
  const ys = fillSpans(clampAxes(rawYs.length ? rawYs : [te / 2, D - te / 2], colD / 2, D - colD / 2));
  const nodes: GeoNode[] = [];
  for (const x of xs) for (const y of ys) nodes.push({ x, y });
  return { kind, xs, ys, nodes, colW, colD, W, D, te };
}

/** Cadena de amarre perimetral: tramos sur/norte/oeste/este sobre el eje
 *  medio del muro. El acero de cada tramo nace de AQUÍ (ver ifc.ts). */
export function chainPerimeter(W: number, D: number, te: number): GeoEdge[] {
  return [
    { x1: te / 2, y1: te / 2, x2: W - te / 2, y2: te / 2, horiz: true },
    { x1: te / 2, y1: D - te / 2, x2: W - te / 2, y2: D - te / 2, horiz: true },
    { x1: te / 2, y1: te / 2, x2: te / 2, y2: D - te / 2, horiz: false },
    { x1: W - te / 2, y1: te / 2, x2: W - te / 2, y2: D - te / 2, horiz: false },
  ];
}
