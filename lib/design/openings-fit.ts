/**
 * 🪟 VENTANAS QUE NO CHOCAN — corrector determinístico de vanos.
 *
 * El paso "adecuar la planta a la estructura" depende de lo que devuelva la
 * IA, y dejaba ventanas encima de puertas, atravesadas por una columna o
 * pegadas a una división. Esto lo arregla con geometría, sin depender de la IA:
 *
 *   por cada ventana, sobre SU muro:
 *     1. suma los obstáculos: columnas que tocan ese muro, puertas del mismo
 *        muro, divisiones que llegan a él y ventanas ya ubicadas;
 *     2. si la ventana choca, la corre a lo largo del muro al hueco libre más
 *        cercano (siempre dentro del espacio), dejando 10 cm de jamba;
 *     3. si no hay hueco al ancho original, la estrecha hasta donde quepa
 *        (mínimo 0.60 m); si tampoco, la deja y la reporta.
 *
 * Se aplica al sanear el plano (sanitizeFloorPlan): corrige lo que venga de la
 * IA y de la librería por igual. Determinista: misma planta, mismo resultado.
 */

import type { FloorPlan, Window } from "./schema";
import { structureOf } from "./geometry";

type PlanLike = Pick<FloorPlan, "outline" | "wallThickness" | "floorToFloor" | "structure" | "rooms" | "doors" | "windows">;

/** tolerancia línea de vano ↔ muro (la misma de plantaPrimitives) */
const TOL = 0.13;
/** jamba mínima entre ventana y columna/puerta/división (m) */
const JAMB = 0.10;
const MIN_W = 0.6;
const r2 = (n: number) => Math.round(n * 100) / 100;

const overlaps = (a0: number, a1: number, b0: number, b1: number) => a0 < b1 && b0 < a1;

type Placed = [horizontal: boolean, line: number, a0: number, a1: number];

/**
 * Hueco libre más cercano para un vano de ancho `wd` centrado en `x`, dentro de
 * [lo, hi] y sin tocar (con jamba) ningún obstáculo. Devuelve null si no cabe.
 */
function place(lo: number, hi: number, x: number, wd: number, blocked: Array<[number, number]>, jamb = JAMB): number | null {
  const fits = (c: number, w: number) => {
    const a0 = c - w / 2, a1 = c + w / 2;
    if (a0 < lo - 1e-6 || a1 > hi + 1e-6) return false;
    return blocked.every(([b0, b1]) => !overlaps(a0 - jamb, a1 + jamb, b0, b1));
  };
  if (fits(x, wd)) return x;
  for (let s = 0.05; s <= hi - lo; s += 0.05) {
    for (const c of [x - s, x + s]) if (fits(r2(c), wd)) return r2(c);
  }
  return null;
}

/** Columnas que tocan un muro y divisiones de espacios que llegan a él, como intervalos a lo largo del muro. */
function wallObstacles(geo: ReturnType<typeof structureOf>, te: number, rooms: PlanLike["rooms"], horizontal: boolean, line: number, lo: number, hi: number): Array<[number, number]> {
  const blocked: Array<[number, number]> = [];
  for (const n of geo.nodes) {
    const onWall = horizontal ? Math.abs(n.y - line) <= (geo.colD + te) / 2 : Math.abs(n.x - line) <= (geo.colW + te) / 2;
    if (onWall) { const c = horizontal ? n.x : n.y; blocked.push([c - (horizontal ? geo.colW : geo.colD) / 2, c + (horizontal ? geo.colW : geo.colD) / 2]); }
  }
  for (const r of rooms) {
    const edges = horizontal ? [r.y, r.y + r.depth] : [r.x, r.x + r.width];
    if (!edges.some((e) => Math.abs(e - line) <= TOL)) continue;
    for (const c of horizontal ? [r.x, r.x + r.width] : [r.y, r.y + r.depth]) {
      if (c > lo + 0.01 && c < hi - 0.01) blocked.push([c - 0.05, c + 0.05]);
    }
  }
  return blocked;
}

const wallOf = (rooms: PlanLike["rooms"], name: string, wall: "sur" | "norte" | "este" | "oeste") => {
  const room = rooms.find((r) => r.name === name);
  if (!room) return null;
  const horizontal = wall === "sur" || wall === "norte";
  return {
    horizontal,
    line: horizontal ? (wall === "norte" ? room.y + room.depth : room.y) : wall === "este" ? room.x + room.width : room.x,
    lo: horizontal ? room.x : room.y,
    hi: horizontal ? room.x + room.width : room.y + room.depth,
  };
};

export type FitReport = { windows: Window[]; doors: PlanLike["doors"]; moved: Array<{ what: string; room: string; from: number; to: number; width: number }> };

/**
 * Corrige la posición de PUERTAS y VENTANAS para que no choquen con columnas,
 * divisiones ni entre sí. Primero las puertas (se corrigen de posición, nunca
 * de ancho); luego las ventanas, que además esquivan las puertas y, si no
 * cabe al ancho original, se estrechan (mínimo 0.60 m).
 */
export function fitWindows(plan: PlanLike): FitReport {
  const geo = structureOf(plan as FloorPlan);
  const te = plan.wallThickness.exterior;
  const levels = Math.max(...plan.rooms.map((r) => r.level), 0);
  const windows: Window[] = [];
  const doors: PlanLike["doors"] = [];
  const moved: FitReport["moved"] = [];

  for (let lvl = 0; lvl <= levels; lvl++) {
    const rooms = plan.rooms.filter((r) => r.level === lvl);
    const placed: Placed[] = [];

    // ── PUERTAS: fuera de columnas y divisiones ──
    for (const d of plan.doors.filter((x) => x.level === lvl)) {
      const horizontal = d.axis === "x";
      const line = horizontal ? d.y : d.x;
      // el vano se mueve dentro del espacio que toca el muro: el que tiene un borde en esa línea
      const onLine = rooms.filter((r) => (horizontal ? [r.y, r.y + r.depth] : [r.x, r.x + r.width]).some((e) => Math.abs(e - line) <= TOL));
      const own = onLine.find((r) => r.name === d.from) ?? onLine.find((r) => r.name === d.to);
      let x = horizontal ? d.x : d.y;
      if (own) {
        const lo = (horizontal ? own.x : own.y) + d.width / 2, hi = (horizontal ? own.x + own.width : own.y + own.depth) - d.width / 2;
        const blocked: Array<[number, number]> = [...wallObstacles(geo, te, rooms, horizontal, line, lo, hi), ...placed.filter((p) => p[0] === horizontal && Math.abs(p[1] - line) <= TOL).map((p): [number, number] => [p[2], p[3]])];
        // una puerta puede ir a ras de la esquina y pegada a la columna que le hace de jamba
        const at = place((horizontal ? own.x : own.y), (horizontal ? own.x + own.width : own.y + own.depth), x, d.width, blocked, 0);
        if (at !== null && Math.abs(at - x) > 0.004) moved.push({ what: "puerta", room: d.from, from: r2(x), to: at, width: d.width });
        if (at !== null) x = at;
      }
      placed.push([horizontal, line, x - d.width / 2, x + d.width / 2]);
      doors.push(horizontal ? { ...d, x } : { ...d, y: x });
    }

    // ── VENTANAS: fuera de columnas, divisiones, puertas y de otras ventanas ──
    for (const w of plan.windows.filter((x) => x.level === lvl)) {
      const wall = wallOf(rooms, w.room, w.wall);
      if (!wall) { windows.push(w); continue; }
      const { horizontal, line, lo: lo0, hi: hi0 } = wall;
      const lo = lo0 + w.width / 2, hi = hi0 - w.width / 2;
      const blocked: Array<[number, number]> = [...wallObstacles(geo, te, rooms, horizontal, line, lo0, hi0), ...placed.filter((p) => p[0] === horizontal && Math.abs(p[1] - line) <= TOL).map((p): [number, number] => [p[2], p[3]])];
      let x = w.x, wd = w.width;
      let at = place(lo, hi, x, wd, blocked);
      if (at === null) {
        // no cabe al ancho original: se estrecha hasta donde quepa
        for (let nw = r2(wd - 0.1); nw >= MIN_W - 1e-9 && at === null; nw = r2(nw - 0.1)) {
          at = place(lo0 + nw / 2, hi0 - nw / 2, x, nw, blocked);
          if (at !== null) wd = nw;
        }
      }
      if (at === null) at = x; // sin hueco: se deja donde está (el plano lo muestra)
      else if (Math.abs(at - x) > 0.004 || Math.abs(wd - w.width) > 0.004) moved.push({ what: "ventana", room: w.room, from: r2(x), to: at, width: wd });
      x = at;
      placed.push([horizontal, line, x - wd / 2, x + wd / 2]);
      windows.push({ ...w, x, width: wd });
    }
  }
  return { windows, doors, moved };
}
