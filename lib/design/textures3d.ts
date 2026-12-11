/**
 * 🎬 RENDER — lo que un render tipo Lumion necesita y se puede medir.
 *
 * Matemática pura (sin three.js) para el modo Render del visor 3D:
 *   · qué textura lleva cada material de la paleta (materials3d),
 *   · las coordenadas de textura de cada cara, EN METROS, para que un
 *     ladrillo mida lo que un ladrillo (las mallas del IFC llegan sin UV),
 *   · dónde se plantan los árboles sin pisar el edificio,
 *   · cómo cambia la luz del sol con la hora.
 * Los dibujos de las texturas viven en tex-painters.ts (canvas del navegador).
 */

import { sunDirection } from "./view-shots";

export type TexKind = "ladrillo" | "teja" | "madera" | "loseta" | "estuco" | "concreto" | "metal" | "porcelana" | "tela";
export const TEX_KINDS: TexKind[] = ["ladrillo", "teja", "madera", "loseta", "estuco", "concreto", "metal", "porcelana", "tela"];

/** Cada textura dibujada representa UN metro cuadrado de superficie real. */
export const TEX_TILE_M = 1;

const RULES: Array<[RegExp, TexKind]> = [
  [/ladrillo|mamposter/i, "ladrillo"],
  [/teja|cubierta/i, "teja"],
  [/puerta|madera|tabl[oó]n|mueble|closet/i, "madera"],
  [/loseta|porcelanato|piso/i, "loseta"],
  [/porcelana/i, "porcelana"],
  [/tela|tapiz|sof[aá]|cama|silla/i, "tela"],
  [/estuco|pa[nñ]ete|pintura|repello|mortero/i, "estuco"],
  [/concreto|losa|cemento|pulido/i, "concreto"],
  [/acero|met[aá]lic|metal|galvaniz|crom|electrodomestic/i, "metal"],
];

/** Textura de un material por su nombre o rótulo. null = color liso (vidrio, MEP, genérico). */
export function texKindFor(name?: string): TexKind | null {
  if (!name) return null;
  const s = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  for (const [re, kind] of RULES) if (re.test(s)) return kind;
  return null;
}

type Vec = { x: number; y: number; z: number };

/**
 * Coordenadas de textura de una malla triangulada que no trae UV.
 * Cada triángulo se proyecta sobre el plano que mira su normal (la cara de
 * un muro se aplana en x·y, la de un piso en x·z). Una coordenada proyectada
 * mide menos que la superficie real cuando la cara está inclinada hacia ese
 * eje: se multiplica por √(n_D² + n_K²) / |n_D| para que en un techo a 30°
 * el dibujo no se estire.
 * Devuelve pares (u, v) EN METROS, uno por vértice.
 */
export function faceUvs(positions: ArrayLike<number>, indices: ArrayLike<number>): Float32Array {
  const uv = new Float32Array((positions.length / 3) * 2);
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const a = indices[t] * 3, b = indices[t + 1] * 3, c = indices[t + 2] * 3;
    // normal de la cara
    const abx = positions[b] - positions[a], aby = positions[b + 1] - positions[a + 1], abz = positions[b + 2] - positions[a + 2];
    const acx = positions[c] - positions[a], acy = positions[c + 1] - positions[a + 1], acz = positions[c + 2] - positions[a + 2];
    const n = [aby * acz - abz * acy, abz * acx - abx * acz, abx * acy - aby * acx];
    // eje dominante de la normal (el que se descarta) → par de ejes que se conservan
    const d = n[1] * n[1] >= n[0] * n[0] && n[1] * n[1] >= n[2] * n[2] ? 1 : n[0] * n[0] >= n[2] * n[2] ? 0 : 2;
    const [p, q] = d === 1 ? [0, 2] : d === 0 ? [2, 1] : [0, 1];
    const nd = Math.abs(n[d]) || 1;
    // lo que le falta a cada coordenada para ser metro real sobre la superficie
    const fp = Math.hypot(nd, n[p]) / nd, fq = Math.hypot(nd, n[q]) / nd;
    for (const v of [a, b, c]) {
      uv[v / 3 * 2] = (positions[v + p] ?? 0) * fp;
      uv[v / 3 * 2 + 1] = (positions[v + q] ?? 0) * fq;
    }
  }
  return uv;
}

/** Recuadro en planta (x, z). */
export type Footprint = { min: Vec; max: Vec };

/** Azar determinista (LCG): el mismo árbol queda en el mismo sitio siempre. */
function lcg(seed: number) {
  let s = (seed * 2654435761) >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/**
 * Sitio de cada árbol: una banda alrededor del edificio (a `margin` metros o
 * más del recuadro, hasta `spread` metros afuera). Devuelve
 * {x, z, h} con h = altura del tronco (3,2 a 5 m), para instanciar.
 */
export function treeSpots(f: Footprint, count: number, seed = 7, margin = 4, spread = 14): Array<{ x: number; z: number; h: number }> {
  const rnd = lcg(seed);
  const out: Array<{ x: number; z: number; h: number }> = [];
  const step = 5.5;
  const x0 = Math.floor((f.min.x - spread) / step) * step, z0 = Math.floor((f.min.z - spread) / step) * step;
  for (let gx = x0; gx <= f.max.x + spread; gx += step) {
    for (let gz = z0; gz <= f.max.z + spread; gz += step) {
      const x = gx + (rnd() - 0.5) * step * 0.8, z = gz + (rnd() - 0.5) * step * 0.8;
      const h = 3.2 + rnd() * 1.8;
      // dentro del recuadro + margen → no hay árbol
      const inside = x > f.min.x - margin && x < f.max.x + margin && z > f.min.z - margin && z < f.max.z + margin;
      // ni en la franja de acceso por el sur (−z), que ocupa el antepatio
      const onApron = z < f.min.z && z > f.min.z - margin - 4 && x > f.min.x - 2 && x < f.max.x + 2;
      if (!inside && !onApron) out.push({ x, z, h });
    }
  }
  return out.slice(0, Math.max(0, count));
}

/** Suavizado 0→1. */
const smooth = (t: number) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };

export type SunLight = { dir: Vec; color: number; intensity: number; exposure: number };

/**
 * Luz del sol para el render a una hora: dirección (hacia el sol), color e
 * intensidad. Bajo el sol es cálido y suave; alto es blanco y fuerte.
 * Devuelve null de noche.
 */
export function sunLightFor(hour: number, latitudeDeg = 4.6): SunLight | null {
  const dir = sunDirection(hour, latitudeDeg);
  if (!dir) return null;
  const up = smooth(dir.y / 0.55); // 0 rasante · 1 alto
  const mix = (a: number, b: number) => Math.round(a + (b - a) * up);
  const r = mix(0xff, 0xff), g = mix(0xc2, 0xf7), b = mix(0x84, 0xe9);
  return {
    dir,
    color: (r << 16) | (g << 8) | b,
    intensity: 1.0 + 1.7 * up,
    exposure: 0.42 + 0.06 * up,
  };
}
