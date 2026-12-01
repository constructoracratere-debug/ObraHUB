// Guardián determinístico para Skill 0.0 — Freestyle (Guadua · Timberframe · Steelframe).
import { execSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

execSync(
  "npx tsc lib/freestyle/schema.ts lib/freestyle/joints.ts lib/freestyle/check.ts lib/freestyle/ifc.ts lib/freestyle/takeoff.ts lib/freestyle/views.ts lib/freestyle/templates.ts --outDir .tmp-fs --module commonjs --target es2020 --skipLibCheck --esModuleInterop",
  { stdio: "inherit" },
);

const req = createRequire(import.meta.url);
const { FREESTYLE_TEMPLATES } = req(path.join(process.cwd(), ".tmp-fs", "templates.js"));
const { freestyleToIfc } = req(path.join(process.cwd(), ".tmp-fs", "ifc.js"));
const { checkFreestyle } = req(path.join(process.cwd(), ".tmp-fs", "check.js"));
const { freestyleTakeoff } = req(path.join(process.cwd(), ".tmp-fs", "takeoff.js"));
const { freestyleProjections } = req(path.join(process.cwd(), ".tmp-fs", "views.js"));
const WebIfc = req("web-ifc");

const api = new WebIfc.IfcAPI();
await api.Init();

let pass = 0, fail = 0;
const check = (label, ok) => { console.log(`${ok ? "✓" : "✗"} ${label}`); ok ? pass++ : fail++; };

for (const tpl of FREESTYLE_TEMPLATES) {
  const m = tpl.build();
  const ifc = freestyleToIfc(m);
  const kb = Math.round((Buffer.byteLength(ifc, "utf8") / 1024) * 10) / 10;
  const mid = api.OpenModel(new TextEncoder().encode(ifc), { COORDINATE_TO_ORIGIN: false });
  let meshCount = 0;
  api.StreamAllMeshes(mid, () => { meshCount++; });
  api.CloseModel(mid);

  const report = checkFreestyle(m);
  const takeoff = freestyleTakeoff(m);
  const proj = freestyleProjections(m);

  check(`${tpl.id}: IFC válido (${meshCount} mallas, ${kb} KB liviano)`, mid >= 0 && meshCount >= m.members.length && kb < 150);
  check(`${tpl.id}: todos los apoyos en z=0 y con dado (${m.footings.length})`, m.nodes.filter((n) => n.role === "apoyo").every((n) => n.z === 0) && m.footings.length > 0);
  check(`${tpl.id}: pre-chequeo NSR-10 sin críticos (${report.summary.ok} ok, ${report.summary.revisar} rev, ${report.summary.critico} crit)`, report.summary.critico === 0);
  check(`${tpl.id}: takeoff + proyecciones 2D + detalles uniones (${takeoff.length} filas, ${proj.jointDetails.length} tipos unión)`, takeoff.length >= 3 && proj.planta.lines.length === m.members.length && proj.jointDetails.length > 0);
}

console.log(`\n${pass} ✓ · ${fail} ✗`);
process.exit(fail ? 1 : 0);
