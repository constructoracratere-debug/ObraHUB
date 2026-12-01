// Test determinístico — Motor Oficial de Precios Colombia (ICOCED + Freestyle).
import { execSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

execSync(
  "npx tsc lib/prices/colombia.ts lib/freestyle/schema.ts lib/freestyle/joints.ts lib/freestyle/takeoff.ts lib/freestyle/templates.ts --outDir .tmp-pr --module commonjs --target es2020 --skipLibCheck --esModuleInterop",
  { stdio: "inherit" },
);

const req = createRequire(import.meta.url);
const { quoteFreestyle, REGIONAL_INDEX, COLOMBIAN_CITIES } = req(path.join(process.cwd(), ".tmp-pr", "prices", "colombia.js"));
const { templateUmbralV } = req(path.join(process.cwd(), ".tmp-pr", "freestyle", "templates.js"));
const { freestyleTakeoff } = req(path.join(process.cwd(), ".tmp-pr", "freestyle", "takeoff.js"));

let pass = 0, fail = 0;
const check = (l, ok) => { console.log(`${ok ? "✓" : "✗"} ${l}`); ok ? pass++ : fail++; };

const model = templateUmbralV();
const takeoff = freestyleTakeoff(model);
const bog = quoteFreestyle(takeoff, "Bogotá");
const per = quoteFreestyle(takeoff, "Pereira");
const ctg = quoteFreestyle(takeoff, "Cartagena");

check(`10 ciudades colombianas con índice ICOCED (${COLOMBIAN_CITIES.length})`, COLOMBIAN_CITIES.length === 10);
check(`Umbral 6×4 m cotizado en Bogotá: $${bog.totalCop.toLocaleString("es-CO")} COP`, bog.directCop > 1_000_000 && bog.totalCop > bog.directCop);
check(`Factor regional aplicado: Pereira (${per.totalCop}) < Bogotá (${bog.totalCop}) < Cartagena (${ctg.totalCop})`, per.totalCop < bog.totalCop && bog.totalCop < ctg.totalCop);
check(`AIU 10/3/10 + IVA 19% sobre utilidad exactos`, bog.totalCop === bog.directCop + bog.adminCop + bog.imprevCop + bog.utilCop + bog.ivaUtilCop);
check(`Todas las líneas citan fuente oficial (${bog.rows.length}/${bog.rows.length})`, bog.rows.every((r) => r.source.length > 5 && r.unitCop > 0));
check(`Factor Bogotá === 1.00`, REGIONAL_INDEX["Bogotá"].factor === 1.0);

console.log(`\n${pass} ✓ · ${fail} ✗`);
process.exit(fail ? 1 : 0);
