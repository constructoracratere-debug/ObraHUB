/**
 * 🧭 ÍNDICE DE UN DXF — a dónde ir dentro del dibujo.
 *
 * De un paquete "por capas" (todas las láminas una debajo de la otra, con
 * las plantas y los cortes arriba) saca la lista de lugares: cada lámina con
 * su marco, y cada planta, corte y fachada con su rótulo. El visor los
 * ofrece en un menú "Ir a…" para no tener que buscar a ciegas entre 100 m
 * de dibujo. También sirve con un archivo ajeno: si no hay rótulos, la
 * lista queda vacía y no estorba.
 *
 * Sin DOM. Determinista.
 */

import type { DxfDrawing, Fig } from "./dxf-read";

type Dest = { id: string; label: string; group: "Plantas" | "Cortes y fachadas" | "Láminas" | "Otro"; box: Box; at?: { x: number; y: number } };
export type Box = { minX: number; minY: number; maxX: number; maxY: number };

const GAP = 2.5; // aire mínimo entre dos dibujos distintos (en unidades de dibujo)

function figBox(f: Fig): Box {
  if (f.type === "line") return { minX: Math.min(f.x1, f.x2), minY: Math.min(f.y1, f.y2), maxX: Math.max(f.x1, f.x2), maxY: Math.max(f.y1, f.y2) };
  if (f.type === "circle" || f.type === "arc") return { minX: f.cx - f.r, minY: f.cy - f.r, maxX: f.cx + f.r, maxY: f.cy + f.r };
  if (f.type === "text") { const w = f.s.length * f.h * 0.7; return { minX: f.x, minY: f.y, maxX: f.x + w, maxY: f.y + f.h }; }
  const xs = f.pts.map((p) => p[0]), ys = f.pts.map((p) => p[1]);
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}
const hits = (a: Box, b: Box) => a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
const union = (boxes: Box[]): Box | null => {
  if (!boxes.length) return null;
  return boxes.reduce((u, b) => ({ minX: Math.min(u.minX, b.minX), minY: Math.min(u.minY, b.minY), maxX: Math.max(u.maxX, b.maxX), maxY: Math.max(u.maxY, b.maxY) }));
};

/**
 * Lo dibujado en la franja [x0, x1] que arranca en el rótulo y sigue hacia
 * arriba (`dir` = 1) o hacia abajo (−1), cortando en el primer hueco grande.
 */
function strip(d: DxfDrawing, x0: number, x1: number, top: number, bottom: number, dir: 1 | -1): Box | null {
  const w = x1 - x0;
  // entra lo que cae en la franja horizontal, del lado del rótulo que se mira, y no es más ancho que ella
  const parts = d.figs.map(figBox).filter((b) => b.maxX >= x0 && b.minX <= x1 && b.maxX - b.minX < w * 1.5 && (dir === 1 ? b.minY <= top + 0.3 : b.maxY >= bottom - 0.3));
  // intervalos verticales ordenados, unidos los que se tocan
  const ivs = parts.map((b) => [b.minY, b.maxY] as const).sort((a, b) => (dir === 1 ? a[0] - b[0] : b[0] - a[0]));
  const merged: Array<[number, number]> = [];
  for (const [a, b] of ivs) {
    const last = merged[merged.length - 1];
    if (last && (dir === 1 ? a <= last[1] + GAP : a >= last[0] - GAP)) { last[0] = Math.min(last[0], a); last[1] = Math.max(last[1], b); }
    else merged.push([a, b]);
  }
  // se arranca en el intervalo que toca el rótulo; al ir uniendo lo que está a menos de un hueco, ya llega hasta el borde del dibujo
  const start = merged.findIndex(([a, b]) => a <= top + 0.3 && b >= bottom - 0.3);
  if (start < 0) return null;
  const [lo, hi] = merged[start];
  const inside = parts.filter((b) => b.minY <= hi + 1e-6 && b.maxY >= lo - 1e-6);
  const u = union(inside);
  return u ? { ...u, minY: Math.max(u.minY, lo), maxY: Math.min(u.maxY, hi) } : null;
}

/** Lugares del dibujo, en el orden en que aparecen (de arriba hacia abajo). */
export function destinations(d: DxfDrawing): Dest[] {
  const out: Dest[] = [];
  if (!d.bounds) return out;
  const texts = d.figs.filter((f): f is Extract<Fig, { type: "text" }> => f.type === "text");
  const frames = d.figs.filter((f): f is Extract<Fig, { type: "poly" }> => f.type === "poly" && f.closed && f.pts.length === 4 && f.layer === "A-ROTULO");
  const frameOf = (x: number, y: number): Box | null => {
    const fr = frames.find((f) => { const b = figBox(f); return x >= b.minX - 0.01 && x <= b.maxX + 0.01 && y >= b.minY - 0.01 && y <= b.maxY + 0.01; });
    return fr ? figBox(fr) : null;
  };

  // 1) láminas rotuladas: su marco es el rectángulo del rótulo que las contiene
  for (const t of texts) {
    const m = /^(?:LÁMINA|LAMINA)\s+([A-Z]-\d+(?:\.\d+)?|U-\d+)\b\s*[·\-—]?\s*(.*)$/.exec(t.s.trim());
    if (!m || t.layer !== "A-ROTULO") continue;
    const box = frameOf(t.x, t.y);
    if (!box) continue;
    out.push({ id: `lam:${m[1]}:${t.y.toFixed(2)}`, label: `${m[1]} — ${m[2].replace(/…$/, "").trim()}`, group: "Láminas", box });
  }

  // 2) rótulos de planta, corte y fachada: texto de 0,25–0,45 sobre A-TEXTOS, a la izquierda de su
  //    dibujo y FUERA de todo marco de lámina (los títulos de adentro ya tienen su lámina en el índice)
  const heads = texts.filter((t) => t.layer === "A-TEXTOS" && t.h >= 0.25 && t.h <= 0.45 && /^(PLANTA|CORTE|FACHADA|ELEVACI)/.test(t.s.trim()) && !frameOf(t.x, t.y));
  const found: Dest[] = [];
  for (const t of heads) {
    // hasta dónde llega a la derecha: el próximo rótulo de la misma fila; el dibujo vecino arranca ~4 unidades antes de su rótulo
    const next = heads.filter((o) => o !== t && Math.abs(o.y - t.y) < 3 && o.x > t.x + 0.5).map((o) => o.x).sort((a, b) => a - b)[0];
    const x0 = t.x - 1, x1 = next !== undefined ? next - 4 : d.bounds.maxX - 2;
    const above = strip(d, x0, x1, t.y + t.h, t.y, 1);
    const box = above && above.maxY - above.minY > 2 ? above : strip(d, x0, x1, t.y + t.h, t.y, -1);
    if (!box) continue;
    found.push({ id: `txt:${t.s}:${t.x.toFixed(2)}:${t.y.toFixed(2)}`, label: t.s.trim(), group: t.s.startsWith("PLANTA") ? "Plantas" : "Cortes y fachadas", box, at: t });
  }
  // un dibujo trae dos rótulos (la etiqueta de arriba y el pie de abajo): manda el pie — se descarta el rótulo que cae dentro del recuadro de otro
  for (const f of found) {
    const a = f.at!, covered = found.some((o) => o !== f && o.group === f.group && o.at!.y < a.y - 0.2 && a.x > o.box.minX && a.x < o.box.maxX && a.y > o.box.minY + 0.2 && a.y < o.box.maxY);
    if (!covered) out.push(f);
  }

  // 3) el dibujo entero, para volver
  out.push({ id: "todo", label: "Todo el dibujo", group: "Otro", box: d.bounds });
  return out.sort((a, b) => b.box.maxY - a.box.maxY || a.box.minX - b.box.minX);
}
