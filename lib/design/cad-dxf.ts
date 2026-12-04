/**
 * ✏️ DXF DE TRABAJO PARA CAD (AutoCAD / BricsCAD / LibreCAD) — MODELO 1:1.
 *
 * Es el archivo que un arquitecto espera recibir para EDITAR: el edificio en
 * unidades reales (metros) en el espacio modelo, organizado por capas, con
 * entidades de verdad —
 *   · muros = polilínea cerrada + achurado (HATCH), no miles de líneas sueltas
 *   · cotas = DIMENSION reales (se estiran con el objeto), con su DIMSTYLE
 *   · puertas = hoja + ARCO de giro; ventanas = triple línea
 *   · ejes = líneas de centro que TERMINAN en el edificio (no cruzan los cuartos)
 *   · columnas y cadenas de amarre en capas S-*, instalaciones en capas I-*
 * y SOLO capas con contenido (ninguna capa vacía).
 *
 * Y además EL PAQUETE COMPLETO: debajo de plantas y cortes va cada lámina del
 * set como dibujo rotulado ("LÁMINA S-05 · …") — índice, cuadro de puertas y
 * ventanas, cubierta, acabados, detalles, memoria estructural, cimentación,
 * estructura por nivel, corte estructural, detalles y DESPIECES de vigas,
 * columnas y zapatas, e instalaciones — todo editable, nada solo en papel.
 *
 * Las láminas de papel (formato 700×500 con rótulo) siguen en dxf.ts:
 * `planToDxfSheets` es la descarga "por lámina"; este archivo es "por capas".
 *
 * "AI thinks, deterministic engines draw": misma entrada → mismo byte.
 */

import type { FloorPlan } from "./schema";
import { structureOf, chainPerimeter } from "./geometry";
import { plantaPrimitives, sectionPrimitives, facadePrimitives, mepSymbols, openingSchedulePrimitives, primsBounds, type Prim } from "./views";
import { sheetContents } from "./sheets";

const f = (n: number) => (Math.round(n * 1000) / 1000).toFixed(3);
const f2 = (n: number) => (Math.round(n * 100) / 100).toFixed(2);

/**
 * Nombre de capa CAD por disciplina — ÚNICO punto de mapeo (lo usan el
 * archivo por capas y las láminas de papel). Capas GLOBALES por categoría,
 * SIN sufijo de nivel: apagar A-MUROS apaga todo muro de todos los niveles.
 */
export function cadLayerName(l: string): string {
  const m = l.match(/^ESTRUCTURA-(COLUMNAS|VIGAS|LOSAS|CIMENTACION)$/);
  if (m) return "S-" + m[1];
  if (/^S-(ACERO-LONG|ACERO-ESTRIBOS|ACERO-TRASLAPO|DESPIECE)$/.test(l)) return l;
  if (/^FACHADA/.test(l)) return "A-FACHADA";
  if (/^(MUROS|CORTE|PUERTAS|VENTANAS|MOBILIARIO|SANITARIOS|TEXTOS|COTAS|EJES|ROTULO|ROTULO-TXT|ACABADOS)$/.test(l)) return "A-" + l;
  if (/^ESTRUCTURA/.test(l)) return "S-ELEMENTOS";
  if (/^ELECTRICO/.test(l)) return "I-ELECTRICO";
  if (/^HIDRO/.test(l)) return "I-HIDRAULICO";
  return l;
}

/** Capa → color ACAD, tipo de línea, grosor (centésimas de mm). */
type Lt = "CONTINUOUS" | "DASHED" | "CENTER";
const FAC = { c: 7, lt: "CONTINUOUS" as Lt, lw: 25 };
const SPEC: Record<string, { c: number; lt: Lt; lw: number }> = {
  "A-MUROS": { c: 7, lt: "CONTINUOUS", lw: 50 },
  "A-POCHE": { c: 9, lt: "CONTINUOUS", lw: 13 }, // gris medio: se ve sobre fondo claro u oscuro (250–255 son casi negros)
  "A-PUERTAS": { c: 6, lt: "CONTINUOUS", lw: 25 },
  "A-VENTANAS": { c: 5, lt: "CONTINUOUS", lw: 25 },
  "A-MOBILIARIO": { c: 9, lt: "CONTINUOUS", lw: 18 },
  "A-SANITARIOS": { c: 4, lt: "CONTINUOUS", lw: 18 },
  "A-EJES": { c: 1, lt: "CENTER", lw: 13 },
  "A-COTAS": { c: 3, lt: "CONTINUOUS", lw: 13 },
  "A-TEXTOS": { c: 7, lt: "CONTINUOUS", lw: 13 },
  "A-CORTE": { c: 7, lt: "CONTINUOUS", lw: 25 },
  "A-FACHADA": { c: 7, lt: "CONTINUOUS", lw: 25 },
  "S-COLUMNAS": { c: 8, lt: "CONTINUOUS", lw: 50 },
  "S-COLUMNAS-RELLENO": { c: 9, lt: "CONTINUOUS", lw: 13 },
  "A-FACHADA-SUR": FAC, "A-FACHADA-NORTE": FAC, "A-FACHADA-ESTE": FAC, "A-FACHADA-OESTE": FAC,
  "S-VIGAS": { c: 8, lt: "DASHED", lw: 25 },
  "S-LOSAS": { c: 8, lt: "CONTINUOUS", lw: 35 },
  "S-CIMENTACION": { c: 8, lt: "CONTINUOUS", lw: 50 },
  "S-ELEMENTOS": { c: 8, lt: "CONTINUOUS", lw: 35 },
  "S-ACERO-LONG": { c: 1, lt: "CONTINUOUS", lw: 50 },
  "S-ACERO-ESTRIBOS": { c: 4, lt: "CONTINUOUS", lw: 18 },
  "S-ACERO-TRASLAPO": { c: 2, lt: "DASHED", lw: 25 },
  "S-DESPIECE": { c: 7, lt: "CONTINUOUS", lw: 18 },
  "A-ROTULO": { c: 7, lt: "CONTINUOUS", lw: 35 },
  "I-ELECTRICO": { c: 2, lt: "DASHED", lw: 18 },
  "I-HIDRAULICO": { c: 4, lt: "DASHED", lw: 18 },
};

/** Cota: altura de texto, tick, salientes (metros de modelo, para plot 1:50–1:100). */
const DIM = { txt: 0.15, tick: 0.06, exo: 0.05, exe: 0.08, gap: 0.05, minTxt: 0.45 };
const BUBBLE_R = 0.25;

const safeText = (v: string) => v.replace(/[\n\r]/g, " ").replace(/[^\x20-\x7EáéíóúñÁÉÍÓÚÑüÜ°²×–—Øø½¼¾·…]/g, "");

class CadBuilder {
  private entities: string[] = [];
  private blocks: string[] = [];
  private layers = new Map<string, { c: number; lt: Lt; lw: number }>();
  private dimN = 0;

  /** La capa entra a la tabla SOLO cuando se emite una entidad en ella. */
  private layer(name: string): string {
    if (!this.layers.has(name)) this.layers.set(name, SPEC[name] ?? { c: 7, lt: "CONTINUOUS", lw: 18 });
    return name;
  }
  private layerLt(layer: string): Lt {
    this.layer(layer);
    return this.layers.get(layer)!.lt;
  }
  private head(type: string, layer: string, lt?: Lt, lw?: number): string {
    this.layer(layer);
    const s = this.layers.get(layer)!;
    return `0\n${type}\n100\nAcDbEntity\n8\n${layer}${lt && lt !== s.lt ? `\n6\n${lt}` : ""}\n370\n${lw ?? s.lw}\n`;
  }

  line(layer: string, x1: number, y1: number, x2: number, y2: number, opts: { dash?: boolean; lw?: number } = {}) {
    // dash = discontinua, salvo que la capa ya tenga su propio tipo de línea (los ejes son punto-raya)
    this.entities.push(`${this.head("LINE", layer, opts.dash && this.layerLt(layer) === "CONTINUOUS" ? "DASHED" : undefined, opts.lw)}100\nAcDbLine\n10\n${f(x1)}\n20\n${f(y1)}\n30\n0.0\n11\n${f(x2)}\n21\n${f(y2)}\n31\n0.0\n`);
  }
  /** Polilínea cerrada o abierta. */
  polyline(layer: string, pts: Array<[number, number]>, closed = true, opts: { dash?: boolean } = {}) {
    if (pts.length < 2) return;
    let s = `${this.head("LWPOLYLINE", layer, opts.dash && this.layerLt(layer) === "CONTINUOUS" ? "DASHED" : undefined)}100\nAcDbPolyline\n90\n${pts.length}\n70\n${closed ? 1 : 0}\n`;
    for (const [x, y] of pts) s += `10\n${f(x)}\n20\n${f(y)}\n`;
    this.entities.push(s);
  }
  circle(layer: string, cx: number, cy: number, r: number) {
    this.entities.push(`${this.head("CIRCLE", layer)}100\nAcDbCircle\n10\n${f(cx)}\n20\n${f(cy)}\n30\n0.0\n40\n${f(r)}\n`);
  }
  /** Arco CCW de startDeg a endDeg. */
  arc(layer: string, cx: number, cy: number, r: number, startDeg: number, endDeg: number) {
    let a0 = startDeg, a1 = endDeg;
    if (a1 < a0) [a0, a1] = [a1, a0];
    if (a1 - a0 < 0.5) return;
    this.entities.push(`${this.head("ARC", layer, undefined, 18)}100\nAcDbCircle\n10\n${f(cx)}\n20\n${f(cy)}\n30\n0.0\n40\n${f(r)}\n100\nAcDbArc\n50\n${f(a0)}\n51\n${f(a1)}\n`);
  }
  text(layer: string, x: number, y: number, h: number, value: string, opts: { r?: number; center?: boolean } = {}) {
    const v = safeText(value);
    if (!v.trim()) return;
    const mid = opts.center ? `72\n1\n11\n${f(x)}\n21\n${f(y)}\n31\n0.0\n100\nAcDbText\n73\n2\n` : "100\nAcDbText\n";
    this.entities.push(`${this.head("TEXT", layer)}100\nAcDbText\n10\n${f(x)}\n20\n${f(y)}\n30\n0.0\n40\n${f(h)}\n1\n${v}\n50\n${f(opts.r ?? 0)}\n7\nOBRAHUB\n${mid}100\nAcDbText\n`);
  }
  /** Rectángulo relleno (marcas, símbolos). Orden Z para que no salga en moño. */
  solid(layer: string, x0: number, y0: number, x1: number, y1: number) {
    this.entities.push(`${this.head("SOLID", layer)}100\nAcDbTrace\n10\n${f(x0)}\n20\n${f(y0)}\n30\n0.0\n11\n${f(x1)}\n21\n${f(y0)}\n31\n0.0\n12\n${f(x0)}\n22\n${f(y1)}\n32\n0.0\n13\n${f(x1)}\n23\n${f(y1)}\n33\n0.0\n`);
  }
  /** Achurado sólido de un rectángulo (poché de muro / columna rellena). */
  hatch(layer: string, x0: number, y0: number, x1: number, y1: number) {
    this.entities.push(
      `${this.head("HATCH", layer)}62\n${this.layers.get(layer)!.c}\n100\nAcDbHatch\n10\n0.0\n20\n0.0\n30\n0.0\n210\n0.0\n220\n0.0\n230\n1.0\n2\nSOLID\n70\n1\n71\n0\n91\n1\n92\n3\n72\n0\n73\n1\n93\n4\n` +
      `10\n${f(x0)}\n20\n${f(y0)}\n10\n${f(x1)}\n20\n${f(y0)}\n10\n${f(x1)}\n20\n${f(y1)}\n10\n${f(x0)}\n20\n${f(y1)}\n97\n0\n75\n1\n76\n1\n98\n0\n`,
    );
  }
  rect(layer: string, x0: number, y0: number, x1: number, y1: number) {
    this.polyline(layer, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
  }

  /**
   * Cota lineal REAL entre (x1,y1) y (x2,y2), con línea de cota en `base`
   * (una Y si es horizontal, una X si es vertical). La gráfica vive en un
   * bloque anónimo *Dn — así AutoCAD la re-dibuja al estirarla — y la entidad
   * DIMENSION lleva los puntos de definición y el estilo OBRAHUB.
   */
  dimension(x1: number, y1: number, x2: number, y2: number, base: number): void {
    const horizontal = Math.abs(y1 - y2) < 1e-6;
    const len = horizontal ? Math.abs(x2 - x1) : Math.abs(y2 - y1);
    if (len < 0.02) return;
    this.layer("A-COTAS");
    this.dimN++;
    const name = `*D${this.dimN}`;
    const txt = len >= DIM.minTxt ? f2(len) : " "; // " " = texto suprimido (tramo muy corto)
    const L = "A-COTAS";
    const b: string[] = [];
    const tick = (px: number, py: number) => b.push(`${this.head("LINE", L, undefined, 60)}100\nAcDbLine\n10\n${f(px - DIM.tick)}\n20\n${f(py - DIM.tick)}\n30\n0.0\n11\n${f(px + DIM.tick)}\n21\n${f(py + DIM.tick)}\n31\n0.0\n`);
    let tx = 0, ty = 0;
    if (horizontal) {
      const dir = Math.sign(base - y1) || -1;
      for (const px of [x1, x2]) {
        b.push(`${this.head("LINE", L)}100\nAcDbLine\n10\n${f(px)}\n20\n${f(y1 + dir * DIM.exo)}\n30\n0.0\n11\n${f(px)}\n21\n${f(base + dir * DIM.exe)}\n31\n0.0\n`);
        tick(px, base);
      }
      b.push(`${this.head("LINE", L)}100\nAcDbLine\n10\n${f(x1)}\n20\n${f(base)}\n30\n0.0\n11\n${f(x2)}\n21\n${f(base)}\n31\n0.0\n`);
      const w = txt.trim() ? txt.length * DIM.txt * 0.6 : 0;
      tx = (x1 + x2) / 2; ty = base - dir * (DIM.gap + DIM.txt / 2);
      b.push(`${this.head("TEXT", L)}100\nAcDbText\n10\n${f(tx - w / 2)}\n20\n${f(ty - DIM.txt / 2)}\n30\n0.0\n40\n${f(DIM.txt)}\n1\n${txt}\n50\n0.0\n7\nOBRAHUB\n100\nAcDbText\n`);
    } else {
      const dir = Math.sign(base - x1) || -1;
      for (const py of [y1, y2]) {
        b.push(`${this.head("LINE", L)}100\nAcDbLine\n10\n${f(x1 + dir * DIM.exo)}\n20\n${f(py)}\n30\n0.0\n11\n${f(base + dir * DIM.exe)}\n21\n${f(py)}\n31\n0.0\n`);
        tick(base, py);
      }
      b.push(`${this.head("LINE", L)}100\nAcDbLine\n10\n${f(base)}\n20\n${f(y1)}\n30\n0.0\n11\n${f(base)}\n21\n${f(y2)}\n31\n0.0\n`);
      const w = txt.trim() ? txt.length * DIM.txt * 0.6 : 0;
      tx = base + dir * (DIM.gap + DIM.txt / 2); ty = (y1 + y2) / 2;
      b.push(`${this.head("TEXT", L)}100\nAcDbText\n10\n${f(tx + DIM.txt / 2)}\n20\n${f(ty - w / 2)}\n30\n0.0\n40\n${f(DIM.txt)}\n1\n${txt}\n50\n90.0\n7\nOBRAHUB\n100\nAcDbText\n`);
    }
    this.blocks.push(`0\nBLOCK\n8\n0\n100\nAcDbBlockBegin\n2\n${name}\n70\n1\n10\n0.0\n20\n0.0\n30\n0.0\n3\n${name}\n1\n\n${b.join("")}0\nENDBLK\n8\n0\n100\nAcDbBlockEnd\n`);
    const px2 = horizontal ? x2 : base, py2 = horizontal ? base : y2;
    this.entities.push(
      `${this.head("DIMENSION", L)}100\nAcDbDimension\n2\n${name}\n3\nOBRAHUB\n10\n${f(px2)}\n20\n${f(py2)}\n30\n0.0\n11\n${f(tx)}\n21\n${f(ty)}\n31\n0.0\n70\n32\n71\n5\n1\n${txt === " " ? " " : "<>"}\n100\nAcDbAlignedDimension\n13\n${f(x1)}\n23\n${f(y1)}\n33\n0.0\n14\n${f(x2)}\n24\n${f(y2)}\n34\n0.0\n100\nAcDbRotatedDimension\n50\n${f(horizontal ? 0 : 90)}\n`,
    );
  }

  build(): string {
    const ls = [...this.layers.entries()];
    let out = "0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1021\n9\n$INSUNITS\n70\n6\n9\n$LWDISPLAY\n290\n1\n9\n$LTSCALE\n40\n1.0\n9\n$MEASUREMENT\n70\n1\n0\nENDSEC\n";
    // Tipos de línea en METROS de modelo (patrón visible a 1:50–1:100).
    out += "0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nLTYPE\n70\n3\n";
    out += "0\nLTYPE\n2\nCONTINUOUS\n70\n0\n3\nSolid line\n72\n65\n73\n0\n40\n0.0\n";
    out += "0\nLTYPE\n2\nDASHED\n70\n0\n3\nDashed __ __ __\n72\n65\n73\n2\n40\n0.6\n49\n0.4\n49\n-0.2\n";
    out += "0\nLTYPE\n2\nCENTER\n70\n0\n3\nCenter ____ _ ____\n72\n65\n73\n4\n40\n1.2\n49\n0.8\n49\n-0.1\n49\n0.04\n49\n-0.1\n";
    out += "0\nENDTAB\n";
    out += `0\nTABLE\n2\nLAYER\n70\n${ls.length}\n`;
    for (const [name, s] of ls) out += `0\nLAYER\n2\n${name}\n70\n0\n62\n${s.c}\n6\n${s.lt}\n370\n${s.lw}\n`;
    out += "0\nENDTAB\n";
    out += "0\nTABLE\n2\nSTYLE\n70\n1\n0\nSTYLE\n2\nOBRAHUB\n70\n0\n40\n0.0\n41\n0.85\n50\n0.0\n71\n0\n42\n0.2\n3\ntxt.shx\n0\nENDTAB\n";
    // Estilo de cota: texto 0,15 m, ticks oblicuos (arquitectónico), texto arriba de la línea, 2 decimales.
    out += "0\nTABLE\n2\nDIMSTYLE\n70\n1\n100\nAcDbSymbolTable\n100\nAcDbDimStyleTable\n";
    out += "0\nDIMSTYLE\n100\nAcDbSymbolTableRecord\n100\nAcDbDimStyleTableRecord\n2\nOBRAHUB\n70\n0\n40\n1.0\n41\n0.15\n42\n0.05\n43\n0.05\n44\n0.08\n3\nOBRAHUB\n144\n1.0\n147\n0.05\n271\n1\n272\n0\n273\n0\n277\n2\n278\n2\n176\n256\n177\n256\n178\n256\n";
    out += "0\nENDTAB\n0\nENDSEC\n";
    out += "0\nSECTION\n2\nBLOCKS\n";
    for (const b of this.blocks) out += b;
    out += "0\nENDSEC\n";
    out += "0\nSECTION\n2\nENTITIES\n";
    for (const e of this.entities) out += e;
    out += "0\nENDSEC\n0\nEOF\n";
    return out;
  }
}

/** Primitiva de un dibujo cualquiera (corte/fachada), trasladada a su sitio del modelo. */
function drawPrims(d: CadBuilder, prims: Prim[], X: (v: number) => number, Y: (v: number) => number, skip: (p: Prim) => boolean = () => false) {
  for (const p of prims) {
    if (skip(p)) continue;
    if (p.t === "L") d.line(p.l === "MUROS" ? "A-MUROS" : `A-${p.l}`, X(p.x1), Y(p.y1), X(p.x2), Y(p.y2), { dash: p.dash });
    else if (p.t === "T") d.text(p.l === "MUROS" ? "A-MUROS" : `A-${p.l}`, X(p.x), Y(p.y), p.h, p.s, { r: p.r });
    else if (p.t === "C") d.circle(`A-${p.l}`, X(p.x), Y(p.y), p.r);
    else if (p.t === "H") d.polyline(`A-${p.l}`, [[X(p.x), Y(p.y)], [X(p.x + p.w), Y(p.y)], [X(p.x + p.w), Y(p.y + p.h)], [X(p.x), Y(p.y + p.h)]]);
    else {
      const x0 = X(p.x), y0 = Y(p.y), x1 = X(p.x + p.w), y1 = Y(p.y + p.h);
      // Poché (muros en corte) = contorno + achurado gris; los rellenos de
      // símbolos (marcas de corte, zócalos) van en negro.
      const poche = p.l === "MUROS" || (p.l === "CORTE" && Math.min(p.w, p.h) > 0.15);
      if (poche) { d.rect("A-MUROS", x0, y0, x1, y1); d.hatch("A-POCHE", x0, y0, x1, y1); }
      else d.solid(`A-${p.l}`, x0, y0, x1, y1);
    }
  }
}

const sortUniq = (arr: number[]) => [...new Set(arr.map((v) => Math.round(v * 100) / 100))].sort((a, b) => a - b);

/**
 * Una lámina del paquete como dibujo suelto en el espacio modelo (metros 1:1):
 * sus primitivas en las capas de disciplina, con marco y rótulo "código · título".
 * Devuelve el ancho y alto ocupados.
 */
function drawSheet(d: CadBuilder, code: string, title: string, prims: Prim[], ox: number, topY: number): { w: number; h: number } {
  const b = primsBounds(prims);
  if (!isFinite(b.maxX) || !prims.length) return { w: 0, h: 0 };
  // Cada lámina se compuso para papel con su propia escala, y a escala real
  // quedan tamaños disparatados (el índice medía 10×46 m y los despieces 2 m:
  // el texto era ilegible al ver la lámina). Se lleva a un tamaño comparable y
  // el rótulo declara la representación — los textos y cotas no cambian.
  const dim = Math.max(b.maxX - b.minX, b.maxY - b.minY);
  const k = dim > 26 ? 26 / dim : dim < 10 ? 10 / dim : 1;
  const X = (t: number) => ox + (t - b.minX) * k, Y = (t: number) => topY - (b.maxY - t) * k;
  const K = (v: number) => v * k;
  for (const p of prims) {
    // Regla del archivo: en A-MUROS solo muros CORTADOS (polilínea cerrada +
    // poché). Las líneas de muro que traen las láminas (cortes, detalles,
    // acabados) son trazo de corte y van en A-CORTE.
    const layer = p.l === "MUROS" && p.t !== "F" ? "A-CORTE" : cadLayerName(p.l);
    if (p.t === "L") d.line(layer, X(p.x1), Y(p.y1), X(p.x2), Y(p.y2), { dash: p.dash, lw: p.thin ? 13 : undefined });
    else if (p.t === "T") d.text(layer, X(p.x), Y(p.y), Math.max(K(p.h), 0.16), p.s, { r: p.r });
    else if (p.t === "C") d.circle(layer, X(p.x), Y(p.y), K(p.r));
    else if (p.t === "H") d.rect(layer, X(p.x), Y(p.y + p.h), X(p.x + p.w), Y(p.y));
    else {
      const x0 = X(p.x), x1 = X(p.x + p.w), yTop = Y(p.y + p.h), yBot = Y(p.y);
      // lo cortado (muro, columna, zapata) = contorno + achurado gris; nunca un bloque negro
      const poche = p.l === "MUROS" || p.l === "CORTE" || Math.min(p.w, p.h) >= 0.15;
      if (poche) { d.rect(layer === "A-CORTE" ? "A-CORTE" : layer, x0, yBot, x1, yTop); d.hatch("A-POCHE", x0, yBot, x1, yTop); }
      else d.solid(layer, x0, yBot, x1, yTop);
    }
  }
  const w = (b.maxX - b.minX) * k, h = (b.maxY - b.minY) * k, m = 0.8; // aire del marco
  d.rect("A-ROTULO", ox - m, topY - h - m, ox + w + m, topY + m + 1.6);
  // el rótulo se corta para no pisar a la lámina vecina
  const short = title.length > 44 ? title.slice(0, 43).replace(/\s+\S*$/, "") + "…" : title;
  d.text("A-ROTULO", ox - m + 0.3, topY + m + 0.75, 0.5, `LÁMINA ${code} · ${short}`);
  // la geometría puede ir ampliada o reducida para que se lea: se declara en el rótulo
  if (Math.abs(k - 1) > 0.01) d.text("A-ROTULO", ox - m + 0.3, topY + m + 0.1, 0.4, k > 1 ? `REPRES. ${k.toFixed(1)}:1 — dibujo ampliado, medir por las cotas` : `REPRES. 1:${(1 / k).toFixed(1)} — dibujo reducido, medir por las cotas`);
  return { w: w + 2 * m, h: h + 2 * m + 1.6 };
}

/** PLANTA ARQUITECTÓNICA de un nivel, en metros, con su origen en (ox, oy). */
function drawPlan(d: CadBuilder, plan: FloorPlan, level: number, ox: number, oy: number) {
  const { width: W, depth: D } = plan.outline;
  const X = (v: number) => ox + v, Y = (v: number) => oy + v;
  const prims = plantaPrimitives(plan, level, { den: 75 }).slice(0, -1); // el último es el rótulo de lámina: aquí va otro
  const isCad = (l: string) => `A-${l}`;
  for (const p of prims) {
    // Lo que el archivo de CAD reconstruye con entidades propias:
    // contornos de espacio (doblan los muros), cotas (DIMENSION) y ejes.
    if (p.l === "EJES" || p.l === "COTAS") continue;
    if (p.l === "MUROS" && p.t === "H") continue;
    if (p.l === "PUERTAS" && p.t === "L" && p.dash) continue; // la cuerda discontinua → ARCO
    if (p.t === "L") d.line(isCad(p.l), X(p.x1), Y(p.y1), X(p.x2), Y(p.y2), { dash: p.dash });
    else if (p.t === "T") d.text(isCad(p.l), X(p.x), Y(p.y), p.h, p.s, { r: p.r });
    else if (p.t === "C") d.circle(isCad(p.l), X(p.x), Y(p.y), p.r);
    else if (p.t === "H") d.polyline(isCad(p.l), [[X(p.x), Y(p.y)], [X(p.x + p.w), Y(p.y)], [X(p.x + p.w), Y(p.y + p.h)], [X(p.x), Y(p.y + p.h)]]);
    else if (p.l === "MUROS") { d.rect("A-MUROS", X(p.x), Y(p.y), X(p.x + p.w), Y(p.y + p.h)); d.hatch("A-POCHE", X(p.x), Y(p.y), X(p.x + p.w), Y(p.y + p.h)); }
    else d.solid(isCad(p.l), X(p.x), Y(p.y), X(p.x + p.w), Y(p.y + p.h));
  }
  // Puertas: vano + hoja (ya dibujados) + ARCO de giro real
  for (const dr of plan.doors) {
    if (dr.level !== level) continue;
    const isY = dr.axis === "y", sd = dr.swingDir ?? 1, half = dr.width / 2;
    const o1: [number, number] = isY ? [dr.x, dr.y - half] : [dr.x - half, dr.y];
    const o2: [number, number] = isY ? [dr.x, dr.y + half] : [dr.x + half, dr.y];
    const hg = dr.hinge === "left" ? o1 : o2;
    const tip: [number, number] = isY ? [hg[0] + dr.width * sd, hg[1]] : [hg[0], hg[1] + dr.width * sd];
    d.arc("A-PUERTAS", X(hg[0]), Y(hg[1]), dr.width, (Math.atan2(o2[1] - hg[1], o2[0] - hg[0]) * 180) / Math.PI, (Math.atan2(tip[1] - hg[1], tip[0] - hg[0]) * 180) / Math.PI);
  }
  // Estructura: columnas (rellenas) y cadena de amarre (proyección, discontinua)
  const geo = structureOf(plan);
  for (const n of geo.nodes) {
    d.rect("S-COLUMNAS", X(n.x - geo.colW / 2), Y(n.y - geo.colD / 2), X(n.x + geo.colW / 2), Y(n.y + geo.colD / 2));
    d.hatch("S-COLUMNAS-RELLENO", X(n.x - geo.colW / 2), Y(n.y - geo.colD / 2), X(n.x + geo.colW / 2), Y(n.y + geo.colD / 2));
  }
  const per = chainPerimeter(W, D, geo.te);
  for (const p of per) d.polyline("S-VIGAS", [[X(p.x1), Y(p.y1)], [X(p.x2), Y(p.y2)]], false, { dash: true });
  // Ejes de retícula: burbuja ARRIBA (ejes verticales) y a la IZQUIERDA (horizontales),
  // con la línea de centro desde la burbuja hasta el borde del edificio.
  for (const ax of plan.structure?.axes ?? []) {
    if (ax.orientation === "vertical") {
      d.line("A-EJES", X(ax.at), Y(D + 0.3), X(ax.at), Y(D + 1.45 - BUBBLE_R), { dash: true, lw: 13 });
      d.circle("A-EJES", X(ax.at), Y(D + 1.45), BUBBLE_R);
      d.text("A-EJES", X(ax.at), Y(D + 1.45), 0.18, ax.id, { center: true });
    } else {
      d.line("A-EJES", X(-2.05), Y(ax.at), X(-2.9 + BUBBLE_R), Y(ax.at), { dash: true, lw: 13 });
      d.circle("A-EJES", X(-2.9), Y(ax.at), BUBBLE_R);
      d.text("A-EJES", X(-2.9), Y(ax.at), 0.18, ax.id, { center: true });
    }
  }
  // Cotas (las MISMAS cadenas de la lámina): vanos+jambas, particiones y total
  const rooms = plan.rooms.filter((r) => r.level === level);
  const doorsLvl = plan.doors.filter((x) => x.level === level), winsLvl = plan.windows.filter((x) => x.level === level);
  const jambX: number[] = [];
  for (const x of doorsLvl) if (x.axis !== "y") jambX.push(x.x - x.width / 2, x.x + x.width / 2);
  for (const w of winsLvl) if (w.wall === "sur" || w.wall === "norte") jambX.push(w.x - w.width / 2, w.x + w.width / 2);
  const xsOpen = sortUniq([0, ...rooms.flatMap((r) => [r.x, r.x + r.width]), ...jambX, W].filter((v) => v >= -0.01 && v <= W + 0.01));
  const xsPart = sortUniq([0, ...rooms.flatMap((r) => [r.x, r.x + r.width]), W]);
  const jambY: number[] = [];
  for (const x of doorsLvl) if (x.axis === "y") jambY.push(x.y - x.width / 2, x.y + x.width / 2);
  for (const w of winsLvl) if (w.wall === "este" || w.wall === "oeste") jambY.push(w.x - w.width / 2, w.x + w.width / 2);
  const ysOpen = sortUniq([0, ...rooms.flatMap((r) => [r.y, r.y + r.depth]), ...jambY, D].filter((v) => v >= -0.01 && v <= D + 0.01));
  const ysPart = sortUniq([0, ...rooms.flatMap((r) => [r.y, r.y + r.depth]), D]);
  const chainX = (xs: number[], yBase: number) => { for (let i = 0; i < xs.length - 1; i++) d.dimension(X(xs[i]), Y(0), X(xs[i + 1]), Y(0), Y(yBase)); };
  const chainY = (ys: number[], xBase: number) => { for (let i = 0; i < ys.length - 1; i++) d.dimension(X(0), Y(ys[i]), X(0), Y(ys[i + 1]), X(xBase)); };
  chainX(xsOpen, -0.55);
  chainX(xsPart, -1.2);
  chainX([0, W], -1.85);
  chainY(ysOpen, -0.55);
  chainY(ysPart, -1.2);
  chainY([0, D], -1.85);
  // Instalaciones del nivel
  for (const s of mepSymbols(plan, level)) {
    const l = s.disc === "E" ? "I-ELECTRICO" : "I-HIDRAULICO";
    d.circle(l, X(s.x), Y(s.y), s.r);
    d.text(l, X(s.x), Y(s.y - s.r * 0.3), s.r * 0.8, s.letter, { center: true });
  }
  d.text("A-TEXTOS", X(0), Y(-3.6), 0.35, plan.levels > 1 ? `PLANTA NIVEL ${level + 1}` : "PLANTA ARQUITECTÓNICA");
}

/**
 * El proyecto completo como MODELO 1:1 (metros) por capas: plantas de cada
 * nivel en una fila, cortes y fachadas en la de abajo. Sin láminas de papel.
 */
export function planToDxfCad(plan: FloorPlan): string {
  const d = new CadBuilder();
  const nLevels = typeof plan.levels === "number" && plan.levels > 0 ? plan.levels : 1;
  const { width: W, depth: D } = plan.outline;
  const gap = 7; // aire entre plantas (cotas + ejes ocupan ~3,5 m a cada lado)
  for (let lvl = 0; lvl < nLevels; lvl++) drawPlan(d, plan, lvl, lvl * (W + gap), 0);
  // Segunda fila: cortes A-A', B-B' y las cuatro fachadas, cada uno con su título.
  const views: Array<{ title: string; prims: Prim[] }> = [
    { title: "CORTE A - A'", prims: sectionPrimitives(plan) },
    { title: "CORTE B - B'", prims: sectionPrimitives(plan, { transverse: true }) },
    { title: "FACHADA SUR", prims: facadePrimitives(plan, "sur") },
    { title: "FACHADA NORTE", prims: facadePrimitives(plan, "norte") },
    { title: "FACHADA ESTE", prims: facadePrimitives(plan, "este") },
    { title: "FACHADA OESTE", prims: facadePrimitives(plan, "oeste") },
  ];
  let cx = 0;
  const rowY = -(D + 6); // techo de la fila de cortes/fachadas
  for (const v of views) {
    const b = primsBounds(v.prims);
    if (!isFinite(b.maxX) || b.maxX - b.minX < 0.1) continue;
    const X = (t: number) => cx + (t - b.minX), Y = (t: number) => rowY - (b.maxY - t);
    drawPrims(d, v.prims, X, Y);
    d.text("A-TEXTOS", cx, rowY - (b.maxY - b.minY) - 0.7, 0.35, v.title);
    cx += (b.maxX - b.minX) + 5;
  }
  d.text("A-TEXTOS", 0, rowY + 1.2, 0.5, plan.name.toUpperCase());

  // ── EL PAQUETE COMPLETO: todas las láminas que NO son planta/corte/fachada
  // (esas ya van arriba) como dibujos rotulados, en filas debajo. Índice,
  // cuadro de puertas y ventanas, cubierta, acabados, detalles, memoria
  // estructural, cimentación, estructura por nivel, corte estructural,
  // detalles y DESPIECES, e instalaciones I-01/I-02.
  const drawn = sheetContents(plan).filter((s) => !/^A-01(\.\d+)?$/.test(s.code) && !/^A-0[23]$/.test(s.code));
  const items: Array<{ code: string; title: string; prims: Prim[] }> = [
    ...drawn.map((s) => ({ code: s.code, title: s.title, prims: s.prims })),
    { code: "A-03", title: "CUADRO DE PUERTAS Y VENTANAS", prims: openingSchedulePrimitives(plan) },
  ].filter((it) => it.prims.length > 0);
  // se lee en orden de código: A-00, A-03, A-05… luego S-*, luego I-*
  items.sort((a, b) => a.code.localeCompare(b.code, "es"));
  const rowMax = Math.max(nLevels * (W + gap), 60); // ancho útil de fila
  const gapS = 7;
  let sx = 0, sy = rowY - 16, rowH = 0; // sy = borde SUPERIOR de la fila de láminas
  d.text("A-TEXTOS", 0, sy + 3.2, 0.5, "PAQUETE COMPLETO · LÁMINAS DEL SET");
  for (const it of items) {
    const b = primsBounds(it.prims);
    const w = b.maxX - b.minX + 1.6;
    if (sx > 0 && sx + w > rowMax) { sx = 0; sy -= rowH + gapS; rowH = 0; }
    const { w: dw, h: dh } = drawSheet(d, it.code, it.title, it.prims, sx, sy);
    sx += dw + gapS;
    rowH = Math.max(rowH, dh);
  }
  return d.build();
}
