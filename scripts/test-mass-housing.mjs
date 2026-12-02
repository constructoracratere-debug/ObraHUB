// Test determinístico — Skill 2 Mampostería Confinada en Masa (< 2,000 m² · NSR-10 Título E).
import { execSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

execSync(
  "npx tsc lib/design/mass-housing.ts lib/design/schema.ts lib/design/materials.ts lib/design/geometry.ts lib/passport/takeoff.ts --outDir .tmp-mh --module commonjs --target es2020 --skipLibCheck --esModuleInterop",
  { stdio: "inherit" },
);

const req = createRequire(import.meta.url);
const { sanitizeFloorPlan } = req(path.join(process.cwd(), ".tmp-mh", "design", "schema.js"));
const { buildMassHousingPlan, buildMiniUrbanizacion } = req(path.join(process.cwd(), ".tmp-mh", "design", "mass-housing.js"));

const plan = sanitizeFloorPlan({
  version: 1,
  name: "Casa Tipo Masa 95m2",
  units: "m",
  levels: 2,
  floorToFloor: 2.8,
  outline: { width: 6.0, depth: 8.0 }, // 48 m2 × 2 pisos = 96 m2 por casa
  wallThickness: { exterior: 0.15, interior: 0.10 },
  rooms: [
    { name: "Sala Comedor", type: "sala", x: 0, y: 0, width: 6, depth: 4, level: 0 },
    { name: "Cocina", type: "cocina", x: 0, y: 4, width: 4, depth: 4, level: 0 },
    { name: "Escalera", type: "escalera", x: 4, y: 4, width: 2, depth: 4, level: 0 },
    { name: "Alcoba 1", type: "habitacion", x: 0, y: 0, width: 6, depth: 4, level: 1 },
    { name: "Alcoba 2", type: "habitacion", x: 0, y: 4, width: 4, depth: 4, level: 1 },
    { name: "Escalera", type: "escalera", x: 4, y: 4, width: 2, depth: 4, level: 1 },
  ],
  doors: [{ from: "Sala Comedor", to: "Cocina", width: 0.9 }],
  windows: [{ room: "Sala Comedor", wall: "sur", x: 1.5, width: 1.8, sill: 0.9, height: 1.5 }],
  structure: { system: "mamposteria_confinada", justification: "NSR-10 Título E", axes: [] },
});

const mass = buildMassHousingPlan(plan, 1900);
let pass = 0, fail = 0;
const check = (l, ok) => { console.log(`${ok ? "✓" : "✗"} ${l}`); ok ? pass++ : fail++; };

check(`Unidades recomendadas para <= 1900 m²: ${mass.recommendedUnits} casas × ${mass.unitAreaM2} m² = ${mass.totalBuiltM2} m²`, mass.recommendedUnits === 19 && mass.totalBuiltM2 === 1824);
check(`Exento de Supervisión Técnica Independiente (< 2000 m²)`, mass.exemptFromSTI === true);
check(`Altura libre espaciosa >= 2.70 m (${mass.floorToFloorM} m)`, mass.spaciousHeightOk === true);
check(`Secuencia constructiva natural completa (9 fases)`, mass.phases.length === 9 && mass.phases[5].name.includes("Levantar muros") && mass.phases[6].name.includes("Fundir columnas"));
check(`Takeoff multiplicado en masa (${mass.massTakeoff.length} ítems)`, mass.massTakeoff.length >= 10 && mass.massTakeoff[0].massQty === Math.round(mass.unitTakeoff[0].qty * mass.recommendedUnits * 100) / 100);

for (const layout of ["rotonda_circular", "calle_central", "cluster_plaza", "pareadas"]) {
  const urb = buildMiniUrbanizacion(plan, layout, 1900);
  check(`Mini-urbanización [${layout}]: ${urb.units.length} casas ≤ 180 m², total ${urb.totalBuiltM2} m² < 2000 m², lote ${urb.siteW}×${urb.siteD} m, verde ${urb.greenPct}%`, urb.unitValid && urb.exemptFromSTI && urb.units.length === 19 && urb.siteAreaM2 > 0 && urb.greenPct > 0);
}

console.log(`\n${pass} ✓ · ${fail} ✗`);
process.exit(fail ? 1 : 0);
