/**
 * Pruebas del prompt de Costos como lista de oficios.
 *   npx tsx scripts/test-prompt-lines.mts
 */
import assert from "node:assert/strict";
import { appendLine, hasLine, removeLine } from "../lib/prompt-lines";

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

console.log(`\n${n} pruebas OK`);
