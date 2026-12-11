/**
 * 🎬 RENDER — los dibujos de las texturas (canvas 2D, sin descargar nada).
 *
 * Cada dibujo representa UN metro cuadrado (512 × 512 px) y va en tonos
 * claro/oscuro casi neutros: el color lo pone el material al multiplicarlo
 * (materials3d). Así un solo ladrillo sirve para cualquier tono, y el mismo
 * dibujo sirve de relieve (bumpMap). Determinista: siempre sale igual.
 */

import type { TexKind } from "./textures3d";

export const TEX_PX = 512;
/** Los dibujos se pintan con luminancia media ≈ 0,8: el material se aclara esta vez para compensar. */
export const TEX_COLOR_GAIN = 1.22;

type Rng = () => number;
const rng = (seed: number): Rng => { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };

/** Ruido suave: interpolación de una rejilla gruesa de valores al azar (sin costuras en el borde). */
function smoothNoise(period: number, seed: number): (x: number, y: number) => number {
  const r = rng(seed), g: number[][] = [];
  for (let j = 0; j < period; j++) { g.push([]); for (let i = 0; i < period; i++) g[j].push(r()); }
  return (x, y) => {
    const fx = (x / TEX_PX) * period, fy = (y / TEX_PX) * period;
    const x0 = Math.floor(fx) % period, y0 = Math.floor(fy) % period, x1 = (x0 + 1) % period, y1 = (y0 + 1) % period;
    const tx = fx - Math.floor(fx), ty = fy - Math.floor(fy), sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const a = g[y0][x0] * (1 - sx) + g[y0][x1] * sx, b = g[y1][x0] * (1 - sx) + g[y1][x1] * sx;
    return a * (1 - sy) + b * sy;
  };
}

/** Valor de un patrón con juntas que se repite: distancia al borde de la celda (0 = en la junta). */
function cellEdge(c: number, size: number, joint: number): number {
  const m = ((c % size) + size) % size;
  return Math.min(m, size - m) * 2 - joint;
}

type Ctx = { x: number; y: number; r: Rng; n1: (x: number, y: number) => number; n2: (x: number, y: number) => number; n3: (x: number, y: number) => number };
const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);
const mix = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t));

/** Luminancia 0–255 de cada dibujo. Tamaños en px reales (512 px = 1 m). */
const PAINT: Record<TexKind | "cesped" | "adoquin", (c: Ctx) => number> = {
  // Ladrillo a la sagrada con traba: 0,24 × 0,073 m con junta de 1 cm.
  // 4 piezas × 12 hiladas por metro: cuentas cerradas para repetir sin costura.
  ladrillo: (c) => {
    const BW = TEX_PX / 4 - 5, BH = TEX_PX / 12, J = 5;
    const row = Math.floor(c.y / BH);
    const ex = cellEdge(c.x + (row % 2 ? BW / 2 : 0), BW + J, J), ey = cellEdge(c.y, BH, J);
    const e = Math.min(ex, ey);
    const brickV = 205 + (c.n1(c.x + row * 97, c.y) - 0.5) * 34 + (c.r() - 0.5) * 16;
    if (e <= 0) return 150 + (c.r() - 0.5) * 12; // mortero
    // borde del ladrillo ligeramente redondeado hacia la junta
    return mix(172, brickV, Math.min(1, e / 4));
  },
  // Teja de barro: 4 canalones de 0,25 m con su sombra lateral y 2 traslapos por metro
  teja: (c) => {
    const W = TEX_PX / 4, H = TEX_PX / 2;
    const t = (((c.x % W) + W) % W) / W; // posición dentro del canalón
    const round = Math.sin(t * Math.PI); // 1 en la cresta, 0 en el valle
    const v = 150 + round * 78 + (c.n1(c.x, c.y) - 0.5) * 22 + (c.r() - 0.5) * 10;
    const lap = (((c.y % H) + H) % H) / H; // 0 = borde del traslapo
    const shadow = lap < 0.14 ? mix(0.62, 1, lap / 0.14) : 1;
    return v * shadow;
  },
  // Tablones de 0,14 m (7 por metro) con veta
  madera: (c) => {
    const W = TEX_PX / 7;
    const ex = cellEdge(c.x, W, 2);
    const plank = Math.floor(c.x / W);
    const grain = Math.sin(c.y * 0.055 + c.n1(c.x * 0.35, c.y * 0.012) * 14 + plank * 3) * 0.5 + 0.5;
    const v = 172 + grain * 34 + (c.n2(c.x, c.y) - 0.5) * 26 + (plank % 3) * 9;
    return ex <= 0 ? 118 : mix(120, v, Math.min(1, ex / 2));
  },
  // Loseta 0,33 × 0,33 con junta fina
  loseta: (c) => {
    const S = TEX_PX / 3, J = 3;
    const ex = cellEdge(c.x, S, J), ey = cellEdge(c.y, S, J);
    if (Math.min(ex, ey) <= 0) return 138;
    const tile = Math.floor(c.x / S) * 7 + Math.floor(c.y / S) * 13;
    return 222 + ((tile * 37) % 11) - 5 + (c.n2(c.x, c.y) - 0.5) * 12 + (c.r() - 0.5) * 5;
  },
  // Estuco: grano fino con manchas suaves
  estuco: (c) => 228 + (c.r() - 0.5) * 16 + (c.n1(c.x, c.y) - 0.5) * 12 + (c.n3(c.x, c.y) - 0.5) * 10,
  // Concreto: manchas, poros y vetas de formaleta
  concreto: (c) => {
    const pore = c.r() < 0.006 ? -48 : 0;
    return 206 + (c.n1(c.x, c.y) - 0.5) * 34 + (c.n2(c.x, c.y) - 0.5) * 16 + (c.r() - 0.5) * 12 + pore;
  },
  // Metal cepillado
  metal: (c) => 200 + (c.n1(c.x * 0.05, c.y * 1.6) - 0.5) * 34 + (c.r() - 0.5) * 8,
  // Porcelana: lisa
  porcelana: (c) => 238 + (c.r() - 0.5) * 6,
  // Tela: trama de tejido
  tela: (c) => 196 + ((Math.floor(c.x / 4) + Math.floor(c.y / 4)) % 2 ? 10 : -10) + (c.r() - 0.5) * 14,
  // Césped (el verde lo pone el piso del entorno)
  cesped: (c) => 186 + (c.n1(c.x, c.y) - 0.5) * 52 + (c.n3(c.x * 0.3, c.y * 4) - 0.5) * 34 + (c.r() - 0.5) * 46,
  // Adoquín en piedra 0,20 × 0,10 m, a soga
  adoquin: (c) => {
    const W = TEX_PX / 5, H = TEX_PX / 10, J = 4;
    const row = Math.floor(c.y / H);
    const ex = cellEdge(c.x + (row % 2 ? W / 2 : 0), W, J), ey = cellEdge(c.y, H, J);
    if (Math.min(ex, ey) <= 0) return 108;
    const id = Math.floor((c.x + (row % 2 ? W / 2 : 0)) / W) * 31 + row * 17;
    return 192 + ((id * 53) % 23) - 11 + (c.r() - 0.5) * 22 + (c.n2(c.x, c.y) - 0.5) * 16;
  },
};

/** Dibuja una textura en un canvas de TEX_PX × TEX_PX. */
export function paintTexture(kind: keyof typeof PAINT, size = TEX_PX): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = size; cv.height = size;
  const ctx = cv.getContext("2d")!;
  const img = ctx.createImageData(size, size);
  const f = PAINT[kind];
  const r = rng(kind.length * 7919 + [...kind].reduce((a, ch) => a + ch.charCodeAt(0), 0));
  // los dibujos están pensados a 512 px: la posición se lleva a esa escala
  const k = TEX_PX / size;
  const n1 = smoothNoise(8, 11), n2 = smoothNoise(16, 23), n3 = smoothNoise(5, 37);
  const c: Ctx = { x: 0, y: 0, r, n1: (x, y) => n1(x * k, y * k), n2: (x, y) => n2(x * k, y * k), n3: (x, y) => n3(x * k, y * k) };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    c.x = x * k; c.y = y * k;
    const v = clamp(Math.round(f(c)));
    const i = (y * size + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}
