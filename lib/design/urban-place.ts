/**
 * 🏘️ DÓNDE CAE CADA CASA — transformación de una vivienda de la urbanización.
 *
 * Única fuente para la lámina U-01 (lib/design/sheets.ts) y el visor 3D
 * (ifc-live.tsx). El visor dibuja el plano con z = −y; la rotación es la MISMA
 * (antihoraria en el plano) en los dos. (Regresión: el visor giraba con el
 * signo contrario y la urbanización se veía a espejo respecto a la lámina.)
 *
 * Coordenadas de PLANO en metros: x a la derecha, y hacia abajo en papel.
 */

export type UrbanUnit = { x: number; y: number; w: number; d: number; rotDeg: number };

/** Centro y giro de una vivienda. `rotY` es el ángulo para rotation.y de three.js. */
export function unitTransform(u: UrbanUnit): { cx: number; cy: number; rotY: number } {
  return { cx: u.x + u.w / 2, cy: u.y + u.d / 2, rotY: (u.rotDeg * Math.PI) / 180 };
}

/**
 * Un punto de la casa, medido desde su esquina suroeste en metros (lx a la
 * derecha, ly hacia el norte), convertido a coordenadas de plano ya girado.
 */
export function placeUnitPoint(u: UrbanUnit, lx: number, ly: number): { x: number; y: number } {
  const { cx, cy, rotY } = unitTransform(u);
  const hx = lx - u.w / 2, hy = ly - u.d / 2;
  const c = Math.cos(rotY), s = Math.sin(rotY);
  return { x: cx + hx * c - hy * s, y: cy + hx * s + hy * c };
}
