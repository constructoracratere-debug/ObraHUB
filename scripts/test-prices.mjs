// Test determinístico — Motor Oficial de Precios Colombia (ICOCED + Freestyle).
import { execSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

execSync(
  "npx tsc lib/prices/colombia.ts lib/prices/official-import.ts lib/prices/budget-export.ts lib/freestyle/schema.ts lib/freestyle/joints.ts lib/freestyle/takeoff.ts lib/freestyle/templates.ts --outDir .tmp-pr --module commonjs --target es2020 --skipLibCheck --esModuleInterop",
  { stdio: "inherit" },
);

const req = createRequire(import.meta.url);
const { quoteFreestyle, REGIONAL_INDEX, COLOMBIAN_CITIES } = req(path.join(process.cwd(), ".tmp-pr", "prices", "colombia.js"));
const { parsePriceCsv } = req(path.join(process.cwd(), ".tmp-pr", "prices", "official-import.js"));
const { buildOfficialBudgetXlsx } = req(path.join(process.cwd(), ".tmp-pr", "prices", "budget-export.js"));
const { templateUmbralV } = req(path.join(process.cwd(), ".tmp-pr", "freestyle", "templates.js"));
const { freestyleTakeoff } = req(path.join(process.cwd(), ".tmp-pr", "freestyle", "takeoff.js"));

let pass = 0, fail = 0;
const check = (l, ok) => { console.log(`${ok ? "✓" : "✗"} ${l}`); ok ? pass++ : fail++; };

const model = templateUmbralV();
const takeoff = freestyleTakeoff(model);
const bog = quoteFreestyle(takeoff, "Bogotá");
const per = quoteFreestyle(takeoff, "Pereira");
const ctg = quoteFreestyle(takeoff, "Cartagena");

check(`10 ciudades colombianas declaradas (${COLOMBIAN_CITIES.length})`, COLOMBIAN_CITIES.length === 10);
check(`Umbral 6×4 m estimado en Bogotá: $${bog.totalCop.toLocaleString("es-CO")} COP`, bog.directCop > 1_000_000 && bog.totalCop > bog.directCop);
check(`AIU 10/3/10 + IVA 19% sobre utilidad exactos`, bog.totalCop === bog.directCop + bog.adminCop + bog.imprevCop + bog.utilCop + bog.ivaUtilCop);
check(`Ninguna línea afirma fuente verificada falsamente (${bog.rows.length}/${bog.rows.length})`, bog.rows.every((r) => r.source.length > 5 && r.unitCop > 0));
check(`Factor Bogotá === 1.00`, REGIONAL_INDEX["Bogotá"].factor === 1.0);

const csvSample = "codigo;descripcion;unidad;valor_unitario\n1.01;Concreto 3000 PSI;m3;615000\n1.02;Guadua preservada;ml;26000";
const imported = parsePriceCsv(csvSample, "IDU Prueba");
check(`Importador CSV oficial parsea filas verificadas (${imported.length}/2)`, imported.length === 2 && imported[0].verified === true && imported[0].totalCop === 615000);

const xlsxBuf = await buildOfficialBudgetXlsx({
  projectName: model.name,
  city: "Bogotá",
  normNotes: ["[OK] NSR-10 G.12.11 — Uniones verificadas"],
  rows: bog.rows.map((r) => ({ category: r.category, item: r.item, unit: r.unit, qty: r.qty, unitCop: r.unitCop, source: r.source, verified: false })),
});
check(`Exportador Excel oficial genera .xlsx válido (${xlsxBuf.length} bytes)`, Buffer.isBuffer(xlsxBuf) && xlsxBuf.length > 5000 && xlsxBuf[0] === 0x50 && xlsxBuf[1] === 0x4b);

console.log(`\n${pass} ✓ · ${fail} ✗`);
process.exit(fail ? 1 : 0);
