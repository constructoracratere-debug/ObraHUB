/**
 * Pruebas del DXF DE TRABAJO para CAD (modelo 1:1 por capas) — lib/design/cad-dxf.ts.
 * Estructura + validación con ezdxf + render PNG para revisión visual.
 *   node scripts/test-cad-dxf.mjs
 */
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { mkdirSync, writeFileSync } from "node:fs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const tmp = path.join(root, ".tmp-cad-test");
execSync(`npx tsc lib/design/schema.ts lib/design/cad-dxf.ts lib/design/views.ts lib/design/mep.ts lib/design/knowledge.ts lib/design/symbols.ts lib/design/geometry.ts lib/design/materials.ts --outDir "${tmp}" --module commonjs --target es2022 --skipLibCheck --esModuleInterop`, { cwd: root, stdio: "pipe" });
const req = (await import("node:module")).createRequire(import.meta.url);
const { sanitizeFloorPlan } = req(path.join(tmp, "design", "schema.js"));
const { planToDxfCad } = req(path.join(tmp, "design", "cad-dxf.js"));

const plan = sanitizeFloorPlan({
  version: 2, name: "Casa Test CAD", levels: 2, floorToFloor: 2.6,
  outline: { width: 8.5, depth: 7.0 }, wallThickness: { exterior: 0.15, interior: 0.10 },
  site: { city: "Bogotá", department: "Cundinamarca" },
  rooms: [
    { name: "Sala", type: "sala", x: 0.15, y: 0.15, width: 3.6, depth: 3.4, level: 0 },
    { name: "Cocina", type: "cocina", x: 3.85, y: 0.15, width: 4.5, depth: 2.4, level: 0 },
    { name: "Alcoba 1", type: "habitacion", x: 0.15, y: 3.65, width: 3.0, depth: 3.2, level: 0 },
    { name: "Baño 1", type: "bano", x: 3.25, y: 3.65, width: 1.5, depth: 2.0, level: 0 },
    { name: "Alcoba Principal", type: "habitacion_principal", x: 4.85, y: 2.65, width: 3.5, depth: 4.2, level: 0 },
    { name: "Estudio", type: "estudio", x: 0.15, y: 0.15, width: 4, depth: 3.5, level: 1 },
    { name: "Alcoba N2", type: "habitacion", x: 4.3, y: 0.15, width: 4.05, depth: 3.5, level: 1 },
    { name: "Baño N2", type: "bano", x: 0.15, y: 3.8, width: 2.2, depth: 3.0, level: 1 },
    { name: "Sala N2", type: "sala", x: 2.5, y: 3.8, width: 5.85, depth: 3.0, level: 1 },
  ],
  doors: [
    { from: "exterior", to: "Sala", x: 1.9, y: 0.15, width: 0.9, hinge: "left", swing: "in", level: 0 },
    { from: "Sala", to: "Alcoba 1", x: 1.6, y: 3.65, width: 0.75, hinge: "right", swing: "in", level: 0 },
    { from: "Sala", to: "Cocina", x: 3.85, y: 2.2, width: 0.9, hinge: "left", swing: "in", level: 0 },
  ],
  windows: [
    { room: "Sala", wall: "sur", x: 1.9, width: 1.5, sill: 0.9, height: 1.2, level: 0 },
    { room: "Alcoba 1", wall: "oeste", x: 4.5, width: 1.2, sill: 1.0, height: 1.1, level: 0 },
  ],
  structure: { system: "mamposteria_confinada", justification: "x", axes: [
    { id: "A", orientation: "vertical", at: 0.15 }, { id: "B", orientation: "vertical", at: 4.35 }, { id: "C", orientation: "vertical", at: 8.35 },
    { id: "1", orientation: "horizontal", at: 0.15 }, { id: "2", orientation: "horizontal", at: 3.65 }, { id: "3", orientation: "horizontal", at: 6.85 },
  ] },
  electrical: { points: [{ kind: "tablero", room: "Sala", x: 0.5, y: 0.5, level: 0 }, { kind: "iluminacion", room: "Sala", x: 1.95, y: 1.85, level: 0 }] },
  hydro: { points: [{ kind: "sanitario", room: "Baño 1", x: 4.4, y: 5.35, level: 0 }] },
});
const dxf = planToDxfCad(plan);
const out = path.join(tmp, "out"); mkdirSync(out, { recursive: true });
writeFileSync(path.join(out, "cad.dxf"), dxf);
const n = (re) => (dxf.match(re) ?? []).length;
let pass = 0, fail = 0;
const check = (name, cond, extra = "") => { if (cond) { pass++; console.log(`  ✓ ${name}`); } else { fail++; console.log(`  ✗ ${name} ${extra}`); } };

console.log("DXF de CAD — modelo 1:1 por capas");
const tableLayers = [...dxf.matchAll(/0\nLAYER\n2\n([^\n]+)\n/g)].map((m) => m[1]);
const used = new Set([...dxf.matchAll(/0\n(?:LINE|LWPOLYLINE|CIRCLE|ARC|TEXT|SOLID|HATCH|DIMENSION)\n100\nAcDbEntity\n8\n([^\n]+)\n/g)].map((m) => m[1]));
check("ninguna capa vacía en la tabla", tableLayers.every((l) => used.has(l)), tableLayers.filter((l) => !used.has(l)).join(","));
check("toda capa usada está declarada", [...used].every((l) => tableLayers.includes(l)), [...used].filter((l) => !tableLayers.includes(l)).join(","));
check(`capas de disciplina A-/S-/I- (${tableLayers.length})`, ["A-MUROS", "A-POCHE", "A-COTAS", "A-EJES", "A-PUERTAS", "A-VENTANAS", "S-COLUMNAS", "S-VIGAS", "I-ELECTRICO", "I-HIDRAULICO"].every((l) => tableLayers.includes(l)));
check("unidades en METROS (INSUNITS 6)", /\$INSUNITS\n70\n6/.test(dxf));
const walls = n(/0\nLWPOLYLINE\n100\nAcDbEntity\n8\nA-MUROS\n/g), hatchWalls = n(/0\nHATCH\n100\nAcDbEntity\n8\nA-POCHE\n/g);
check(`cada segmento de muro = polilínea cerrada + achurado (${walls} muros, ${hatchWalls} achurados contando zapatas y columnas)`, walls > 20 && hatchWalls >= walls);
check("sin líneas sueltas en la capa de muros", n(/0\nLINE\n100\nAcDbEntity\n8\nA-MUROS\n/g) === 0);
const dims = n(/0\nDIMENSION\n100\nAcDbEntity\n8\nA-COTAS\n/g), blocks = n(/0\nBLOCK\n8\n0\n100\nAcDbBlockBegin\n2\n\*D\d+\n/g);
check(`cotas DIMENSION reales, cada una con su bloque (${dims})`, dims > 30 && dims === blocks && n(/AcDbRotatedDimension/g) === dims);
check("estilo de cota OBRAHUB declarado", /0\nDIMSTYLE\n100\nAcDbSymbolTableRecord\n100\nAcDbDimStyleTableRecord\n2\nOBRAHUB/.test(dxf) && !/3\nStandard/.test(dxf));
const arcs = n(/0\nARC\n100\nAcDbEntity\n8\nA-PUERTAS\n/g);
check(`un arco de giro por puerta (${arcs})`, arcs === plan.doors.length && plan.doors.length === 4);
check("el piso 2 tiene puerta al exterior (acceso al balcón)", plan.doors.some((d) => d.level === 1 && d.axis === "x" && d.y < 0.3 && [d.from, d.to].includes("Exterior")));
check("las líneas de eje no atraviesan el edificio", (() => {
  const lines = [...dxf.matchAll(/0\nLINE\n100\nAcDbEntity\n8\nA-EJES\n(?:6\nCENTER\n)?(?:370\n13\n)?100\nAcDbLine\n10\n([-\d.]+)\n20\n([-\d.]+)\n30\n0.0\n11\n([-\d.]+)\n21\n([-\d.]+)\n31\n0.0\n/g)];
  const PITCH = 8.5 + 7;
  return lines.length >= 6 && lines.every((m) => {
    const x1 = +m[1], y1 = +m[2], x2 = +m[3], y2 = +m[4];
    const ox = Math.round(Math.min(x1, x2) / PITCH) * PITCH;
    const inside = (x, y) => x > ox + 0.01 && x < ox + 8.49 && y > 0.01 && y < 6.99;
    return !inside(x1, y1) && !inside(x2, y2);
  });
})());
check("estructuras por nivel: 2 plantas, columnas y cadenas", n(/\nPLANTA NIVEL 1\n/) === 1 && n(/\nPLANTA NIVEL 2\n/) === 1 && n(/8\nS-COLUMNAS-RELLENO\n/g) >= 10 && n(/8\nS-VIGAS\n/g) >= 8);
// ── EL PAQUETE COMPLETO: cada lámina del set va como dibujo rotulado ──────
const lamina = (code) => n(new RegExp(`\n1\nLÁMINA ${code.replace(".", "\.")} · `));
check("paquete completo: índice, cuadro de vanos, cubierta, acabados y detalles", ["A-00", "A-03", "A-05", "A-06", "A-06.2", "A-07"].every((c) => lamina(c) === 1));
check("paquete estructural completo: memoria, cimentación, estructura por nivel, corte, detalles y DESPIECES", ["S-00", "S-01", "S-02", "S-02.2", "S-03", "S-04", "S-05"].every((c) => lamina(c) === 1));
check("instalaciones: I-01 eléctrica e I-02 hidrosanitaria", ["I-01", "I-02"].every((c) => lamina(c) === 1));
check("los despieces traen su capa S-DESPIECE con contenido", used.has("S-DESPIECE") && used.has("S-CIMENTACION") && used.has("S-ACERO-LONG"));
check("cada lámina rotulada lleva su marco", n(/0\nLWPOLYLINE\n100\nAcDbEntity\n8\nA-ROTULO\n/g) === n(/\n1\nLÁMINA /g));
check(`tamaño razonable (${(dxf.length / 1024).toFixed(0)} KB)`, dxf.length < 1_500_000);
console
console.log(`\n${pass} ✓ · ${fail} ✗`);
console.log(`DXF de depuración: ${path.join(out, "cad.dxf")}`);
if (fail) process.exit(1);
