/**
 * Pruebas del LEVANTAMIENTO RÁPIDO (lib/design/room-scan.ts).
 *   npx tsx scripts/test-room-scan.mts
 */
import assert from "node:assert/strict";
import { scanPolygon, scanAreas, scanGap, scanIsClosed, scanToBudgetLines, scanToObj, sampleScan, type RoomScan } from "../lib/design/room-scan";

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log(`  ✓ ${name}`); };
const close = (a: number, b: number, tol = 0.005) => Math.abs(a - b) <= tol;
const room = (lengths: number[], height = 2.5, turns?: number[]): RoomScan => ({
  name: "Prueba",
  walls: lengths.map((length, i) => ({ id: `w${i}`, length, height, turn: turns?.[i], openings: [] })),
});

console.log("\nRECORRIDO · muro por muro");
ok("un rectángulo 4 × 3 cierra exactamente en el punto de partida", () => {
  const p = scanPolygon(room([4, 3, 4, 3]));
  // (|| 0 quita el "-0" que deja el coseno al volver al origen)
  assert.deepEqual(p.map((q) => [Math.round(q.x * 1e6) || 0, Math.round(q.y * 1e6) || 0]), [[0, 0], [4000000, 0], [4000000, 3000000], [0, 3000000], [0, 0]]);
  assert.equal(scanGap(room([4, 3, 4, 3])), 0);
  assert.equal(scanIsClosed(room([4, 3, 4, 3])), true);
});
ok("las áreas del rectángulo son las de siempre", () => {
  const a = scanAreas(room([4, 3, 4, 3], 2.5));
  assert.equal(a.floorM2, 12); assert.equal(a.ceilingM2, 12); assert.equal(a.perimeterM, 14);
  assert.equal(a.wallGrossM2, 35); assert.equal(a.wallNetM2, 35); assert.equal(a.missingWallM, 0);
});
ok("una esquina entrante forma una L y el área es la de la L", () => {
  // L de 6 × 4 con un hueco de 3 × 2: (0,0) → (6,0) → (6,4) → (3,4) → (3,2) → (0,2) → cierre (una esquina gira a la derecha)
  const a = scanAreas(room([6, 4, 3, 2, 3, 2], 2.5, [90, 90, 90, -90, 90]));
  assert.equal(a.floorM2, 18); assert.equal(a.perimeterM, 20); assert.equal(a.missingWallM, 0);
  // chaflán de 45°: rectángulo 4 × 3 con la esquina recortada 1 m (área 12 − 0,5)
  const b = scanAreas(room([3, Math.SQRT2, 2, 4, 3], 2.5, [45, 45, 90, 90]));
  assert.equal(b.missingWallM, 0); assert.equal(b.floorM2, 11.5);
});
ok("si el recorrido no cierra se dice cuánto muro falta (no se inventa cerrado)", () => {
  const a = scanAreas(room([4, 3, 4, 2.5]));
  assert.equal(a.missingWallM, 0.5);
  assert.equal(scanIsClosed(room([4, 3, 4, 2.5])), false);
  assert.ok(scanToBudgetLines(room([4, 3, 4, 2.5])).includes("falta un muro de 0.5 m"));
});
ok("menos de 5 cm de error de cierre se da por cerrado (tolerancia de obra)", () => {
  assert.equal(scanIsClosed(room([4, 3, 4, 2.97])), true);
});
ok("con menos de tres muros no hay espacio", () => {
  assert.equal(scanIsClosed(room([4, 3])), false);
  assert.equal(scanToBudgetLines(room([4, 3])), "");
});

console.log("\nVANOS · lo que no se pinta");
ok("las puertas y ventanas se descuentan del área de muro", () => {
  const s = sampleScan(); // baño 2,4 × 1,8: puerta 0,7 × 2,1 y ventana 0,6 × 0,6
  const a = scanAreas(s);
  assert.equal(a.floorM2, 4.32); assert.equal(a.perimeterM, 8.4); assert.equal(a.wallGrossM2, 21);
  assert.equal(a.openingsM2, 1.83); assert.equal(a.wallNetM2, 19.17);
  assert.equal(a.doors, 1); assert.equal(a.windows, 1);
});
ok("un vano más grande que su muro no cuenta de más", () => {
  const s: RoomScan = { name: "x", walls: [{ id: "a", length: 1, height: 2.5, openings: [{ id: "o", kind: "ventana", width: 3, height: 3 }] }, { id: "b", length: 2, height: 2.5, openings: [] }, { id: "c", length: 1, height: 2.5, openings: [] }] };
  assert.equal(scanAreas(s).openingsM2, 2.5);
});

console.log("\nPRESUPUESTO Y MODELO 3D");
ok("los renglones del presupuesto traen piso, muro neto y la lista de medidas", () => {
  const t = scanToBudgetLines(sampleScan());
  assert.ok(t.includes("piso 4.32 m²") && t.includes("19.17 m² de muro neto") && t.includes("2.4 × 2.5 m"));
});
ok("el OBJ tiene piso, techo y un muro por tramo, con caras que apuntan a vértices existentes", () => {
  const obj = scanToObj(sampleScan());
  const nv = obj.split("\n").filter((l) => l.startsWith("v ")).length;
  const faces = obj.split("\n").filter((l) => l.startsWith("f ")).map((l) => l.slice(2).split(" ").map(Number));
  // 4 muros × 4 vértices + (2 triángulos de piso + 2 de techo) × 3
  assert.equal(nv, 16 + 12);
  assert.equal(faces.length, 4 * 2 + 4);
  for (const f of faces) { assert.equal(f.length, 3); for (const i of f) assert.ok(i >= 1 && i <= nv); }
  assert.ok(obj.startsWith("# ObraHub"));
});
ok("si faltaba un muro, el OBJ también lo lleva", () => {
  const obj = scanToObj(room([4, 3, 4, 2.5]));
  const faces = obj.split("\n").filter((l) => l.startsWith("f ")).length;
  assert.equal(faces, 5 * 2 + 4);
});
ok("las alturas distintas por muro se respetan en el modelo", () => {
  const obj = scanToObj(room([4, 3, 4, 3], 2.5));
  assert.ok(obj.includes("v 4.0000 2.5000 0.0000"));
});

console.log(`\n${n} pruebas OK`);
