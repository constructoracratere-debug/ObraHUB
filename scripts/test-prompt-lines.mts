/**
 * Pruebas del prompt de Costos como lista de oficios.
 *   npx tsx scripts/test-prompt-lines.mts
 */
import assert from "node:assert/strict";
import { appendLine, hasLine, removeLine, appendSection, removeSection, hasSection } from "../lib/prompt-lines";

const A = "Fabricación e instalación de cocina integral en RH 18 mm.";
const B = "Remodelación integral de baño y cocina.";
let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log(`  ✓ ${name}`); };

ok("el primer oficio va solo", () => assert.equal(appendLine("", A), A));
ok("el segundo oficio va DEBAJO del primero", () => {
  const p = appendLine(appendLine("", A), B);
  assert.ok(p.indexOf(A) < p.indexOf(B));
  assert.equal(p, `${A}\n\n${B}`);
});
ok("elegir el mismo oficio dos veces no lo repite", () => assert.equal(appendLine(appendLine("", A), A), A));
ok("respeta lo que el usuario escribió a mano, antes y después", () => {
  const p = appendLine(`Casa de 3 alcobas en Chía.\n${A}`, B);
  assert.ok(p.startsWith("Casa de 3 alcobas en Chía."));
  assert.ok(p.indexOf(A) < p.indexOf(B));
});
ok("quitar un oficio deja los demás en su orden", () => {
  const C = "Pintura vinílica en muros.";
  const p = removeLine(appendLine(appendLine(appendLine("", A), B), C), B);
  assert.equal(p, `${A}\n\n${C}`);
  assert.equal(hasLine(p, B), false);
});
ok("quitar el último deja el prompt vacío", () => assert.equal(removeLine(A, A), ""));
ok("líneas vacías y espacios no estorban", () => {
  assert.equal(hasLine(`  ${A}  `, A), true);
  assert.equal(appendLine("  \n ", A), A);
  assert.equal(removeLine(`\n${A}\n\n`, A), "");
});

// Los pasos se suman: la captura en sitio no pisa al oficio elegido antes.
const OFICIO = A;
const VIDEO = "Baño 2.4 × 1.8 m. Demoler enchape, impermeabilizar, enchapar piso y muro.";
const PLANO = "Plano A-01: 3 alcobas, 2 baños, 86 m² de construcción.";
ok("la captura en sitio va DEBAJO del oficio y no lo borra", () => {
  const p = appendSection(appendLine("", OFICIO), "video", VIDEO);
  assert.ok(hasLine(p, OFICIO));
  assert.ok(p.indexOf(OFICIO) < p.indexOf(VIDEO));
});
ok("el plano se suma a lo que ya había (oficio + captura)", () => {
  const p = appendSection(appendSection(appendLine("", OFICIO), "video", VIDEO), "plano", PLANO);
  for (const l of [OFICIO, VIDEO, PLANO]) assert.ok(p.includes(l), l);
});
ok("repetir la captura en sitio cambia solo su bloque", () => {
  const p = appendSection(appendSection(appendLine("", OFICIO), "video", VIDEO), "plano", PLANO);
  const q = appendSection(p, "video", "Cocina 3.0 × 2.6 m. Mesón nuevo.");
  assert.ok(!q.includes(VIDEO));
  assert.ok(q.includes(OFICIO) && q.includes(PLANO));
  assert.ok(q.indexOf(OFICIO) < q.indexOf("Cocina 3.0") && q.indexOf("Cocina 3.0") < q.indexOf(PLANO));
});
ok("lo que el usuario escribió a mano sobrevive antes y después de los bloques", () => {
  const p = appendSection(appendSection(`Cliente: doña Marta, Chía.\n${OFICIO}`, "video", VIDEO), "plano", PLANO);
  assert.ok(p.startsWith("Cliente: doña Marta, Chía."));
  assert.ok(p.trimEnd().endsWith("■ fin"));
});
ok("quitar un bloque deja el resto intacto y sin huecos", () => {
  const p = appendSection(appendSection(appendLine("", OFICIO), "video", VIDEO), "plano", PLANO);
  const q = removeSection(p, "video");
  assert.equal(hasSection(q, "video"), false);
  assert.ok(hasSection(q, "plano"));
  assert.ok(!q.includes("■ Captura"));
  assert.ok(!/\n\n\n/.test(q) && !q.startsWith("\n") && !q.endsWith("\n"));
});
ok("un bloque de varias líneas (con renglones vacíos) se conserva entero", () => {
  const multi = "Línea 1.\n\nLínea 2.";
  const p = appendSection("", "measures", multi);
  assert.ok(p.includes("Línea 1.\n\nLínea 2."));
  assert.equal(hasSection(p, "measures"), true);
  assert.equal(removeSection(p, "measures"), "");
});
ok("un cuerpo vacío no agrega bloque", () => assert.equal(appendSection(OFICIO, "video", "  "), OFICIO));

console.log(`\n${n} pruebas OK`);
