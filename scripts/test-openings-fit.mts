/**
 * Pruebas de VENTANAS QUE NO CHOCAN (lib/design/openings-fit.ts).
 *   npx tsx scripts/test-openings-fit.mts
 */
import assert from "node:assert/strict";
import { ARCHITECTURAL_LIBRARY } from "../lib/design/library";
import { sanitizeFloorPlan, type FloorPlan, type Window } from "../lib/design/schema";
import { structureOf } from "../lib/design/geometry";
import { fitWindows } from "../lib/design/openings-fit";

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log(`  ✓ ${name}`); };
const TOL = 0.13, JAMB = 0.10;
const ov = (a0: number, a1: number, b0: number, b1: number) => a0 < b1 && b0 < a1;

/** Choques de un plano: ventana↔columna, ventana↔puerta, ventana↔ventana (con su jamba). */
function clashes(plan: FloorPlan): string[] {
  const geo = structureOf(plan), te = plan.wallThickness.exterior, bad: string[] = [];
  for (let lvl = 0; lvl < plan.levels; lvl++) {
    const ws = plan.windows.filter((w) => w.level === lvl);
    const roomOf = (w: Window) => plan.rooms.find((r) => r.level === lvl && r.name === w.room)!;
    const lineOf = (w: Window) => { const r = roomOf(w); return w.wall === "norte" ? r.y + r.depth : w.wall === "sur" ? r.y : w.wall === "este" ? r.x + r.width : r.x; };
    for (const w of ws) {
      const h = w.wall === "sur" || w.wall === "norte", line = lineOf(w), a0 = w.x - w.width / 2, a1 = w.x + w.width / 2;
      for (const nd of geo.nodes) {
        const on = h ? Math.abs(nd.y - line) <= (geo.colD + te) / 2 : Math.abs(nd.x - line) <= (geo.colW + te) / 2;
        const c = h ? nd.x : nd.y, half = (h ? geo.colW : geo.colD) / 2;
        if (on && ov(a0 - JAMB, a1 + JAMB, c - half, c + half)) bad.push(`${w.room}/${w.wall} x=${w.x} sobre columna ${c}`);
      }
      for (const d of plan.doors.filter((d) => d.level === lvl)) {
        if (h ? d.axis !== "x" || Math.abs(d.y - line) > TOL : d.axis !== "y" || Math.abs(d.x - line) > TOL) continue;
        const c = h ? d.x : d.y;
        if (ov(a0 - JAMB, a1 + JAMB, c - d.width / 2, c + d.width / 2)) bad.push(`${w.room}/${w.wall} x=${w.x} sobre puerta ${c}`);
      }
      for (const v of ws) {
        if (v === w || (v.wall === "sur" || v.wall === "norte") !== h || Math.abs(lineOf(v) - line) > TOL) continue;
        if (v.x > w.x && ov(a0 - JAMB, a1 + JAMB, v.x - v.width / 2, v.x + v.width / 2)) bad.push(`${w.room} x=${w.x} sobre otra ventana x=${v.x}`);
      }
    }
  }
  return bad;
}
const base = () => sanitizeFloorPlan(ARCHITECTURAL_LIBRARY[0].build());
const put = (plan: FloorPlan, windows: Window[]) => sanitizeFloorPlan({ ...plan, windows });

console.log("\nCASOS · lo que veías en el plano");
ok("una ventana centrada sobre una columna se corre al hueco libre", () => {
  const p = base();
  const col = structureOf(p).nodes.find((nd) => Math.abs(nd.y) < 0.3 && nd.x > 2 && nd.x < p.outline.width - 2)!;
  const room = p.rooms.find((r) => r.level === 0 && Math.abs(r.y) < 0.13 && col.x > r.x + 0.5 && col.x < r.x + r.width - 0.5);
  if (!room) return; // esta casa no tiene columna en mitad de un espacio sur: no aplica
  const q = put(p, p.windows.filter((w) => w.level > 0 || w.room !== room.name || w.wall !== "sur").concat([{ room: room.name, wall: "sur" as const, x: col.x, width: 1.2, sill: 0.9, height: 1.1, level: 0 }]));
  const w = q.windows.find((x) => x.room === room.name && x.wall === "sur")!;
  assert.ok(Math.abs(w.x - col.x) > 0.5, `sigue en x=${w.x} (columna en ${col.x})`);
  assert.equal(w.width, 1.2, "no hace falta estrecharla si hay hueco");
});
ok("una ventana encima de una puerta se corre, sin tocar la puerta", () => {
  const p = base();
  const d = p.doors.find((x) => x.level === 0 && x.axis === "x") ?? p.doors.find((x) => x.level === 0)!;
  const room = p.rooms.find((r) => r.level === 0 && r.name === d.from) ?? p.rooms.find((r) => r.level === 0)!;
  const q = put(p, [{ room: room.name, wall: "sur" as const, x: d.axis === "x" ? d.x : d.x, width: 1.2, sill: 0.9, height: 1.1, level: 0 }]);
  assert.equal(clashes(q).length, 0, clashes(q).join(" | "));
  assert.equal(q.doors.length, p.doors.length, "la puerta no se toca");
});
ok("una ventana más ancha que el hueco se estrecha antes de quedar atravesada", () => {
  const p = base();
  const w0 = p.windows.find((w) => w.level === 0)!;
  const q = put(p, [{ ...w0, width: 3.9 }]);
  const w = q.windows[0];
  assert.equal(clashes(q).length, 0, clashes(q).join(" | "));
  assert.ok(w.width <= 3.9);
});
ok("dos ventanas en el mismo punto del mismo muro no quedan una encima de otra", () => {
  const p = base();
  const w0 = p.windows.filter((w) => w.level === 0 && w.wall === p.windows.find((x) => x.level === 0)!.wall)[0];
  const q = put(p, [w0, { ...w0 }, { ...w0 }]);
  assert.equal(clashes(q).length, 0, clashes(q).join(" | "));
});

/** Plano mínimo a la medida: un espacio de 6×4 con ejes que dejan una columna en mitad del muro sur. */
const box = (winX: number, doorX: number) => sanitizeFloorPlan({
  version: 1, name: "Vanos", units: "m", levels: 1, floorToFloor: 2.5,
  outline: { width: 6, depth: 4 }, wallThickness: { exterior: 0.15, interior: 0.1 },
  rooms: [{ name: "Sala", type: "sala", x: 0, y: 0, width: 6, depth: 4, level: 0 }],
  doors: [{ from: "exterior", to: "Sala", width: 0.9 }],
  windows: [{ room: "Sala", wall: "sur" as const, x: winX, width: 1.2, sill: 0.9, height: 1.1, level: 0 }],
  structure: { system: "mamposteria_confinada", justification: "", axes: [
    { id: "A", orientation: "vertical", at: 0.075 }, { id: "B", orientation: "vertical", at: 3 }, { id: "C", orientation: "vertical", at: 5.925 },
    { id: "1", orientation: "horizontal", at: 0.075 }, { id: "2", orientation: "horizontal", at: 3.925 },
  ] },
});
ok("CASO REAL: la ventana puesta justo sobre la columna del eje B sale de ahí", () => {
  const q = box(3, 4.8);
  const w = q.windows[0];
  assert.ok(Math.abs(w.x - 3) > 0.6, `sigue sobre la columna: x=${w.x}`);
  assert.equal(w.width, 1.2, "hay hueco: no se estrecha");
  assert.equal(clashes(q).length, 0, clashes(q).join(" | "));
});
ok("CASO REAL: la puerta de entrada puesta sobre esa columna se corre y no se estrecha", () => {
  const q = box(1.2, 3);
  const d = q.doors[0];
  assert.ok(Math.abs(d.x - 3) > 0.4, `sigue sobre la columna: x=${d.x}`);
  assert.equal(d.width, 0.9);
  assert.equal(clashes(q).length, 0);
});
ok("ventana y puerta en el mismo tramo de muro quedan separadas", () => {
  const q = box(3, 3);
  const w = q.windows[0], d = q.doors[0];
  const gap = Math.abs(w.x - d.x) - (w.width + d.width) / 2;
  assert.ok(gap >= 0.09, `se pisan: separación ${gap.toFixed(2)} m`);
});

console.log("\nLIBRERÍA · ninguna ventana choca en las casas modelo");
for (const t of ARCHITECTURAL_LIBRARY) {
  ok(`${t.name}: 0 ventanas sobre columnas, puertas o entre sí`, () => {
    const p = sanitizeFloorPlan(t.build());
    const bad = clashes(p);
    for (const b of bad) console.log(`      ✗ ${b}`);
    assert.equal(bad.length, 0);
  });
}
ok("determinista: sanitizar dos veces da la misma planta", () => {
  const a = sanitizeFloorPlan(ARCHITECTURAL_LIBRARY[3].build()), b = sanitizeFloorPlan(ARCHITECTURAL_LIBRARY[3].build());
  assert.deepEqual(a.windows, b.windows);
});
ok("una planta sin problemas no se toca (0 movimientos)", () => {
  const p = sanitizeFloorPlan(ARCHITECTURAL_LIBRARY[0].build());
  const again = fitWindows(p);
  assert.equal(again.moved.length, 0);
});
console.log(`\n${n} pruebas OK`);
