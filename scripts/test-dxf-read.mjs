/**
 * Pruebas del LECTOR DE DXF (lib/cad/dxf-read.ts) con archivos de muestra.
 *   node scripts/test-dxf-read.mjs <por-capas.dxf> <lamina.dxf>
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readDxf, hatchBoundaries, cleanMtext, boundsOf } from "../lib/cad/dxf-read.ts";

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log(`  ✓ ${name}`); };
const count = (d, type) => d.figs.filter((f) => f.type === type).length;

// con dos archivos de muestra se prueban encima; sin ellos corre solo lo de abajo (los modelos entran por test-mamposteria-cad)
const [fCad, fSheet] = process.argv.slice(2);
const cad = fCad ? readDxf(readFileSync(fCad, "utf8")) : null;
const sheet = fSheet ? readDxf(readFileSync(fSheet, "utf8")) : null;
if (cad) console.log(`\nPOR CAPAS · ${cad.figs.length} figuras · ${cad.layers.length} capas`);
if (cad) console.log(`  tipos: ${["line", "poly", "circle", "arc", "text", "solid"].map((t) => `${t} ${count(cad, t)}`).join(" · ")}`);

if (cad) ok("leó todas las capas del archivo", () => { assert.ok(cad.layers.length >= 20, String(cad.layers.length)); assert.ok(cad.layers.every((l) => l.name)); });
if (cad) ok("las unidades son metros ($INSUNITS = 6)", () => assert.equal(cad.unitsPerMetre, 1));
if (cad) ok("el texto se lee completo (más de 1000 rótulos)", () => assert.ok(count(cad, "text") > 1000, String(count(cad, "text"))));
if (cad) ok("los textos no vienen vacíos ni con coordenadas inválidas", () => {
  const bad = cad.figs.filter((f) => f.type === "text" && (!f.s.trim() || !Number.isFinite(f.x + f.y + f.h) || f.h <= 0));
  assert.equal(bad.length, 0, `${bad.length} textos malos: ${JSON.stringify(bad[0])}`);
});
if (cad) ok("el achurado de los muros viene relleno", () => assert.ok(count(cad, "solid") > 100, String(count(cad, "solid"))));
if (cad) ok("las cotas de sus bloques se expandieron en líneas", () => { const b = boundsOf(cad.figs); assert.ok(b && b.maxX - b.minX > 50 && b.maxY - b.minY > 50, JSON.stringify(b)); });
if (cad) ok("ninguna figura quedó con coordenadas NaN", () => {
  const bad = cad.figs.filter((f) => [f.x1, f.y1, f.x2, f.y2, f.cx, f.cy, f.x, f.y, f.r, f.h].some((v) => Number.isNaN(v)) || (f.pts && f.pts.some((p) => Number.isNaN(p[0] + p[1]))));
  assert.equal(bad.length, 0, `${bad.length}: ${JSON.stringify(bad[0])}`);
});
if (cad) ok("los tipos de línea del archivo están en la tabla", () => { for (const k of ["CONTINUOUS", "DASHED", "CENTER"]) assert.ok(cad.linetypes.has(k), k); });
if (cad) ok("los rótulos de ambiente llegan íntegros (UTF-8, acentos y m²)", () => assert.ok(cad.figs.some((f) => f.type === "text" && f.s === "SALA-COMEDOR") && cad.figs.some((f) => f.type === "text" && f.s.startsWith("28.0 m²")), cad.figs.filter((f) => f.type === "text").slice(0, 5).map((f) => f.s).join(" | ")));
  void readDxf; void boundsOf;

if (sheet) console.log(`\nLÁMINA DE PAPEL · ${sheet.figs.length} figuras`);
if (sheet) ok("una lámina suelta trae líneas, texto y círculos", () => { assert.ok(count(sheet, "line") > 200); assert.ok(count(sheet, "text") > 50); assert.ok(count(sheet, "circle") > 5); });

console.log("\nUNIDADES Y TEXTO");
const units = (u) => readDxf(`0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n${u}\n0\nENDSEC\n0\nEOF\n`);
ok("sin $INSUNITS se asume metro", () => assert.equal(readDxf("0\nEOF\n").unitsPerMetre, 1));
ok("milímetros y centímetros se convierten", () => { assert.equal(units(4).unitsPerMetre, 1000); assert.equal(units(2).unitsPerMetre, 100); });
ok("MTEXT: saltos, fuente y símbolos", () => assert.equal(cleanMtext("{\\fArial|b0;Sala}\\PComedor 3x3\\P%%c 4 %%d"), "Sala\nComedor 3x3\nØ 4 °"));

console.log("\nACHURADOS");
const square = [[10, 0], [20, 0], [10, 1], [20, 1], [10, 2], [20, 2], [10, 3], [20, 3]];
const squareTxt = square.map(([c, v]) => c + "\n" + v + "\n").join("");
ok("contorno de polilínea cerrada", () => assert.deepEqual(hatchBoundaries([[2, "SOLID"], [70, "1"], [91, "1"], [92, "3"], [72, "0"], [73, "1"], [93, "4"], ...square, [97, "0"]]), [[[0, 0], [1, 1], [2, 2], [3, 3]]]));
ok("contorno por aristas de línea", () => {
  const raw = [[91, "1"], [92, "0"], [93, "4"], [72, "1"], [10, "0"], [20, "0"], [11, "5"], [21, "0"], [72, "1"], [10, "5"], [20, "0"], [11, "5"], [21, "4"], [72, "1"], [10, "5"], [20, "4"], [11, "0"], [21, "4"], [72, "1"], [10, "0"], [20, "4"], [11, "0"], [21, "0"], [97, "0"]];
  assert.deepEqual(hatchBoundaries(raw), [[[0, 0], [5, 0], [5, 4], [0, 4], [0, 0]]]);
});
ok("arco de una ventana (arista circular) queda interpelado", () => {
  const raw = [[91, "1"], [92, "0"], [93, "1"], [72, "2"], [10, "0"], [20, "0"], [40, "1"], [50, "0"], [51, "90"], [73, "1"], [97, "0"]];
  const b = hatchBoundaries(raw)[0];
  assert.ok(b.length > 5); assert.ok(Math.abs(b.at(-1)[0] - 0) < 1e-6 && Math.abs(b.at(-1)[1] - 1) < 1e-6);
});
ok("achurado de trama (no sólido) entra como contorno, no como relleno", () => {
  const d = readDxf(`0\nSECTION\n2\nENTITIES\n0\nHATCH\n8\nA-MURO\n2\nANSI31\n70\n0\n91\n1\n92\n3\n72\n0\n73\n1\n93\n4\n${squareTxt}97\n0\n0\nENDSEC\n0\nEOF\n`);
  assert.equal(count(d, "solid"), 0); assert.equal(d.figs[0].type, "poly"); assert.equal(d.figs[0].closed, true);
});

console.log("\nBLOQUES");
const blocks = `0\nSECTION\n2\nBLOCKS\n0\nBLOCK\n2\nVENTANA\n10\n0\n20\n0\n0\nLINE\n8\n0\n10\n-1\n20\n0\n11\n1\n21\n0\n0\nLINE\n8\n0\n62\n5\n10\n-1\n20\n0\n11\n1\n21\n0\n0\nENDBLK\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n0\nINSERT\n8\nA-VENTANA\n2\nVENTANA\n10\n10\n20\n20\n41\n2\n42\n2\n50\n90\n0\nINSERT\n8\nA-VENTANA\n2\nVENTANA\n10\n0\n20\n0\n70\n2\n71\n1\n44\n5\n45\n0\n0\nENDSEC\n0\nEOF\n`;
const bl = readDxf(blocks);
ok("un INSERT girado y escalado ubica sus líneas", () => {
  const l = bl.figs[0]; assert.ok(Math.abs(l.x1 - 10) < 1e-9 && Math.abs(l.y1 - 18) < 1e-9, JSON.stringify(l)); assert.ok(Math.abs(l.x2 - 10) < 1e-9 && Math.abs(l.y2 - 22) < 1e-9);
  assert.equal(l.layer, "A-VENTANA", "la capa 0 del bloque hereda la del insert");
});
ok("la línea con color propio lo conserva dentro del bloque", () => assert.equal(bl.figs[1].color, 5));
ok("la línea sin color propio sigue por capa (256)", () => assert.equal(bl.figs[2].color, 256));
ok("arreglos de columnas: cada copia en su sitio", () => { assert.equal(bl.figs.length, 6); assert.equal(bl.figs[2].x1, -1); assert.equal(bl.figs[4].x1, 4); assert.equal(bl.figs[4].y1, 0); });
ok("un INSERT de un bloque que no existe se ignora sin reventar", () => {
  const d = readDxf(blocks.replace("0\nENDSEC\n0\nSECTION\n2\nENTITIES", "0\nINSERT\n2\nFALTA\n0\nENDSEC\n0\nSECTION\n2\nENTITIES"));
  assert.equal(d.figs.length, 6);
});
ok("bloques que se insertan a sí mismos no cuelgan (profundidad máxima)", () => {
  const d = readDxf(`0\nSECTION\n2\nBLOCKS\n0\nBLOCK\n2\nA\n0\nINSERT\n2\nA\n0\nENDBLK\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n0\nINSERT\n2\nA\n0\nENDSEC\n0\nEOF\n`);
  assert.equal(d.figs.length, 0);
});

console.log("\nFIGURAS SUELTAS");
const ent = (body) => readDxf(`0\nSECTION\n2\nENTITIES\n${body}0\nENDSEC\n0\nEOF\n`);
ok("POLYLINE clásica con vértices y bulge", () => {
  const d = ent("0\nPOLYLINE\n8\nA\n70\n1\n0\nVERTEX\n10\n0\n20\n0\n42\n1\n0\nVERTEX\n10\n4\n20\n0\n42\n1\n0\nVERTEX\n10\n4\n20\n4\n0\nSEQEND\n");
  const p = d.figs[0]; assert.equal(p.type, "poly"); assert.equal(p.closed, true); assert.equal(p.layer, "A"); assert.ok(p.pts.length > 6);
  // de (0,0) a (4,0) con bulge 1: media circunferencia de radio 2 que pasa por (2,-2)
  assert.ok(p.pts.some((q) => Math.hypot(q[0] - 2, q[1] + 2) < 0.05), JSON.stringify(p.pts.slice(0, 4)));
});
ok("LWPOLYLINE con bulge", () => { const d = ent("0\nLWPOLYLINE\n8\nA\n90\n2\n70\n0\n10\n0\n20\n0\n42\n1\n10\n4\n20\n0\n"); assert.ok(d.figs[0].pts.length > 4); });
ok("ARC en el sentido correcto", () => { const d = ent("0\nARC\n8\nA\n10\n0\n20\n0\n40\n2\n50\n0\n51\n90\n"); assert.equal(d.figs[0].a1 - d.figs[0].a0, 90); assert.equal(d.figs[0].r, 2); });
ok("SOLID con sus cuatro esquinas", () => { const d = ent("0\nSOLID\n8\nA\n10\n0\n20\n0\n11\n1\n21\n0\n12\n1\n22\n1\n13\n0\n23\n1\n"); assert.deepEqual(d.figs[0].pts, [[0, 0], [1, 0], [0, 1], [1, 1]]); });
ok("texto girado conserva su ángulo en radianes", () => { const d = ent("0\nTEXT\n8\nA\n10\n0\n20\n0\n40\n0.2\n1\nNorte\n50\n90\n"); assert.equal(d.figs[0].s, "Norte"); assert.ok(Math.abs(d.figs[0].rot - Math.PI / 2) < 1e-9); });
ok("texto centrado usa el punto de alineación", () => { const d = ent("0\nTEXT\n8\nA\n10\n1\n20\n1\n40\n0.2\n1\nEje A\n72\n1\n73\n2\n11\n5\n21\n5\n"); assert.equal(d.figs[0].x, 5); assert.equal(d.figs[0].halign, 1); });
ok("MTEXT de varias líneas, cada una en su renglón", () => { const d = ent("0\nMTEXT\n8\nA\n10\n0\n20\n0\n40\n0.5\n71\n1\n1\nUno\\P Dos\n"); assert.equal(d.figs.length, 2); assert.equal(d.figs[1].s, " Dos"); assert.ok(d.figs[1].y < d.figs[0].y); });
ok("capas apagadas y congeladas se reconocen", () => {
  const d = readDxf(`0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nLTYPE\n0\nLTYPE\n2\nCONTINUOUS\n49\n1\n0\nENDTAB\n0\nTABLE\n2\nLAYER\n0\nLAYER\n2\nA\n62\n-3\n70\n1\n6\nDASHED\n0\nENDTAB\n0\nENDSEC\n0\nEOF\n`);
  assert.equal(d.layers[0].off, true); assert.equal(d.layers[0].color, 3); assert.equal(d.layers[0].frozen, true); assert.equal(d.layers[0].linetype, "DASHED");
});
ok("archivo truncado no revienta", () => { assert.ok(Array.isArray(readDxf("0\nSECTION\n2\nENTITIES\n0\nLINE\n8\nA\n10\n").figs)); assert.equal(boundsOf([]), null); });

console.log(`\n${n} pruebas OK`);
