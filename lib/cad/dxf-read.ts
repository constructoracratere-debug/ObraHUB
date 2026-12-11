/**
 * 📐 LECTOR DE DXF (ASCII) — para el visor 2D de la Dimensión 1.
 *
 * Convierte un DXF en una lista PLANA de figuras listas para dibujar:
 *   line · poly · circle · arc · text · solid (relleno: SOLID y achurado)
 * Todo lo que viene en bloques (cotas DIMENSION, INSERT, bloques anidados,
 * arreglos de columnas/filas) se expande con su transformación aplicada.
 *
 * Por qué existe: el visor anterior usaba una librería genérica de WebGL que
 * no dibujaba el texto, no rellenaba el achurado de los muros y arrancaba
 * con colores chillones de CAD. Esto lee lo que generamos
 * (lib/design/cad-dxf.ts y dxf.ts) y lo esencial de un AutoCAD ajeno.
 *
 * Sin DOM: se puede probar en node. Determinista.
 */

export type DxfLayer = { name: string; color: number; frozen: boolean; off: boolean; linetype: string };

type Common = { layer: string; color: number; lt: string; lw: number };
export type Fig =
  | (Common & { type: "line"; x1: number; y1: number; x2: number; y2: number })
  | (Common & { type: "poly"; pts: Array<[number, number]>; closed: boolean })
  | (Common & { type: "circle"; cx: number; cy: number; r: number })
  | (Common & { type: "arc"; cx: number; cy: number; r: number; a0: number; a1: number })
  | (Common & { type: "text"; x: number; y: number; h: number; s: string; rot: number; halign: number; valign: number })
  | (Common & { type: "solid"; pts: Array<[number, number]> });

export type DxfDrawing = {
  figs: Fig[];
  layers: DxfLayer[];
  /** nombre → longitudes de tramo (negativo = hueco), en unidades de dibujo */
  linetypes: Map<string, number[]>;
  /** unidades de dibujo por metro según $INSUNITS (6 metros, 4 mm, 2 cm) */
  unitsPerMetre: number;
  bounds: { minX: number; minY: number; maxX: number; maxY: number } | null;
};

type Ent = Common & { type: string; codes: Map<number, string[]>; raw: Array<[number, string]> };
type Xform = { sx: number; sy: number; rot: number; tx: number; ty: number };
const IDENTITY: Xform = { sx: 1, sy: 1, rot: 0, tx: 0, ty: 0 };
const BYLAYER = 256;

const num = (v: string | undefined, d = 0) => (v === undefined || v === "" || !Number.isFinite(Number(v)) ? d : Number(v));

/** Punto de bloque → coordenadas de quien lo inserta. */
function apply(xf: Xform, x: number, y: number): [number, number] {
  const c = Math.cos(xf.rot), s = Math.sin(xf.rot), xs = x * xf.sx, ys = y * xf.sy;
  return [xf.tx + xs * c - ys * s, xf.ty + xs * s + ys * c];
}

/** Primero `inner` (lo que hay dentro del bloque), luego `outer` (quien lo inserta). */
export function compose(outer: Xform, inner: Xform): Xform {
  const [tx, ty] = apply(outer, inner.tx, inner.ty);
  return { sx: outer.sx * inner.sx, sy: outer.sy * inner.sy, rot: outer.rot + inner.rot, tx, ty };
}

/** Vértice con "bulge" (arco dentro de una polilínea) → puntos intermedios. */
export function bulgeArc(x1: number, y1: number, x2: number, y2: number, bulge: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const theta = 4 * Math.atan(bulge); // ángulo barrido
  const chord = Math.hypot(x2 - x1, y2 - y1);
  if (Math.abs(bulge) < 1e-9 || chord < 1e-12 || Math.abs(theta) > 2 * Math.PI - 1e-6) return out;
  const r = chord / (2 * Math.sin(Math.abs(theta) / 2));
  const sag = Math.sqrt(Math.max(r * r - (chord / 2) ** 2, 0));
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
  // bulge > 0 = arco antihorario: el centro queda a la IZQUIERDA de la cuerda
  const k = Math.sign(theta) * sag;
  const cx = mx - ((y2 - y1) / chord) * k, cy = my + ((x2 - x1) / chord) * k;
  const a0 = Math.atan2(y1 - cy, x1 - cx);
  const n = Math.max(6, Math.ceil(Math.abs(theta) / (Math.PI / 24)));
  for (let i = 1; i < n; i++) {
    const a = a0 + (theta * i) / n;
    out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return out;
}

/** Texto de un MTEXT: saltos \P, códigos de formato, %%d %%c %%p. */
export function cleanMtext(s: string): string {
  return s
    .replace(/\\\\/g, "\u0001")
    .replace(/\\P/gi, "\n")
    .replace(/\\[A-Za-z][^;\\{}]*;/g, "")
    .replace(/[{}]/g, "")
    .replace(/\\~/g, " ")
    .replace(/%%d/gi, "°").replace(/%%c/gi, "Ø").replace(/%%p/gi, "±").replace(/%%u/gi, "")
    .replace(/\u0001/g, "\\");
}

/**
 * Contornos de un HATCH en coordenadas propias (sin transformar): polilíneas
 * cerradas. Las aristas de línea y de arco se interpolan a vértices.
 */
export function hatchBoundaries(raw: Array<[number, string]>): Array<Array<[number, number]>> {
  const out: Array<Array<[number, number]>> = [];
  let i = 0;
  while (i < raw.length && raw[i][0] !== 91) i++;
  if (i >= raw.length) return out;
  const paths = num(raw[i++][1]);
  for (let p = 0; p < paths && i < raw.length; p++) {
    while (i < raw.length && raw[i][0] !== 92) i++;
    if (i >= raw.length) break;
    const kind = num(raw[i++][1]);
    const loop: Array<[number, number]> = [];
    if (kind & 2) {
      // polilínea: 72 lleva bulge · 73 cerrada · 93 vértices
      let hasBulge = 0, n = 0, closed = 0;
      while (i < raw.length && raw[i][0] !== 10) {
        if (raw[i][0] === 72) hasBulge = num(raw[i][1]);
        if (raw[i][0] === 73) closed = num(raw[i][1]);
        if (raw[i][0] === 93) n = num(raw[i][1]);
        i++;
      }
      const pts: Array<[number, number]> = [], bulges: number[] = [];
      while (i < raw.length && (raw[i][0] === 10 || raw[i][0] === 20 || raw[i][0] === 42)) {
        if (raw[i][0] === 10) { pts.push([num(raw[i][1]), 0]); bulges.push(0); }
        else if (raw[i][0] === 20 && pts.length) pts[pts.length - 1][1] = num(raw[i][1]);
        else if (raw[i][0] === 42 && pts.length) bulges[pts.length - 1] = num(raw[i][1]);
        i++;
      }
      const n2 = Math.min(n || pts.length, pts.length); // un archivo truncado puede declarar más vértices de los que trae
      const v = pts.slice(0, n2), last = closed ? n2 : n2 - 1;
      for (let k = 0; n2 >= 2 && k < n2; k++) {
        loop.push(v[k]);
        if (k < last) loop.push(...bulgeArc(v[k][0], v[k][1], v[(k + 1) % n2][0], v[(k + 1) % n2][1], hasBulge ? bulges[k] : 0));
      }
    } else {
      // aristas: 93 cantidad · 72 tipo (1 línea · 2 arco circular · 3 elipse · 4 spline)
      let edges = 0;
      while (i < raw.length && raw[i][0] !== 72 && raw[i][0] !== 92) { if (raw[i][0] === 93) edges = num(raw[i][1]); i++; }
      for (let e = 0; e < (edges || 1000) && i < raw.length && raw[i][0] === 72; e++) {
        const t = num(raw[i++][1]);
        const c: Record<number, string> = {};
        while (i < raw.length && raw[i][0] !== 72 && raw[i][0] !== 92 && raw[i][0] !== 97 && raw[i][0] !== 98 && raw[i][0] < 90) {
          (c[raw[i][0]] ??= raw[i][1]);
          i++;
        }
        if (t === 1) {
          const a: [number, number] = [num(c[10]), num(c[20])], prev = loop[loop.length - 1];
          if (!prev || Math.hypot(prev[0] - a[0], prev[1] - a[1]) > 1e-9) loop.push(a);
          loop.push([num(c[11]), num(c[21])]);
        } else if (t === 2) {
          const cx = num(c[10]), cy = num(c[20]), r = num(c[40]);
          let a0 = num(c[50]), a1 = num(c[51]);
          if (num(c[73]) !== 1) [a0, a1] = [a1, a0]; // antihorario salvo 73 = 0
          while (a1 <= a0) a1 += 360;
          const steps = Math.max(6, Math.ceil(((a1 - a0) / 360) * 48));
          for (let k = 1; k <= steps; k++) {
            const a = ((a0 + ((a1 - a0) * k) / steps) * Math.PI) / 180;
            loop.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
          }
        }
      }
    }
    if (loop.length >= 2) out.push(loop);
    // hasta el siguiente camino (92) o el final de los contornos (97/98)
    while (i < raw.length && raw[i][0] !== 92 && raw[i][0] !== 97 && raw[i][0] !== 98 && raw[i][0] !== 75) i++;
  }
  return out;
}

const INSUNITS_PER_METRE: Record<number, number> = { 1: 1, 2: 100, 4: 1000, 5: 39.3700787, 6: 1 };

/** Lee un DXF. Tolera archivos truncados o con secciones desconocidas. */
export function readDxf(text: string): DxfDrawing {
  const lines = text.split(/\r\n|\r|\n/);
  let section = "", sectionNamePending = false, table = "", tableNamePending = false, headerVar = "";
  let block: { name: string; ents: Ent[] } | null = null, blockNamePending = false;
  let cur: Ent | null = null, poly: Ent | null = null, vertex: { x: number; y: number; b: number } | null = null;
  const polyPts: Array<{ x: number; y: number; b: number }> = [];
  const ents: Ent[] = [], blocks = new Map<string, Ent[]>(), layers: DxfLayer[] = [], linetypes = new Map<string, number[]>();
  let lt: { name: string; dashes: number[] } | null = null, unitsPerMetre = 1;

  const target = () => (block ? block.ents : ents);
  const saveLt = () => { if (lt?.name) linetypes.set(lt.name, [...lt.dashes]); lt = null; };
  const closePoly = () => {
    if (!poly) return;
    poly.codes.set(10, polyPts.map((p) => String(p.x)));
    poly.codes.set(20, polyPts.map((p) => String(p.y)));
    poly.codes.set(42, polyPts.map((p) => String(p.b)));
    target().push(poly);
    if (cur === poly) cur = null;
    poly = null; polyPts.length = 0;
  };
  /** Cierra lo que estaba abierto antes de una nueva directiva "0". */
  const settle = () => {
    if (vertex && poly) { polyPts.push(vertex); vertex = null; return; }
    if (poly) { closePoly(); return; }
    if (cur) { target().push(cur); cur = null; }
  };

  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = Number(lines[i].trim()), v = lines[i + 1].trim();
    if (!Number.isFinite(code)) continue;

    if (code === 0) {
      // los VERTEX de una POLYLINE clásica son trozos de la misma figura, no entidades aparte
      if (v === "VERTEX" && poly) { if (vertex) polyPts.push(vertex); vertex = { x: 0, y: 0, b: 0 }; continue; }
      settle();
      if (v === "SECTION") { section = ""; block = null; sectionNamePending = true; continue; }
      if (v === "ENDSEC") { section = ""; block = null; continue; }
      if (v === "TABLE") { table = ""; tableNamePending = true; continue; }
      if (v === "ENDTAB") { saveLt(); table = ""; continue; }
      if (section === "TABLES") {
        if (v === "LAYER") layers.push({ name: "", color: 7, frozen: false, off: false, linetype: "CONTINUOUS" });
        else if (v === "LTYPE") { saveLt(); lt = { name: "", dashes: [] }; }
        continue;
      }
      if (section === "BLOCKS") {
        if (v === "BLOCK") { block = { name: "", ents: [] }; blockNamePending = true; continue; }
        if (v === "ENDBLK") { if (block?.name) blocks.set(block.name.toUpperCase(), block.ents); block = null; continue; }
      }
      if (section !== "BLOCKS" && section !== "ENTITIES") continue;
      if (v === "POLYLINE") { poly = { type: "LWPOLYLINE", layer: "0", color: BYLAYER, lt: "BYLAYER", lw: -1, codes: new Map(), raw: [] }; polyPts.length = 0; cur = poly; continue; }
      if (v === "SEQEND") { closePoly(); continue; }
      cur = { type: v.toUpperCase(), layer: "0", color: BYLAYER, lt: "BYLAYER", lw: -1, codes: new Map(), raw: [] };
      continue;
    }

    if (code === 2 && sectionNamePending) { section = v; sectionNamePending = false; continue; }
    if (section === "HEADER") {
      if (code === 9) headerVar = v;
      else if (code === 70 && headerVar === "$INSUNITS") unitsPerMetre = INSUNITS_PER_METRE[Number(v)] ?? 1;
      continue;
    }
    if (code === 2 && tableNamePending) { table = v; tableNamePending = false; continue; }
    if (section === "BLOCKS" && block && code === 2 && blockNamePending) { block.name = v; blockNamePending = false; continue; }
    if (section === "TABLES") {      if (table === "LAYER" && layers.length) {
        const L = layers[layers.length - 1];
        if (code === 2) L.name = v;
        else if (code === 62) { L.color = Math.abs(Number(v)); L.off = Number(v) < 0; }
        else if (code === 70) L.frozen = (Number(v) & 1) === 1;
        else if (code === 6) L.linetype = v.toUpperCase();
      } else if (table === "LTYPE" && lt) {
        if (code === 2) lt.name = v.toUpperCase();
        else if (code === 49) lt.dashes.push(Number(v));
      }
      continue;
    }
    if (vertex) {
      if (code === 10) vertex.x = Number(v);
      else if (code === 20) vertex.y = Number(v);
      else if (code === 42) vertex.b = Number(v);
      continue;
    }
    if (!cur) continue; // cabecera del BLOCK, SEQEND…
    cur.raw.push([code, v]);
    if (code === 8) cur.layer = v;
    else if (code === 62) cur.color = Number(v);
    else if (code === 6) cur.lt = v.toUpperCase();
    else if (code === 370) cur.lw = Number(v);
    else { const a = cur.codes.get(code); if (a) a.push(v); else cur.codes.set(code, [v]); }
  }
  settle();

  // ── conversión a figuras, expandiendo bloques ──
  const figs: Fig[] = [];
  const MAX_DEPTH = 8;
  const emit = (e: Ent, xf: Xform, hostLayer: string, hostColor: number, depth: number) => {
    const c = (k: number, i2 = 0) => e.codes.get(k)?.[i2];
    const layer = e.layer === "0" ? hostLayer : e.layer;
    const own = e.color === 0 ? hostColor : e.color; // BYBLOCK hereda del insert
    const common: Common = { layer, color: own === BYLAYER ? 256 : own, lt: e.lt === "BYLAYER" ? "" : e.lt, lw: e.lw };
    const s = Math.abs(xf.sx * xf.sy) ** 0.5 || 1;
    const t = e.type;
    if (t === "LINE") {
      const [ax, ay] = apply(xf, num(c(10)), num(c(20))), [bx, by] = apply(xf, num(c(11)), num(c(21)));
      figs.push({ type: "line", ...common, x1: ax, y1: ay, x2: bx, y2: by });
    } else if (t === "LWPOLYLINE") {
      const xs = (e.codes.get(10) ?? []).map(Number), ys = (e.codes.get(20) ?? []).map(Number);
      const bl = (e.codes.get(42) ?? []).map(Number), closed = (num(c(70)) & 1) === 1, n = Math.min(xs.length, ys.length);
      const pts: Array<[number, number]> = [];
      for (let k = 0; k < n; k++) {
        const p = apply(xf, xs[k], ys[k]);
        pts.push(p);
        const nk = k + 1 < n ? k + 1 : closed ? 0 : -1;
        if (nk >= 0) pts.push(...bulgeArc(p[0], p[1], ...apply(xf, xs[nk], ys[nk]), (bl[k] ?? 0) * Math.sign(xf.sx * xf.sy)));
      }
      if (pts.length >= 2) figs.push({ type: "poly", ...common, pts, closed });
    } else if (t === "CIRCLE") {
      const [cx, cy] = apply(xf, num(c(10)), num(c(20)));
      if (num(c(40)) > 0) figs.push({ type: "circle", ...common, cx, cy, r: num(c(40)) * s });
    } else if (t === "ARC") {
      const [cx, cy] = apply(xf, num(c(10)), num(c(20)));
      let a0 = num(c(50)), a1 = num(c(51));
      if (xf.sx * xf.sy < 0) [a0, a1] = [180 - a1, 180 - a0]; // espejo: se recorre al revés
      const deg = (xf.rot * 180) / Math.PI;
      if (num(c(40)) > 0) figs.push({ type: "arc", ...common, cx, cy, r: num(c(40)) * s, a0: a0 + deg, a1: a1 + deg });
    } else if (t === "TEXT") {
      const halign = num(c(72)), valign = num(c(73));
      const anchored = halign !== 0 || valign !== 0; // alineado/centrado: manda el punto de alineación (11/21)
      const [x, y] = apply(xf, anchored ? num(c(11)) : num(c(10)), anchored ? num(c(21)) : num(c(20)));
      const s1 = c(1) ?? "";
      if (s1.trim()) figs.push({ type: "text", ...common, x, y, h: num(c(40)) * s, s: s1, rot: (num(c(50)) * Math.PI) / 180 + xf.rot, halign, valign }); // " " = texto de cota suprimido
    } else if (t === "MTEXT") {
      // punto de anclaje por 71: 1-3 arriba · 4-6 al medio · 7-9 abajo; sin código, arriba-izquierda
      const att = num(c(71), 1);
      const str = cleanMtext((e.codes.get(1) ?? []).concat(e.codes.get(3) ?? []).join(""));
      const h = num(c(40)) * s, rot = (num(c(50)) * Math.PI) / 180 + xf.rot;
      const [px, py] = apply(xf, num(c(10)), num(c(20)));
      const lh = h * 1.67; // interlineado
      str.split("\n").forEach((ln, k) =>
        figs.push({ type: "text", ...common, x: px - k * lh * Math.sin(rot), y: py - k * lh * Math.cos(rot), h, s: ln, rot, halign: (att - 1) % 3, valign: att >= 7 ? 0 : att >= 4 ? 2 : 3 }),
      );
    } else if (t === "SOLID" || t === "TRACE") {
      // 3er y 4to punto van intercambiados (orden de recorrido del relleno)
      const o = (k: number) => apply(xf, num(c(k)), num(c(k + 10)));
      figs.push({ type: "solid", ...common, pts: [o(10), o(11), o(13), o(12)] });
    } else if (t === "HATCH") {
      // solo los sólidos rellenan; los achurados de trama se ven como contorno
      const solid = (num(c(70)) & 1) === 1 || (c(2) ?? "").toUpperCase() === "SOLID";
      for (const b of hatchBoundaries(e.raw)) {
        const pts = b.map(([x, y]) => apply(xf, x, y));
        figs.push(solid ? { type: "solid", ...common, pts } : { type: "poly", ...common, pts, closed: true });
      }
    } else if (t === "INSERT" || t === "DIMENSION") {
      const def = blocks.get((c(2) ?? "").toUpperCase());
      if (!def || depth > MAX_DEPTH) return;
      const sx = num(c(41), 1) || 1, sy = num(c(42), 1) || 1, rot = (num(c(50)) * Math.PI) / 180;
      const cols = Math.min(num(c(70), 1), 64), rows = Math.min(num(c(71), 1), 64);
      const instColor = e.color === 0 ? 7 : e.color;
      for (let i2 = 0; i2 < cols; i2++) for (let j = 0; j < rows; j++) {
        // el paso de columna/fila va en ejes del insert, antes de girar
        const local = compose(xf, { sx: 1, sy: 1, rot, tx: num(c(10)), ty: num(c(20)) });
        const step = apply({ sx: 1, sy: 1, rot, tx: 0, ty: 0 }, i2 * num(c(44)), j * num(c(45)));
        const combined: Xform = { sx: local.sx * sx, sy: local.sy * sy, rot: local.rot, tx: local.tx + step[0] * Math.abs(xf.sx), ty: local.ty + step[1] * Math.abs(xf.sy) };
        for (const d of def) emit(d, combined, e.layer, instColor, depth + 1);
      }
    }
  };
  for (const e of ents) emit(e, IDENTITY, "0", 7, 0);
  return { figs, layers, unitsPerMetre, linetypes, bounds: boundsOf(figs) };
}

/** Rectángulo que abraza todas las figuras (círculos y arcos por su caja). */
export function boundsOf(figs: Fig[]): DxfDrawing["bounds"] {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const take = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  };
  for (const f of figs) {
    if (f.type === "line") { take(f.x1, f.y1); take(f.x2, f.y2); }
    else if (f.type === "poly") f.pts.forEach((p) => take(p[0], p[1]));
    else if (f.type === "circle" || f.type === "arc") { take(f.cx - f.r, f.cy - f.r); take(f.cx + f.r, f.cy + f.r); }
    else if (f.type === "text") { take(f.x, f.y); take(f.x + f.s.length * f.h * 0.7, f.y + f.h); }
    else if (f.type === "solid") f.pts.forEach((p) => take(p[0], p[1]));
  }
  if (!Number.isFinite(minX)) return null;
  if (maxX - minX < 1e-9 || maxY - minY < 1e-9) { const c = 1; return { minX: minX - c, minY: minY - c, maxX: maxX + c, maxY: maxY + c }; }
  return { minX, minY, maxX, maxY };
}
