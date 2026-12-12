/**
 * LEVANTAMIENTO RÁPIDO DE UN ESPACIO (tipo magicplan, sin LiDAR).
 *
 * Se recorre el espacio muro por muro, como se camina la obra: se anota el
 * largo y el alto de cada uno. De esa lista salen el polígono del piso, las
 * áreas reales y el modelo 3D del espacio, listos para el presupuesto.
 * Funciona en cualquier celular: no necesita sensor de profundidad.
 */

export type ScanOpening = { id: string; kind: "puerta" | "ventana"; width: number; height: number };
export type ScanWall = {
  id: string;
  /** Largo del muro en metros (m). */
  length: number;
  /** Alto del muro en metros (m). */
  height: number;
  /** Giro hacia el siguiente muro, en grados: 90 = esquina rectangular, 45 = chaflán, 135 = esquina entrante. */
  turn?: number;
  openings: ScanOpening[];
};
export type RoomScan = { name: string; walls: ScanWall[] };

export type Pt = { x: number; y: number };
export type ScanAreas = {
  floorM2: number;
  ceilingM2: number;
  perimeterM: number;
  /** Área de muro sin descontar vanos. */
  wallGrossM2: number;
  openingsM2: number;
  /** Área de muro a pintar / pañetar / enchapar. */
  wallNetM2: number;
  doors: number;
  windows: number;
  /** Largo del muro que falta para cerrar el espacio (0 si cierra solo). */
  missingWallM: number;
};

const D2R = Math.PI / 180;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Vértices del piso en el orden del recorrido. Empieza en (0,0) mirando al este; cada giro es hacia la izquierda. */
export function scanPolygon(scan: RoomScan): Pt[] {
  const pts: Pt[] = [{ x: 0, y: 0 }];
  let x = 0, y = 0, heading = 0;
  scan.walls.forEach((w, i) => {
    x += Math.cos(heading) * w.length;
    y += Math.sin(heading) * w.length;
    pts.push({ x, y });
    // el giro del último muro no dibuja nada: se toma del cierre
    if (i < scan.walls.length - 1) heading += (w.turn ?? 90) * D2R;
  });
  return pts;
}

/** Distancia del final del último muro al punto de partida. */
export function scanGap(scan: RoomScan): number {
  const p = scanPolygon(scan);
  const last = p[p.length - 1];
  // a la décima de milímetro: el error de coma flotante del coseno no es un hueco real
  return Math.round(Math.hypot(last.x, last.y) * 10000) / 10000;
}

export function scanAreas(scan: RoomScan): ScanAreas {
  const pts = scanPolygon(scan).slice(0, -1); // sin el punto repetido del cierre
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    area += a.x * b.y - b.x * a.y;
  }
  const perimeterRaw = scan.walls.reduce((s, w) => s + w.length, 0);
  const gap = scanGap(scan);
  const missing = pts.length >= 3 && gap >= 0.02 ? gap : 0;
  const wallGross = scan.walls.reduce((s, w) => s + w.length * w.height, 0);
  let openings = 0, doors = 0, windows = 0;
  for (const w of scan.walls) for (const o of w.openings) {
    openings += Math.min(o.width, w.length) * Math.min(o.height, w.height);
    if (o.kind === "puerta") doors++; else windows++;
  }
  return {
    floorM2: r2(Math.abs(area) / 2),
    ceilingM2: r2(Math.abs(area) / 2),
    perimeterM: r2(perimeterRaw + missing),
    wallGrossM2: r2(wallGross),
    openingsM2: r2(openings),
    wallNetM2: r2(Math.max(0, wallGross - openings)),
    doors, windows,
    missingWallM: r2(missing),
  };
}

/** ¿El recorrido forma un espacio cerrado y usable? */
export function scanIsClosed(scan: RoomScan): boolean {
  return scan.walls.length >= 3 && scanAreas(scan).missingWallM <= 0.05;
}

/** Un espacio de ejemplo para empezar (baño típico 2,40 × 1,80 m). */
export function sampleScan(): RoomScan {
  let n = 0;
  const wall = (length: number, height: number, openings: ScanOpening[] = []): ScanWall => ({ id: `w${++n}`, length, height, turn: 90, openings });
  return {
    name: "Baño principal",
    walls: [
      wall(2.4, 2.5, [{ id: "o1", kind: "puerta", width: 0.7, height: 2.1 }]),
      wall(1.8, 2.5, [{ id: "o2", kind: "ventana", width: 0.6, height: 0.6 }]),
      wall(2.4, 2.5),
      wall(1.8, 2.5),
    ],
  };
}

/** Las áreas y conteos del espacio, como renglones para el presupuesto. */
export function scanToBudgetLines(scan: RoomScan): string {
  const a = scanAreas(scan);
  if (scan.walls.length < 3) return "";
  const lines = [
    `${scan.name}: piso ${a.floorM2} m², cielorraso ${a.ceilingM2} m², perímetro ${a.perimeterM} m.`,
    `Muros: ${a.wallGrossM2} m² de área bruta; ${a.openingsM2} m² en vanos (${a.doors} puerta(s), ${a.windows} ventana(s)); ${a.wallNetM2} m² de muro neto a pañetar / pintar / enchapar.`,
    `Medidas del recorrido: ${scan.walls.map((w) => `${w.length} × ${w.height} m`).join(" → ")}.`,
  ];
  if (a.missingWallM > 0) lines.push(`El recorrido no cerró: falta un muro de ${a.missingWallM} m (verifícalo en sitio).`);
  return lines.join("\n");
}

/** Modelo 3D del espacio en OBJ (se abre en el visor BIM, SketchUp, Blender, etc.).
 *  Y es hacia arriba; el piso está en y = 0. Un muro por tramo, más el de cierre si hizo falta. */
export function scanToObj(scan: RoomScan): string {
  const out: string[] = ["# ObraHub · levantamiento rápido", `o ${scan.name.replace(/[^\w\- ]/g, "")}`];
  let n = 0;
  const V = (x: number, y: number, z: number) => { out.push(`v ${x.toFixed(4)} ${y.toFixed(4)} ${z.toFixed(4)}`); return ++n; };
  const F = (...ids: number[]) => out.push(`f ${ids.join(" ")}`);
  const wallFace = (p: Pt, q: Pt, h: number) => {
    const a = V(p.x, 0, p.y), b = V(q.x, 0, q.y), c = V(q.x, h, q.y), d = V(p.x, h, p.y);
    F(a, b, c); F(a, c, d);
  };
  const poly = scanPolygon(scan);
  const ring = poly.slice(0, -1); // vértices del recorrido, sin repetir el inicio
  const gap = scanGap(scan);
  // muro que falta para cerrar (mismo alto que el último)
  const walls: Array<{ p: Pt; q: Pt; h: number }> = scan.walls.map((w, i) => ({ p: poly[i], q: poly[i + 1], h: w.height }));
  if (ring.length >= 3 && gap >= 0.02) walls.push({ p: poly[poly.length - 1], q: poly[0], h: scan.walls[scan.walls.length - 1].height });
  for (const w of walls) wallFace(w.p, w.q, w.h);
  // piso y techo: abanico de triángulos desde el primer vértice del polígono cerrado
  const hMax = Math.max(...scan.walls.map((w) => w.height), 0);
  for (let i = 1; i < ring.length - 1; i++) {
    const tri = [poly[0], poly[i], poly[i + 1]];
    const lo = tri.map((t) => V(t.x, 0, t.y));
    F(lo[0], lo[2], lo[1]);
    const hi = tri.map((t) => V(t.x, hMax, t.y));
    F(hi[0], hi[1], hi[2]);
  }
  return out.join("\n");
}
