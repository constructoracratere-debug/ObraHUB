/**
 * Pruebas del RENDER (lib/design/textures3d.ts): texturas, coordenadas, árboles y sol.
 *   npx tsx scripts/test-textures3d.mts
 */
import assert from "node:assert/strict";
import { texKindFor, faceUvs, treeSpots, sunLightFor, TEX_KINDS } from "../lib/design/textures3d";

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log(`  ✓ ${name}`); };
const close = (a: number, b: number, tol = 1e-5) => Math.abs(a - b) <= tol;

console.log("\nTEXTURA · qué material lleva qué dibujo");
ok("ladrillo, teja, madera y loseta por nombre o por rótulo", () => {
  assert.equal(texKindFor("Ladrillo cerámico"), "ladrillo");
  assert.equal(texKindFor("Muro de mampostería E.3"), "ladrillo");
  assert.equal(texKindFor("Teja de barro"), "teja");
  assert.equal(texKindFor("Puerta de madera"), "madera");
  assert.equal(texKindFor("Loseta / porcelanato"), "loseta");
  assert.equal(texKindFor("Piso de madera"), "madera");
});
ok("los muros de pañete van en estuco, la estructura en concreto", () => {
  assert.equal(texKindFor("Pañete estucado blanco cálido"), "estuco");
  assert.equal(texKindFor("Estuco interior blanco marfil"), "estuco");
  assert.equal(texKindFor("Concreto 3000 PSI"), "concreto");
  assert.equal(texKindFor("Losa de concreto"), "concreto");
});
ok("porcelana, tela y metal cada uno con el suyo", () => {
  assert.equal(texKindFor("Porcelana sanitaria"), "porcelana");
  assert.equal(texKindFor("Tela tapiz"), "tela");
  assert.equal(texKindFor("Acero galvanizado"), "metal");
  assert.equal(texKindFor("Metal electrodoméstico"), "metal");
});
ok("vidrio, instalaciones y genérico quedaron en color liso (null)", () => {
  for (const s of ["Vidrio templado 6mm", "MEP eléctrico", "MEP hidrosanitario", "Genérico", "Cobre eléctrico"]) assert.equal(texKindFor(s), null, s);
  assert.equal(texKindFor(""), null); assert.equal(texKindFor(undefined), null);
});
ok("los acentos no mandan: 'losa' con 'pintura' es estuco, 'mueble de madera' es madera", () => {
  assert.equal(texKindFor("Mueble de madera"), "madera");
  assert.equal(texKindFor("Piso pulido"), "loseta");
});
ok("hay nueve texturas y todas se piden por su clave", () => { assert.equal(TEX_KINDS.length, 9); assert.equal(new Set(TEX_KINDS).size, 9); });

console.log("\nCOORDENADAS · en metros reales");
/** Un cuadro en el plano indicado, de `w` × `h` metros, con su normal hacia +axis. */
const quad = (axis: "x" | "y" | "z", w: number, h: number, tilt = 0) => {
  const p: number[] = [], idx: number[] = [];
  const put = (u: number, v: number) => {
    // (u, v) sobre la cara; si hay inclinación, la cara gira alrededor del eje u
    const a = u, b = v * Math.cos(tilt), c = v * Math.sin(tilt);
    if (axis === "z") p.push(a, b, c); else if (axis === "y") p.push(a, c, b); else p.push(c, a, b);
  };
  put(0, 0); put(w, 0); put(w, h); put(0, h);
  idx.push(0, 1, 2, 0, 2, 3);
  return { p, idx };
};
ok("una cara de muro (plano x·y) toma sus metros como coordenadas", () => {
  const q = quad("z", 4, 3);
  const uv = faceUvs(q.p, q.idx);
  assert.ok(close(uv[0], 0) && close(uv[1], 0)); assert.ok(close(uv[2], 4) && close(uv[3], 0));
  assert.ok(close(uv[4], 4) && close(uv[5], 3)); assert.ok(close(uv[6], 0) && close(uv[7], 3));
});
ok("un piso (plano x·z) usa x y z", () => {
  const q = quad("y", 6, 5);
  const uv = faceUvs(q.p, q.idx);
  assert.ok(close(uv[4], 6) && close(uv[5], 5), `${uv[4]},${uv[5]}`);
});
ok("una fachada lateral (plano z·y) usa z y y", () => {
  // en el eje x el cuadro arma w sobre "y" y h sobre "z": 3 m de alto, 2 m de largo
  const q = quad("x", 3, 2);
  const uv = faceUvs(q.p, q.idx);
  assert.ok(close(uv[4], 2) && close(uv[5], 3), `${uv[4]},${uv[5]}`);
});
ok("un techo inclinado 30° no estira el dibujo (la cara mide lo que mide)", () => {
  const t = (30 * Math.PI) / 180, q = quad("z", 4, 2, t);
  const uv = faceUvs(q.p, q.idx);
  // los vértices están cerca uno de otro en el eje comprimido, pero la coordenada recupera los 2 m de faldón
  assert.ok(close(uv[4], 4) && close(uv[5], 2), `${uv[4]},${uv[5]}`);
});
ok("la normal al revés da las mismas coordenadas", () => {
  const q = quad("z", 4, 3);
  const r = faceUvs(q.p, [0, 2, 1, 0, 3, 2]);
  assert.ok(close(r[4], 4) && close(r[5], 3));
});
ok("ninguna coordenada queda NaN en una malla de verdad (muro con dos caras)", () => {
  const q = quad("z", 4, 3), q2 = quad("y", 4, 3);
  const p = [...q.p, ...q2.p], idx = [...q.idx, ...q.idx.map((i) => i + 4)];
  const uv = faceUvs(p, idx);
  assert.equal(uv.length, (p.length / 3) * 2);
  for (const v of uv) assert.ok(Number.isFinite(v));
});
ok("una malla vacía devuelve vacío sin reventar", () => { assert.equal(faceUvs([], []).length, 0); });

console.log("\nÁRBOLES · nunca encima del edificio");
const lot = { min: { x: 0, y: -1, z: 0 }, max: { x: 10, y: 6, z: 8 } };
ok("los árboles quedan a 4 m o más del recuadro del edificio", () => {
  for (const t of treeSpots(lot, 60)) {
    const inside = t.x > lot.min.x - 4 && t.x < lot.max.x + 4 && t.z > lot.min.z - 4 && t.z < lot.max.z + 4;
    assert.ok(!inside, JSON.stringify(t));
  }
});
ok("la franja de acceso por el sur queda libre", () => {
  for (const t of treeSpots(lot, 60)) {
    const onApron = t.z < lot.min.z && t.z > lot.min.z - 8 && t.x > lot.min.x - 2 && t.x < lot.max.x + 2;
    assert.ok(!onApron, JSON.stringify(t));
  }
});
ok("el mismo edificio da siempre los mismos árboles (determinista)", () => { assert.deepEqual(treeSpots(lot, 60), treeSpots(lot, 60)); });
ok("pide como máximo los que caben, y no más de los pedidos", () => { assert.equal(treeSpots(lot, 5).length, 5); assert.ok(treeSpots(lot, 500).length <= 500); assert.equal(treeSpots(lot, 0).length, 0); });
ok("hay árboles a los cuatro lados y con altura de árbol", () => {
  const ts = treeSpots(lot, 200);
  assert.ok(ts.some((t) => t.z > lot.max.z) && ts.some((t) => t.z < lot.min.z) && ts.some((t) => t.x < lot.min.x) && ts.some((t) => t.x > lot.max.x));
  for (const t of ts) assert.ok(t.h >= 3.2 && t.h <= 5 && Number.isFinite(t.x + t.z));
});
ok("un lote grande también recibe árboles en su borde", () => { const big = { min: { x: 0, y: 0, z: 0 }, max: { x: 80, y: 10, z: 60 } }; assert.ok(treeSpots(big, 400).length > 40); });

console.log("\nSOL · luz del render por hora");
ok("de noche no hay sol", () => { assert.equal(sunLightFor(21), null); assert.equal(sunLightFor(4), null); });
ok("el mediodía es más blanco y más fuerte que la tarde", () => {
  const noon = sunLightFor(12)!, eve = sunLightFor(16.5)!;
  assert.ok(noon.intensity > eve.intensity, `${noon.intensity} vs ${eve.intensity}`);
  // cálido = el rojo manda sobre el azul
  const rb = (c: number) => ((c >> 16) & 255) - (c & 255);
  assert.ok(rb(eve.color) > rb(noon.color) && rb(eve.color) > 20, `${eve.color.toString(16)} vs ${noon.color.toString(16)}`);
});
ok("la dirección es la misma del panel Vistas y es unitaria", () => {
  const s = sunLightFor(9)!;
  assert.ok(close(Math.hypot(s.dir.x, s.dir.y, s.dir.z), 1, 1e-9));
  assert.ok(s.dir.x > 0 && s.dir.z < 0, "a las 9 el sol está al sureste");
});
ok("a media mañana el sol entra por arriba (sombra al piso)", () => { const s = sunLightFor(10)!; assert.ok(s.dir.y > 0.7); assert.ok(s.exposure > 0.4 && s.exposure < 0.55); });

console.log(`\n${n} pruebas OK`);
