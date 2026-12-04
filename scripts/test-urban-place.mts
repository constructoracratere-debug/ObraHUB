/**
 * Pruebas de DÓNDE CAE CADA CASA de la urbanización (lib/design/urban-place.ts):
 * la lámina U-01 y el visor 3D deben poner cada casa en el mismo sitio y con el
 * mismo giro. (Regresión: el visor giraba al revés y se veía a espejo.)
 *   npx tsx scripts/test-urban-place.mts
 */
import assert from "node:assert/strict";
import * as THREE from "three";
import { placeUnitPoint, unitTransform, type UrbanUnit } from "../lib/design/urban-place";

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log(`  ✓ ${name}`); };
const r = (v: number) => Math.round(v * 1000) / 1000;

/** Lo que hace el visor: pivote en el centro + giro + la casa con origen en su esquina suroeste (z = −y). */
const viewerCorner = (u: UrbanUnit, lx: number, ly: number) => {
  const t = unitTransform(u);
  const pivot = new THREE.Object3D();
  pivot.position.set(t.cx, 0, -t.cy);
  pivot.rotation.y = t.rotY;
  pivot.updateMatrix();
  const m = pivot.matrix.clone().multiply(new THREE.Matrix4().makeTranslation(-u.w / 2, 0, u.d / 2));
  const v = new THREE.Vector3(lx, 0, -ly).applyMatrix4(m);
  return { x: v.x, y: -v.z };
};
const same = (a: { x: number; y: number }, b: { x: number; y: number }) => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 1e-6, `(${r(a.x)}, ${r(a.y)}) ≠ (${r(b.x)}, ${r(b.y)})`);

const LOTS: UrbanUnit[] = [
  { x: 20, y: 30, w: 8, d: 6, rotDeg: 0 },
  { x: 20, y: 30, w: 8, d: 6, rotDeg: 90 },
  { x: 20, y: 30, w: 8, d: 6, rotDeg: 180 },
  { x: 20, y: 30, w: 8, d: 6, rotDeg: 270 },
  { x: 5.5, y: 12.25, w: 7, d: 8, rotDeg: 45 },
];

console.log("\nLÁMINA U-01 = VISOR 3D");
for (const u of LOTS) {
  ok(`giro ${u.rotDeg}°: las 4 esquinas caen en el mismo punto en la lámina y en el visor`, () => {
    for (const [lx, ly] of [[0, 0], [u.w, 0], [u.w, u.d], [0, u.d], [u.w / 2, u.d / 2]]) same(placeUnitPoint(u, lx, ly), viewerCorner(u, lx, ly));
  });
}

console.log("\nSENTIDO DEL GIRO");
ok("sin giro, la casa ocupa exactamente su lote", () => {
  const u = LOTS[0];
  const sw = placeUnitPoint(u, 0, 0), ne = placeUnitPoint(u, u.w, u.d);
  assert.deepEqual([r(sw.x), r(sw.y)], [u.x, u.y]);
  assert.deepEqual([r(ne.x), r(ne.y)], [u.x + u.w, u.y + u.d]);
});
ok("giro antihorario, como en la lámina: a 90° la esquina suroeste pasa al sureste", () => {
  // (antes el visor giraba al revés y la esquina caía en la esquina opuesta: la urbanización se veía a espejo)
  const sw = placeUnitPoint(LOTS[1], 0, 0);
  assert.deepEqual([r(sw.x), r(sw.y)], [27, 29]); // esquina SE del lote
});
ok("a 180° la casa vuelve a ocupar exactamente su lote", () => {
  const u = LOTS[2];
  const sw = placeUnitPoint(u, 0, 0), ne = placeUnitPoint(u, u.w, u.d);
  assert.deepEqual([r(sw.x), r(sw.y)], [u.x + u.w, u.y + u.d]);
  assert.deepEqual([r(ne.x), r(ne.y)], [u.x, u.y]);
});
ok("a 90° el ancho de la casa queda a lo largo del eje y (huella 6×8)", () => {
  const u = LOTS[1];
  const xs = [0, u.w, u.w, 0].map((lx, i) => placeUnitPoint(u, lx, [0, 0, u.d, u.d][i]).x);
  const ys = [0, u.d, u.d, 0].map((ly, i) => placeUnitPoint(u, [0, 0, u.w, u.w][i], ly).y);
  assert.ok(Math.abs(Math.max(...xs) - Math.min(...xs) - u.d) < 1e-6);
  assert.ok(Math.abs(Math.max(...ys) - Math.min(...ys) - u.w) < 1e-6);
});
ok("la rotación no deforma: el ancho de la casa se conserva a 45°", () => {
  const u = LOTS[4];
  const a = placeUnitPoint(u, 0, 0), b = placeUnitPoint(u, u.w, 0);
  assert.ok(Math.abs(Math.hypot(b.x - a.x, b.y - a.y) - u.w) < 1e-9);
});
ok("la entrada (muro sur) queda del lado sur de la casa girada", () => {
  const u = LOTS[0];
  const f = placeUnitPoint(u, u.w / 2, -0.08);
  assert.ok(Math.abs(f.y - (u.y - 0.08)) < 1e-9 && Math.abs(f.x - (u.x + u.w / 2)) < 1e-9);
});
ok("determinista", () => assert.deepEqual(placeUnitPoint(LOTS[4], 3, 2), placeUnitPoint(LOTS[4], 3, 2)));
console.log(`\n${n} pruebas OK`);
