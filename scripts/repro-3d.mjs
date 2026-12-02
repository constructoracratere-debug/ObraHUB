// REPRO 3D: exact same path as ifc-live.tsx (web-ifc StreamAllMeshes,
// verts×flatTransformation) pero en node — ground truth de lo que el
// navegador dibuja vs lo que el 2D muestra.
import { execSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
execSync("npx tsc lib/design/ifc.ts lib/design/schema.ts lib/design/materials.ts lib/design/materials3d.ts lib/design/symbols.ts lib/design/views.ts lib/design/knowledge.ts lib/design/validate.ts lib/design/geometry.ts lib/design/plumbing.ts lib/design/electrical.ts lib/design/nsr10-check.ts --outDir .tmp-r3d --module commonjs --target es2020 --skipLibCheck --esModuleInterop", { stdio: "inherit" });
const req = createRequire(import.meta.url);
const { planToIfc } = req(path.join(process.cwd(), ".tmp-r3d", "ifc.js"));
const { sanitizeFloorPlan } = req(path.join(process.cwd(), ".tmp-r3d", "schema.js"));

const fft = 2.6, W = 7.8, D = 7.6;
const plan = sanitizeFloorPlan({
  version: 1, name: "Apto Repro", units: "m", levels: 1, floorToFloor: fft,
  outline: { width: W, depth: D }, wallThickness: { exterior: 0.15, interior: 0.1 },
  rooms: [
    { name: "Sala", type: "sala", x: 0, y: 0, width: 4, depth: 4, level: 0 },
    { name: "Cocina", type: "cocina", x: 4, y: 0, width: 3.8, depth: 4, level: 0 },
    { name: "Habitación 1", type: "habitacion", x: 0, y: 4, width: 3.8, depth: 3.6, level: 0 },
    { name: "Baño", type: "baño", x: 3.8, y: 4, width: 1.9, depth: 3.6, level: 0 },
    { name: "Habitación 2", type: "habitacion", x: 5.7, y: 4, width: 2.1, depth: 3.6, level: 0 },
  ],
  doors: [{ from: "Sala", to: "Cocina", width: 0.9 }, { from: "Sala", to: "Habitación 1", width: 0.9 }],
  windows: [{ room: "Sala", wall: "sur", x: 1, width: 1.4, sill: 1, height: 1.2 }],
  structure: {
    system: "mamposteria_confinada",
    axes: [
      { label: "A", orientation: "vertical", at: 0 },
      { label: "B", orientation: "vertical", at: 3.9 },
      { label: "C", orientation: "vertical", at: W },
      { label: "1", orientation: "horizontal", at: 0 },
      { label: "2", orientation: "horizontal", at: 4.0 },
      { label: "3", orientation: "horizontal", at: D },
    ],
  },
});

const ifcText = planToIfc(plan, { includeFoundations: false }); // IGUAL que IfcLive
const WebIfc = req("web-ifc");
const THREE = req("three");
const api = new WebIfc.IfcAPI();
await api.Init();
const bytes = new TextEncoder().encode(ifcText);
// Flag OFF: nuestro IFC vive en 0,0,0; el recenter de web-ifc lo hunde bajo tierra.
const mid = api.OpenModel(bytes, { COORDINATE_TO_ORIGIN: false });
console.log("model id:", mid);

const boxes = [];
api.StreamAllMeshes(mid, (mesh) => {
  const g0 = mesh.geometries.get(0);
  const geom = api.GetGeometry(mid, g0.geometryExpressID);
  const verts = api.GetVertexArray(geom.GetVertexData(), geom.GetVertexDataSize());
  // EXACTAMENTE como el visor que SÍ funciona (ifc-viewer.tsx:1838):
  // three.js Matrix4.fromArray (column-major) × vértices.
  const matrix = new THREE.Matrix4().fromArray(g0.flatTransformation);
  const v = new THREE.Vector3();
  let min = { x: 1e9, y: 1e9, z: 1e9 }, max = { x: -1e9, y: -1e9, z: -1e9 };
  for (let k = 0; k < verts.length; k += 6) {
    v.set(verts[k], verts[k + 1], verts[k + 2]).applyMatrix4(matrix);
    min = { x: Math.min(min.x, v.x), y: Math.min(min.y, v.y), z: Math.min(min.z, v.z) };
    max = { x: Math.max(max.x, v.x), y: Math.max(max.y, v.y), z: Math.max(max.z, v.z) };
  }
  let tId = 0, nm = "";
  try { tId = api.GetLineType(mid, mesh.expressID); } catch {}
  try { const n0 = api.GetLine(mid, mesh.expressID).Name; nm = String(n0?.value ?? n0 ?? ""); } catch {}
  geom.delete?.();
  boxes.push({ id: mesh.expressID, type: tId, name: nm, min, max, nGeom: mesh.geometries.size() });
});
console.log("meshes:", boxes.length);

// Esperado tras UNA transformación correcta (convención three Y-up):
// huella X-Z ≈ W×D, altura en Y ≈ fft, muros VERTICALES, muros este/oeste
// corriendo por Z (no cruzados en X).
let pass = 0, fail = 0;
const check = (l, ok) => { console.log(`${ok ? "✓" : "✗"} ${l}`); ok ? pass++ : fail++; };

// El bbox mide el EDIFICIO (muros+columnas+vigas+losas+cubierta):
// excluir cajas subterráneas (y < -0.05) y el ACERO (barras/flejes/DAL
// viajan dentro de muros y columnas — su bbox individual puede extender
// más allá por extrusión en dirección), pañetes (COVERING) y pernos.
const REBAR = 979691226, COVERING = 1973544240, FASTENER = 377706215;
const above = boxes.filter((b) => b.min.y > -0.05 && b.type !== REBAR && b.type !== COVERING && b.type !== FASTENER);
const all = above.reduce((a, b) => ({
  min: { x: Math.min(a.min.x, b.min.x), y: Math.min(a.min.y, b.min.y), z: Math.min(a.min.z, b.min.z) },
  max: { x: Math.max(a.max.x, b.max.x), y: Math.max(a.max.y, b.max.y), z: Math.max(a.max.z, b.max.z) },
}), { min: { x: 1e9, y: 1e9, z: 1e9 }, max: { x: -1e9, y: -1e9, z: -1e9 } });
const fmt = (b) => `(${b.min.x.toFixed(2)},${b.min.y.toFixed(2)},${b.min.z.toFixed(2)})..(${b.max.x.toFixed(2)},${b.max.y.toFixed(2)},${b.max.z.toFixed(2)})`;
console.log("BBOX mundo total:", fmt(all));
const sx = Math.abs(all.max.x - all.min.x), sy = all.max.y - all.min.y, sz = Math.abs(all.max.z - all.min.z);
console.log(`tamaños: X=${sx.toFixed(2)} Y=${sy.toFixed(2)} Z=${sz.toFixed(2)} (huella ${W}×${D} + alero 0.40, altura ${fft} + cubierta)`);
check(`extensión X ≈ ${W} + aleros (±1.0)`, Math.abs(sx - W) < 1.0);
check(`extensión Y ≥ ${fft} altura y ≤ ${fft + 2.5} con cubierta`, sy >= fft - 0.1 && sy <= fft + 2.5);
check(`extensión Z ≈ ${D} + aleros (±1.0)`, Math.abs(sz - D) < 1.0);
check(`edificio SOBRE el suelo: min.y ≥ -0.01 (excluye cimentación)`, all.min.y >= -0.01);
check(`X dentro de rango ±alero (0-0.6 .. W+0.6)`, all.min.x > -0.6 && all.max.x <= W + 0.6);
const WALL = 3512223829;
const walls = boxes.filter((b) => b.type === WALL && !/Tímpano/i.test(b.name));
// Un muro es un TABLÓN VERTICAL: su eje largo es X o Z, y su altura en Y es
// la de SU segmento (tramo full fft, antepecho = sill, dintel = fft-head).
// Un muro "acostado" tendría altura en Y ≈ espesor (<0.3) — eso sí es bug.
const upright = walls.filter((b) => (b.max.y - b.min.y) >= 0.3 && b.min.y >= -0.01 && b.max.y <= fft + 0.01);
check(`muros verticales por segmento (altura Y≥0.3, dentro de nivel): ${upright.length}/${walls.length}`, walls.length > 0 && upright.length === walls.length);
// Muros largos por eje: los de longitud≈segmento>2 corren sobre SU eje.
const alongX = walls.filter((b) => b.max.x - b.min.x > 2);
const alongZ = walls.filter((b) => b.max.z - b.min.z > 2);
// Muro cruzado = largo en AMBOS ejes (imposible para muro de eje).
const crossers = walls.filter((b) => b.max.x - b.min.x > 2 && b.max.z - b.min.z > 2);
check(`muros corriendo por X (${alongX.length}) y por Z (${alongZ.length}) — ambos presentes`, alongX.length > 0 && alongZ.length > 0);
check(`sin muros cruzados (largo ≈ eje equivocado): ${crossers.length}`, crossers.length === 0);
for (const c of crossers.slice(0, 4)) console.log("   CRUZADO:", fmt(c));
const multi = boxes.filter((b) => b.nGeom > 1);
check(`meshes con >1 geometría (${multi.length}) — el viewer solo dibuja la 1ª`, multi.length === 0);

// Columnas: TODAS las intersecciones de ejes deben existir — y ser EXACTAMENTE
// las que dibuja el 2D y cuenta el takeoff (SSOT: lib/design/geometry).
const COLUMN = 843113511;
const cols = boxes.filter((b) => b.type === COLUMN);
const { structureOf } = req(path.join(process.cwd(), ".tmp-r3d", "geometry.js"));
const nExpected = structureOf(plan).nodes.length;
check(`columnas IFC (${cols.length}) == retícula SSOT 2D/takeoff (${nExpected})`, cols.length === nExpected && nExpected > 0);

// Acero (REBAR): NINGUNA barra puede flotar fuera de la huella del edificio (0..W, -D..0 en Z web-ifc).
const rebars = boxes.filter((b) => b.type === REBAR);
const badRebars = rebars.filter((b) =>
  b.min.x < -0.25 || b.max.x > W + 0.25 ||
  b.min.z < -(D + 0.25) || b.max.z > 0.25 ||
  b.min.y < -0.10 || b.max.y > fft + 0.25
);
check(`acero dentro de la huella del edificio (${rebars.length - badRebars.length}/${rebars.length} ok, ${badRebars.length} flotando)`, rebars.length > 0 && badRebars.length === 0);
for (const r of badRebars.slice(0, 4)) console.log("   REBAR FLOTANTE:", fmt(r));

// CONTENCIÓN ESTRICTA del acero (geometría REAL de web-ifc): cada barra debe
// tener sus DOS extremos DENTRO de un anfitrión (columna, viga, zapata, muro,
// losa, pañete) con tolerancia 2 cm. Una barra a medias fuera = alucinación.
const BEAM = 753842376, FOOTING = 900683007, SLAB = 1529196076, STAIRFLIGHT = 4252922144;
const hosts = boxes.filter((b) => [COLUMN, BEAM, FOOTING, WALL, SLAB, COVERING, STAIRFLIGHT].includes(b.type) && b.nGeom > 0);
const TOL = 0.02;
const axisEnds = (b) => {
  const c = [(b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2];
  const dims = [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z];
  const i = dims.indexOf(Math.max(...dims));
  const a = [...c], e = [...c];
  a[i] = [b.min.x, b.min.y, b.min.z][i];
  e[i] = [b.max.x, b.max.y, b.max.z][i];
  return [a, e];
};
const inside = (p, h) => p[0] >= h.min.x - TOL && p[0] <= h.max.x + TOL && p[1] >= h.min.y - TOL && p[1] <= h.max.y + TOL && p[2] >= h.min.z - TOL && p[2] <= h.max.z + TOL;
const unhosted = rebars.filter((b) => axisEnds(b).some((p) => !hosts.some((h) => inside(p, h))));
check(`acero CONTENIDO en su anfitrión de concreto/mampostería (${rebars.length - unhosted.length}/${rebars.length})`, rebars.length > 0 && unhosted.length === 0);
for (const r of unhosted.slice(0, 5)) console.log("   SIN ANFITRIÓN:", r.name, fmt(r));

// APOYO: cada columna arranca en z=0 (ninguna nace en el aire).
const aired = cols.filter((b) => b.min.y > 0.05);
check(`columnas apoyadas en el suelo (base z=0): ${cols.length - aired.length}/${cols.length}`, cols.length > 0 && aired.length === 0);
// ESTRUCTURA dentro de la huella (columnas, vigas, muros): tolerancia 5 cm.
// La CUBIERTA (y > nivel: cerchas, faldones, cumbrera) lleva alero por diseño — se excluye.
const outFoot = boxes.filter((b) => [COLUMN, BEAM, WALL].includes(b.type) && b.max.y <= fft + 0.01 && (b.min.x < -0.05 || b.max.x > W + 0.05 || b.min.z < -(D + 0.05) || b.max.z > 0.05));
check(`columnas/vigas/muros dentro de la huella ${W}×${D}: ${outFoot.length} fuera`, outFoot.length === 0);
for (const r of outFoot.slice(0, 5)) console.log("   FUERA DE HUELLA:", r.type, fmt(r));

api.CloseModel(mid);

// ══ CONSTRUCTOR EXPERTO — verificador NSR-10 Título E sobre el IFC REAL ════
// Cada regla inspecciona la GEOMETRÍA (no el texto). Se valida con
// CIMENTACIÓN: la viga de cimentación y los pedestales sólo existen ahí.
{
  const { checkNsr10TituloE } = req(path.join(process.cwd(), ".tmp-r3d", "nsr10-check.js"));
  const ifcF = planToIfc(plan, { includeFoundations: true });
  const midF = api.OpenModel(new TextEncoder().encode(ifcF), { COORDINATE_TO_ORIGIN: false });
  const boxesF = [];
  api.StreamAllMeshes(midF, (mesh) => {
    const g0 = mesh.geometries.get(0);
    const geom = api.GetGeometry(midF, g0.geometryExpressID);
    const verts = api.GetVertexArray(geom.GetVertexData(), geom.GetVertexDataSize());
    const matrix = new THREE.Matrix4().fromArray(g0.flatTransformation);
    const v = new THREE.Vector3();
    const min = { x: 1e9, y: 1e9, z: 1e9 }, max = { x: -1e9, y: -1e9, z: -1e9 };
    for (let k = 0; k < verts.length; k += 6) {
      v.set(verts[k], verts[k + 1], verts[k + 2]).applyMatrix4(matrix);
      min.x = Math.min(min.x, v.x); min.y = Math.min(min.y, v.y); min.z = Math.min(min.z, v.z);
      max.x = Math.max(max.x, v.x); max.y = Math.max(max.y, v.y); max.z = Math.max(max.z, v.z);
    }
    let tId = 0, nm = "";
    try { tId = api.GetLineType(midF, mesh.expressID); } catch {}
    try { const n0 = api.GetLine(midF, mesh.expressID).Name; nm = String(n0?.value ?? n0 ?? ""); } catch {}
    geom.delete?.();
    boxesF.push({ id: mesh.expressID, type: tId, name: nm, min: [min.x, min.y, min.z], max: [max.x, max.y, max.z] });
  });
  api.CloseModel(midF);
  const rep = checkNsr10TituloE(boxesF, plan.levels);
  for (const f of rep.findings) {
    console.log(`${f.ok ? "  ✓" : "  ✗"} NSR-10 ${f.rule.padEnd(9)} ${f.measured}`);
    if (!f.ok) for (const o of f.offenders.slice(0, 3)) console.log(`       → ${o}`);
  }
  check(`NSR-10 Título E (constructor experto): ${rep.passed}/${rep.findings.length} reglas cumplen sobre el IFC real`, rep.ok);
}

console.log(`\n${pass} ✓ · ${fail} ✗`);
process.exit(fail ? 1 : 0);
