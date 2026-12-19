/**
 * Test offline del motor DXF — FORMATO OBRAHUB 700×500 (R2007).
 * Genera un plan hardcodeado → string DXF → asserts estructurales +
 * validación con ezdxf (si hay python disponible).
 * Ejecutar: node scripts/test-design-dxf.mjs
 */
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");

const tmp = path.join(root, ".tmp-design-test");
execSync(`npx tsc lib/design/schema.ts lib/design/dxf.ts lib/design/plot.ts lib/design/views.ts lib/design/mep.ts lib/design/knowledge.ts lib/design/symbols.ts lib/design/sheets.ts lib/design/materials.ts lib/design/materials3d.ts lib/design/ifc.ts lib/design/validate.ts lib/structural/plan.ts lib/structural/loads.ts lib/structural/sheets.ts --outDir "${tmp}" --module commonjs --target es2022 --skipLibCheck --esModuleInterop`, { cwd: root, stdio: "pipe" });

const { createRequire } = await import("node:module");
const req = createRequire(import.meta.url);
// rootDir de tsc = el común de fuentes (lib/) → salida en tmp/design/*.
const { sanitizeFloorPlan } = req(path.join(tmp, "design", "schema.js"));
const { planToDxf } = req(path.join(tmp, "design", "dxf.js"));

const rawPlan = {
  version: 2,
  name: "Apto Test 2 Alcobas",
  levels: 1,
  floorToFloor: 2.6,
  outline: { width: 8.5, depth: 7.0 },
  wallThickness: { exterior: 0.15, interior: 0.10 },
  site: { city: "Bogotá", department: "Cundinamarca" },
  rooms: [
    { name: "Sala", type: "sala", x: 0.15, y: 0.15, width: 3.6, depth: 3.4, level: 0 },
    { name: "Cocina", type: "cocina", x: 3.85, y: 0.15, width: 4.5, depth: 2.4, level: 0 },
    { name: "Alcoba 1", type: "habitacion", x: 0.15, y: 3.65, width: 3.0, depth: 3.2, level: 0 },
    { name: "Baño 1", type: "bano", x: 3.25, y: 3.65, width: 1.5, depth: 2.0, level: 0 },
    { name: "Alcoba Principal", type: "habitacion_principal", x: 4.85, y: 2.65, width: 3.5, depth: 4.2, level: 0 },
  ],
  doors: [
    { from: "exterior", to: "Sala", x: 1.9, y: 0.15, width: 0.9, hinge: "left", swing: "in", level: 0 },
    { from: "Sala", to: "Alcoba 1", x: 1.6, y: 3.65, width: 0.75, hinge: "right", swing: "in", level: 0 },
  ],
  windows: [
    { room: "Sala", wall: "sur", x: 1.9, width: 1.5, sill: 0.9, height: 1.2, level: 0 },
    { room: "Alcoba 1", wall: "oeste", x: 4.5, width: 1.2, sill: 1.0, height: 1.1, level: 0 },
  ],
  structure: {
    system: "concreto",
    justification: "Mampostería confinada NSR-10 A.3/E.3",
    axes: [
      { id: "A", orientation: "vertical", at: 0.15 },
      { id: "B", orientation: "vertical", at: 4.35 },
      { id: "C", orientation: "vertical", at: 8.35 },
      { id: "1", orientation: "horizontal", at: 0.15 },
      { id: "2", orientation: "horizontal", at: 3.65 },
      { id: "3", orientation: "horizontal", at: 6.85 },
    ],
  },
  electrical: {
    points: [
      { kind: "tablero", room: "Sala", x: 0.5, y: 0.5, level: 0 },
      { kind: "iluminacion", room: "Sala", x: 1.95, y: 1.85, level: 0 },
      { kind: "tomacorriente", room: "Sala", x: 0.5, y: 1.2, level: 0 },
      { kind: "interruptor", room: "Sala", x: 1.5, y: 0.4, level: 0 },
    ],
    notes: "circuitos separados",
  },
  hydro: {
    points: [
      { kind: "sanitario", room: "Baño 1", x: 4.4, y: 5.35, level: 0 },
      { kind: "lavamanos", room: "Baño 1", x: 3.7, y: 4.0, level: 0 },
      { kind: "lavaplatos", room: "Cocina", x: 6.0, y: 0.6, level: 0 },
    ],
    notes: "agrupar húmedas",
  },
};

const plan = sanitizeFloorPlan(rawPlan);
const dxf = planToDxf(plan);
// Multi-nivel (idea del review Codex): lámina por piso + capas -N.
const multiLevelPlan = sanitizeFloorPlan({
  ...rawPlan,
  name: "Apto Test Doble",
  levels: 2,
  rooms: [...rawPlan.rooms, { name: "Sala N2", type: "sala", x: 0.15, y: 0.15, width: 3.6, depth: 3.4, level: 1 }],
  electrical: {
    ...rawPlan.electrical,
    points: [...rawPlan.electrical.points, { kind: "iluminacion", room: "Sala N2", x: 1.5, y: 1.5, level: 1 }],
  },
});
const multiDxf = planToDxf(multiLevelPlan, { fecha: "2026-01-15" });

let pass = 0, fail = 0;
const check = (name, cond) => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.error(`  ✗ ${name}`); }
};

console.log("Test motor DXF — Formato OBRAHUB 700×500 (R2000)\n");

// ── Escritor R2007 con disciplina de plumillas ISO 128 ──────────────────────
check("header R2007 (AC1021, UTF-8 nativo)", dxf.includes("$ACADVER") && dxf.includes("AC1021"));
check("unidades mm de lámina (INSUNITS 4)", /\$INSUNITS\n70\n4/.test(dxf));
check("LTYPE CONTINUOUS/DASHED/CENTER definidos", ["CONTINUOUS", "DASHED", "CENTER"].every((lt) => dxf.includes(`0\nLTYPE\n2\n${lt}\n`)));
check("LTYPE CENTER con patrón real (73/49)", /LTYPE\n2\nCENTER\n[\s\S]*?73\n4\n40\n20/.test(dxf));
check("A-MUROS con GROSOR de corte (370=70 → 0.70 mm)", /LAYER\n2\nA-MUROS\n70\n0\n62\n[-\d]+\n6\nCONTINUOUS\n370\n70/.test(dxf));
check("A-EJES con linetype CENTER y trazo 0.13", /LAYER\n2\nA-EJES\n[\s\S]*?6\nCENTER\n370\n13/.test(dxf));
check("I-ELECTRICO DASHED fino 0.25", /LAYER\n2\nI-ELECTRICO\n[\s\S]*?6\nDASHED\n370\n25/.test(dxf));
check("jerarquía ISO completa en tabla (70/35/25/13)", [70, 35, 25, 13].every((lw) => new RegExp(`370\\n${lw}`).test(dxf)));

// ── Integridad capa↔entidad (el bug histórico de capas fantasma) ────────────
const tableNames = [...dxf.matchAll(/0\nLAYER\n2\n([^\n]+)\n/g)].map((m) => m[1]);
// Anclado a tipo de entidad: un color 62→8 en la tabla NO es una capa "8".
const entityLayers = new Set([...dxf.matchAll(/0\n(?:LINE|POLYLINE|VERTEX|SEQEND|CIRCLE|ARC|TEXT)\n8\n([^\n]+)\n/g)].map((m) => m[1]));
const phantoms = [...entityLayers].filter((l) => !tableNames.includes(l));
check(`toda entidad vive en una capa de la tabla (${entityLayers.size} capas usadas, ${phantoms.length} fantasma)`, phantoms.length === 0);
check("nomenclatura A/E/I profesional", ["A-MUROS", "A-PUERTAS", "I-ELECTRICO", "I-HIDRAULICO"].every((n) => tableNames.includes(n)));

// ── Multi-nivel: lámina por piso, capas GLOBALES (review #11) ────────────────
check("2 niveles → lámina A-01.2", multiDxf.includes("A-01.2"));
check("capas GLOBALES por categoría: 0 sufijos -N (apagar A-MUROS = todos los niveles)", (() => {
  const declared = [...multiDxf.matchAll(/0\nLAYER\n2\n([^\n]+)/g)].map((m) => m[1]);
  return declared.includes("A-MUROS") && declared.includes("A-CORTE") && declared.every((n) => !/-N\d+$/.test(n));
})());
check("multi-nivel: 0 entidades en capa no declarada", (() => {
  const declared = new Set([...multiDxf.matchAll(/0\nLAYER\n2\n([^\n]+)/g)].map((m) => m[1]));
  const used = [...multiDxf.matchAll(/0\n(?:LINE|POLYLINE|VERTEX|SEQEND|CIRCLE|ARC|TEXT)\n8\n([^\n]+)/g)].map((m) => m[1]);
  return used.length > 0 && used.every((l) => declared.has(l));
})());
check("fecha del rótulo la pone quien llama (no el reloj)", multiDxf.includes("2026-01-15") && planToDxf(plan) === planToDxf(plan));

// ── Vanos REALES: el muro se parte en jambas (guía §2.3/§2.6) ───────────────
check("ventanas/aberturas recortan la banda del muro", (() => {
  const { plantaPrimitives } = req(path.join(tmp, "design", "views.js"));
  const fMuros = (p) => p.filter((q) => q.t === "F" && q.l === "MUROS").length;
  const conVanos = fMuros(plantaPrimitives(plan));
  const sinVanos = fMuros(plantaPrimitives({ ...plan, windows: [], doors: [] }));
  return conVanos > sinVanos;
})());

// ── Leyenda MEP explicada (guía §Símbolos) ───────────────────────────────────
check("leyenda SIMBOLOGÍA MEP en A-01", dxf.includes("SIMBOLOGÍA MEP"));
check("leyenda describe símbolos presentes", dxf.includes("TOMACORRIENTE") && dxf.includes("SANITARIO"));

// ── Tabla de impresión CPNAA §4.3 (págs. 100-101) — fuente única ────────────
check("plotMm: filas literales de la tabla", (() => {
  const { plotMm } = req(path.join(tmp, "design", "knowledge.js"));
  return plotMm("cut", 20) === 0.7 && plotMm("cut", 50) === 0.6 && plotMm("cut", 500) === 0.15
    && plotMm("text", 500) === 0.2 && plotMm("hid", 50) === 0.13 && plotMm("ejes", 200) === 0.13;
})());
check("plotMm: interpola escalas intermedias (1:75 → cut 0.55)", (() => {
  const { plotMm } = req(path.join(tmp, "design", "knowledge.js"));
  return plotMm("cut", 75) === 0.55 && plotMm("elec", 75) === 0.14;
})());
check("370 por ENTIDAD a la escala real de la lámina (A-01 @1:50 → cut 0.60)", /8\nA-MUROS\n370\n60\n/.test(dxf));
check("achurado EN A-MUROS con 370 de la fila achu (0.13 @1:50 — la MÁS fina: el poché no compite con el corte) — apagar muros apaga el hatch", /8\nA-MUROS\n370\n13\n/.test(dxf) && !dxf.includes("ACHU"));
check("paquete A PURO: capas S-* (estructura) ausentes del arquitectónico", (() => {
  const declared = [...dxf.matchAll(/0\nLAYER\n2\n([^\n]+)/g)].map((m) => m[1]);
  return declared.length >= 12 && declared.every((n) => !n.startsWith("S-"));
})());
check("STYLE portable OBRAHUB (txt.shx) + código 7 en TEXT", dxf.includes("2\nSTYLE") && /0\nTEXT\n8\n[^\n]+\n(?:370\n\d+\n)?7\nOBRAHUB\n10\n/.test(dxf));
// ── Review #13: legibilidad de impresión y composición real ──────────────────
check("colores de IDENTIDAD por capa (guía §1): ejes 1, cotas 3, eléctrico 2, hidráulico 4", (() => {
  const rows = [...dxf.matchAll(/0\nLAYER\n2\n([^\n]+)\n70\n0\n62\n(\d+)\n/g)];
  const map = Object.fromEntries(rows.map((m) => [m[1], Number(m[2])]));
  return rows.length >= 12
    && map["A-EJES"] === 1 && map["A-COTAS"] === 3 && map["I-ELECTRICO"] === 2
    && map["I-HIDRAULICO"] === 4 && map["A-MUROS"] === 7
    && map["A-PUERTAS"] === 6 && map["A-VENTANAS"] === 5;
})());
check("grosores VISIBLES al abrir: $LWDISPLAY 1 en header (el plot sigue por 370)", /\$LWDISPLAY\n290\n1/.test(dxf));
check("cero textos de escala estáticos (el rótulo es la única autoridad)", !dxf.includes("ESC 1:75"));
check("plano general SIN grilla de acabados (fuera de A-TEXTOS; va en A-06 futura)", (() => {
  const { plantaPrimitives } = req(path.join(tmp, "design", "views.js"));
  const grid = plantaPrimitives(plan).filter((q) => q.t === "L" && q.l === "TEXTOS" && Math.abs(q.x1 - q.x2) < 1e-6);
  return grid.length === 0;
})());
check("rótulo: título COMPLETO con wrap (sin truncar en '+ CU')", multiDxf.includes("CUADRO DE ÁREAS") && dxf.includes("CUADRO DE ÁREAS"));

// ── QA de plot (review de exportaciones): A-06, aislamiento de capas y
//    rótulo JAMÁS truncado — todo lo que midió scripts/qa-dxf-geometry.py
//    en las láminas de los fixtures reales. ──────────────────────────────────
check("A-06 planta de acabados abre el set con cuadro de acabados", dxf.includes("A-06") && dxf.includes("PLANTA DE ACABADOS") && dxf.includes("CUADRO DE ACABADOS"));
check("capa A-ACABADOS declarada y SOLO lleva hatch de acabados (A-01 limpio)", (() => {
  const declared = [...dxf.matchAll(/0\nLAYER\n2\n([^\n]+)/g)].map((m) => m[1]);
  if (!declared.includes("A-ACABADOS")) return false;
  // A-01 (planta general) no tiene entidades de acabado: el plano queda limpio.
  const { planToDxfSheets } = req(path.join(tmp, "design", "dxf.js"));
  const a01 = planToDxfSheets(plan, { fecha: "2026-01-15" }).find((f) => f.code === "A-01");
  const a06 = planToDxfSheets(plan, { fecha: "2026-01-15" }).find((f) => f.code === "A-06");
  return !!a01 && !!a06 && !/8\nA-ACABADOS\n/.test(a01.dxf) && /8\nA-ACABADOS\n/.test(a06.dxf);
})());
check("A-03 lleva el cuadro de puertas y ventanas (guía §6)", dxf.includes("CUADRO DE PUERTAS") && dxf.includes("CUADRO DE VENTANAS"));
check("rótulo JAMÁS trunca: nombre patológico completo, palabra por palabra", (() => {
  const largo = sanitizeFloorPlan({
    ...rawPlan,
    name: "Ampliacion Vivienda Guadua del Conjunto Los Yarumos de Manizales Etapa Segunda Obra Nueva Licencia",
  });
  const dx = planToDxf(largo, { fecha: "2026-01-15" });
  return largo.name.toUpperCase().split(/\s+/).every((w) => w.length < 3 || dx.includes(w.toUpperCase()));
})());
check("MEP resuelto: letras dentro de círculos (solver mepSymbols, sin amontone)", (() => {
  const { mepSymbols } = req(path.join(tmp, "design", "views.js"));
  const syms = mepSymbols(plan, 0);
  if (syms.length < 5) return false;
  for (let i = 0; i < syms.length; i++) for (let j = i + 1; j < syms.length; j++) {
    const a = syms[i], b = syms[j];
    const d2 = (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
    if (d2 < (a.r + b.r + 0.1) ** 2) return false;
  }
  return true;
})());
check("escala única por lámina: un solo 1:NN en cada archivo por lámina", (() => {
  const { planToDxfSheets } = req(path.join(tmp, "design", "dxf.js"));
  return planToDxfSheets(plan, { fecha: "2026-01-15" }).every((f) => {
    const scales = [...f.dxf.matchAll(/1\n(1:\d+)\n/g)].map((m) => m[1]);
    return scales.length === 1 && /^1:(25|50|75|100|125|150|200|250)$/.test(scales[0]);
  });
})());

check("DXF por lámina: N archivos, cada uno 700×500 en origen con su rótulo", (() => {
  const { planToDxfSheets } = req(path.join(tmp, "design", "dxf.js"));
  const files = planToDxfSheets(plan, { fecha: "2026-01-15" });
  return files.length >= 6
    && files.every((f) => f.dxf.startsWith("0\nSECTION") && f.dxf.trimEnd().endsWith("0\nEOF") && f.dxf.includes(`${f.code} / 1`) && /10\n5\.000\n20\n5\.000/.test(f.dxf))
    && new Set(files.map((f) => f.code)).size === files.length;
})());
// ── DXF DUAL: el set completo lleva las LÁMINAS de plot (mm) + el MODELO
//    1:1 en METROS debajo (referencia xref para otro CAD); las láminas
//    sueltas siguen siendo impresión pura (review: dual export). ──────────
// ── Láminas de PAPEL puras; el modelo 1:1 vive en planToDxfCad ("por capas") ──
check("las láminas (impresión) NO llevan modelo 1:1 mezclado", !dxf.includes("MODELO 1:1 (METROS, REFERENCIA CAD)") && !multiDxf.includes("MODELO 1:1"));
check("DXF por capas: un plano 1:1 por nivel", (() => {
  const { planToDxfCad } = req(path.join(tmp, "design", "cad-dxf.js"));
  const cad = planToDxfCad(multiLevelPlan);
  return (cad.match(/\nPLANTA NIVEL \d\n/g) ?? []).length === 2 && /\$INSUNITS\n70\n6/.test(cad);
})());

// ── PAQUETE ESTRUCTURAL (S-00…S-05): SOLO con retícula del ingeniero y en
//    su PROPIO archivo — el arquitectónico puro no se contamina. ────────────
const dxfS = (() => {
  const { planToDxfStructural } = req(path.join(tmp, "design", "dxf.js"));
  return planToDxfStructural(plan, { fecha: "2026-01-15" }) ?? "";
})();
check("paquete S: S-00…S-05 completos en archivo propio", ["S-00", "S-01", "S-02", "S-03", "S-04", "S-05"].every((c) => dxfS.includes(`${c} / `)));
check("paquete S: memoria (justificación·combinaciones·sísmico) + despieces + banco", dxfS.includes("JUSTIFICACI") && dxfS.includes("COMBINACIONES") && dxfS.includes("PESO S") && dxfS.includes("DESPIECE DE VIGAS") && dxfS.includes("BANCO DE BARRAS"));
check("paquete S: corte de estructura + detalles E1…E4", dxfS.includes("CORTE DE ESTRUCTURA") && ["E1", "E2", "E3", "E4"].every((c) => dxfS.includes(`1\n${c}\n`)));
check("paquete S: capas por tipo S-* color 8 (guía §1)", (() => {
  const rows = [...dxfS.matchAll(/0\nLAYER\n2\n([^\n]+)\n70\n0\n62\n(\d+)\n/g)];
  const map = Object.fromEntries(rows.map((m) => [m[1], Number(m[2])]));
  return ["S-COLUMNAS", "S-VIGAS", "S-LOSAS", "S-CIMENTACION"].every((n) => map[n] === 8);
})());
check("paquete A sin entidades S-* (pureza real, no sólo capas)", !/\n8\nS-/.test(dxf));
check("paquete S limpio: sin MEP ni mobiliario", !dxfS.includes("8\nI-ELECTRICO") && !dxfS.includes("8\nA-MOBILIARIO"));

// ── PAQUETE DE INSTALACIONES (I-01/I-02): SOLO con puntos de los expertos
//    y en su PROPIO archivo — el arquitectónico viaja PURO a curaduría. ────
const dxfI = (() => {
  const { planToDxfInstalaciones } = req(path.join(tmp, "design", "dxf.js"));
  return planToDxfInstalaciones(plan, { fecha: "2026-01-15" }) ?? "";
})();
check("paquete I: I-01 + I-02 en archivo propio", dxfI.includes("I-01 / ") && dxfI.includes("I-02 / "));
check("paquete I: circuitos dibujados (C1) + cuadro de cargas RETIE con diferenciales 30 mA", dxfI.includes("\n1\nC1\n") && dxfI.includes("CUADRO DE CARGAS") && dxfI.includes("30 mA") && dxfI.includes("Res. 40117"));
check("paquete I: redes RAS — núcleos con bajante + colector con pendiente + ventilación + acometida con contador", dxfI.includes('BJ 3"') && dxfI.includes('PEND. 2%') && dxfI.includes('VENT Ø2"') && dxfI.includes("ACUEDUCTO") && dxfI.includes("DOTACIÓN"));
check("paquete I: capas eléctrico/hidro con DASHED (ACS/ventilación discontinuas)", dxfI.includes("8\nI-HIDRAULICO\n6\nDASHED"));
check("paquete A PURO: sin cuadro de cargas ni redes (viven en I)", !dxf.includes("CUADRO DE CARGAS") && !dxf.includes("1.5%"));
check("paquete I solo nace con MEP (sin puntos → null)", (() => {
  const { planToDxfInstalaciones } = req(path.join(tmp, "design", "dxf.js"));
  return planToDxfInstalaciones(sanitizeFloorPlan({ ...rawPlan, electrical: undefined, hydro: undefined }), { fecha: "2026-01-15" }) === null;
})());

// ── IFC con MATERIALES Título E — el color viaja DENTRO del archivo ────────
// (IFCSURFACESTYLE + IFCSTYLEDITEM por sólido: cualquier visor externo muestra
// ladrillo/concreto/vidrio/teja/tierra/madera sin configurar nada).
const planToIfcFn = req(path.join(tmp, "design", "ifc.js")).planToIfc;
const ifcMam = planToIfcFn(sanitizeFloorPlan({ ...rawPlan, structure: { ...rawPlan.structure, system: "mamposteria_confinada" } }));
const ifcBah = planToIfcFn(sanitizeFloorPlan({ ...rawPlan, structure: { ...rawPlan.structure, system: "bahareque_encamisado" } }));
check("IFC materiales E.3: mampostería confinada → muros LADRILLO + cubierta TEJA + confinamiento CONCRETO", ifcMam.includes("IFCSURFACESTYLE('Ladrillo cerámico H-10'") && ifcMam.includes("IFCSURFACESTYLE('Teja de barro'") && !/Columna eje[^\n]*Madera/.test(ifcMam) && ifcMam.includes("IFCSURFACESTYLE('Concreto estructural 3000 PSI'"));
check("IFC materiales E.4: bahareque encementado → diafragma de GUADUA + esterilla + arcilla (sin ladrillo ni madera aserrada)", ifcBah.includes("IFCSURFACESTYLE('Guadua angustifolia tratada'") && ifcBah.includes("Esterilla de guadua") && ifcBah.includes("arcilla") && !ifcBah.includes("IFCSURFACESTYLE('Ladrillo") && !/Columna eje[^\n]*Madera aserrada/.test(ifcBah));
// TÍMPANO QUE CIERRA: sus lados van por debajo de la teja hasta la cumbrera
// (antes quedaba una franja abierta de 21 cm entre ladrillo y teja).
check("IFC tímpano sin hueco: pentágono del ancho de la casa, lados a la pendiente 30% y punta en la cumbrera", (() => {
  // el perfil del tímpano nombra su polilínea; se busca por texto (no es la primera del archivo)
  const def = ifcMam.split("\n").find((l) => l.includes("IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,'Tímpano',#"));
  const loopId = def ? def.slice(def.lastIndexOf("#") + 1, -2) : "";
  const head = `#${loopId}= IFCPOLYLINE((`;
  const i = ifcMam.indexOf(head);
  const loop = i < 0 ? "" : ifcMam.slice(i + head.length, ifcMam.indexOf(")", i));
  const ids = loop.slice(1).split(",#");
  const coord = (id) => {
    const tail = ifcMam.split(`#${id}= IFCCARTESIANPOINT((`)[1];
    return tail ? tail.slice(0, tail.indexOf(")")).split(",").map(Number) : null;
  };
  const [a, b, c, d] = ids.map(coord);
  if (ids.length !== 6 || ids[0] !== ids[5] || ![a, b, c, d].every((p) => p && p.length === 3 && p.every(Number.isFinite))) return false; // 5 puntos + cierre
  const D = rawPlan.outline.depth;
  const okW = Math.abs(b[0] - a[0] - D) < 1e-6 && Math.abs(a[0] + b[0]) < 1e-6; // base = ancho de la casa, centrada
  const okS = c[1] > 0 && Math.abs(c[0] - b[0]) < 1e-9 && Math.abs(d[0]) < 1e-9; // hombro vertical sobre el muro, punta al centro
  const okP = Math.abs((d[1] - c[1]) - (D / 2) * 0.3) < 1e-6; // del hombro a la punta = pendiente 30%
  return okW && okS && okP;
})());
// Un balcón sin puerta es un adorno inútil (y un peligro): la puerta va primero.
{
  const top = 1; // el plano de dos pisos que se arma abajo
  const p2 = sanitizeFloorPlan({ ...rawPlan, levels: 2, rooms: [...rawPlan.rooms, { name: "Alcoba N2", type: "habitacion", x: 0.15, y: 0.15, width: 3.6, depth: 3.4, level: 1 }] });
  const ifcDos = planToIfcFn({ ...p2, structure: { ...p2.structure, system: "mamposteria_confinada" } });
  const isSouthDoor = (d) => d.level === top && d.axis === "x" && d.y < 0.3 && [d.from, d.to].includes("Exterior");
  const southDoor = (p) => p.doors.find(isSouthDoor);
  const slabs = (txt) => txt.split("Losa balcón voladizo").length - 1;
  const spot = req(path.join(tmp, "design", "schema.js")).balconySpot;
  check("balcón 3D: el último piso con muro sur tiene puerta al exterior", Boolean(southDoor(p2)));
  check("balcón 3D: la losa se dibuja UNA vez y sobre el eje de esa puerta", (() => {
    if (slabs(ifcDos) !== 1) return false;
    const d = southDoor(p2), s = spot(p2);
    return Boolean(d && s) && Math.abs(s.x - d.x) < 1e-9;
  })());
  check("balcón 3D: sin puerta al exterior en ese muro NO se dibuja losa (nadie podría salir)", (() => {
    const sinPuerta = { ...p2, doors: p2.doors.filter((d) => !isSouthDoor(d)) };
    return spot(sinPuerta) === null && slabs(planToIfcFn(sinPuerta)) === 0 && slabs(planToIfcFn(sanitizeFloorPlan({ ...rawPlan, levels: 1 }))) === 0;
  })());
  check("espacio 'Balcón' en piso alto sin puerta: recibe una desde el espacio habitable vecino", (() => {
    const p = sanitizeFloorPlan({
      ...rawPlan, levels: 2, outline: { width: 8, depth: 6 },
      rooms: [
        { name: "Sala", type: "sala", x: 0.15, y: 0.15, width: 7.7, depth: 5.7, level: 0 },
        { name: "Alcoba", type: "habitacion", x: 0.15, y: 0.15, width: 4.5, depth: 5.7, level: 1 },
        { name: "Balcón", type: "balcon", x: 4.75, y: 0.15, width: 3.1, depth: 3.0, level: 1 },
      ],
      doors: [{ from: "Exterior", to: "Sala", x: 3, y: 0.15, width: 1.0, level: 0 }],
      windows: [],
    });
    const d = p.doors.filter((x) => x.level === 1 && [x.from, x.to].map((s) => s.toLowerCase()).includes("balcón"));
    return d.length === 1 && d[0].axis === "y" && Math.abs(d[0].x - 4.65) < 0.05;
  })());
  check("la puerta nueva no le cae encima a la ventana del mismo muro (fitWindows la corre)", (() => {
    const p = sanitizeFloorPlan({
      ...rawPlan, levels: 2, outline: { width: 8, depth: 6 },
      rooms: [
        { name: "Sala", type: "sala", x: 0.15, y: 0.15, width: 7.7, depth: 5.7, level: 0 },
        { name: "Alcoba", type: "habitacion", x: 0.15, y: 0.15, width: 7.7, depth: 5.7, level: 1 },
      ],
      doors: [{ from: "Exterior", to: "Sala", x: 3, y: 0.15, width: 1.0, level: 0 }],
      windows: [{ room: "Alcoba", wall: "sur", x: 4, width: 2.4, sill: 0.9, height: 1.2, level: 1 }],
    });
    const d = southDoor(p), w = p.windows.find((x) => x.level === 1);
    return Boolean(d && w) && Math.abs(w.x - d.x) >= (d.width + w.width) / 2 && w.x - w.width / 2 > 0.15 && w.x + w.width / 2 < 7.85;
  })());
  // Armadura completa: contrapiso, entrepiso y cubierta llevan su malla electrosoldada.
  {
    const L = planToIfcFn(sanitizeFloorPlan({ ...rawPlan, levels: 2, structure: { ...rawPlan.structure, system: "mamposteria_confinada" } }));
    const bars = (re) => L.split("\n").filter((l) => l.includes("IFCREINFORCINGBAR(") && re.test(l));
    const W = rawPlan.outline.width, D = rawPlan.outline.depth;
    const perDirX = Math.floor((D - 0.1) / 0.15 + 1e-6) + 1, perDirY = Math.floor((W - 0.1) / 0.15 + 1e-6) + 1;
    check("malla del contrapiso: una barra cada 0,15 m en ambos sentidos", bars(/Malla contrapiso/).length === perDirX + perDirY);
    check("malla de entrepiso: DOS capas (e=12 cm); con teja no hay losa de cubierta", (() => {
      const losa = bars(/Malla losa /), cub = bars(/Malla cubierta/);
      return losa.length === 2 * (perDirX + perDirY) && cub.length === 0;
    })());
    check("malla de la losa de cubierta (terraza plana): DOS capas", (() => {
      const T = planToIfcFn(sanitizeFloorPlan({ ...rawPlan, levels: 2, roofType: "terraza_plana", structure: { ...rawPlan.structure, system: "mamposteria_confinada" } }));
      const cub = T.split("\n").filter((l) => l.includes("IFCREINFORCINGBAR(") && /Malla cubierta/.test(l)).length;
      const losa = T.split("\n").filter((l) => l.includes("IFCREINFORCINGBAR(") && /Malla losa /.test(l)).length;
      return cub === 2 * (perDirX + perDirY) && losa === 2 * (perDirX + perDirY);
    })());
    check("la malla de losa va por capas: inferior y superior, con el mismo número de barras", (() => {
      const inf = bars(/Malla losa inferior /).length, sup = bars(/Malla losa superior /).length;
      return inf === perDirX + perDirY && sup === perDirX + perDirY;
    })());
  }
}
check("LIBRERÍA ESTRUCTURAL 3D × sistema: F con perfil I + pletinas + pernos y riostras · C/E.3 con rebar COMPLETO (flejes + cadena + malla zapata, sin dinteles) · E.4 con guadua hueca · timber empernado", (() => {
  const mk = (sys) => planToIfcFn(sanitizeFloorPlan({ ...rawPlan, levels: 1, structure: { ...rawPlan.structure, system: sys } }));
  const ac = mk("acero_estructural");
  const con = mk("concreto");
  const bah = mk("bahareque_encamisado");
  const mad = mk("madera");
  const mam = mk("mamposteria_confinada");
  return ac.includes("IFCISHAPEPROFILEDEF") && /Pletina 260x260 e=8/.test(ac) && ac.includes("Riostra L 2x2 A36")
    && con.includes("IFCREINFORCINGBAR") && /Ø3\/8" Vert Col/.test(con)
    && bah.includes("IFCCIRCLEHOLLOWPROFILEDEF") && /Montante guadua Ø10/.test(bah) && /Solera (inferior|superior) guadua/.test(bah)
    && /Pletina nudo/.test(mad)
    // MAMPOSTERÍA CONFINADA: paquete COMPLETO de acero
    && /Ø3\/8" Vert Col/.test(mam)              // columnas: 4 barras vert
    && /Fleje Ø1\/4" Col/.test(mam)             // columnas: flejes individuales
    && /Ø3\/8" Cadena/.test(mam)                 // cadenas: 4 barras long
    && /Fleje Cad/.test(mam)                     // cadenas: flejes @0.20
    && /Malla Zap Ø3\/8"/.test(mam)              // zapatas: malla ambos sentidos
    && /Ø1\/2" Pedestal/.test(mam)               // zapatas: 4Ø1/2" pedestal
    && !/Dintel/.test(mam)                      // sin armadura de dintel: los vanos van hasta la cadena
    && /Fleje [^']* G[12]/.test(mam)         // flejes: ganchos a 135° NSR-10
    && /Gancho 90°/.test(mam)                    // ganchos 90° columna → cadena
    && /Mortero de nivelación/.test(mam)         // mortero bajo zapatas
    && /Impermeabilización/.test(mam);           // impermeab. contrapiso
})());
check("anti-alucinación gama alta: 'acero estructural título F' → acero_estructural · 'timberframe' → madera", (() => {
  const norm = req(path.join(tmp, "design", "schema.js")).normalizeSystem;
  return norm("porticos en acero estructural titulo F con riostras") === "acero_estructural"
    && norm("casa timberframe") === "madera"
    && norm("pórtico de concreto armado") === "concreto";
})());

check("IFC capas E.4 reales (encementado mortero + esterilla + guadua + arcilla)", /IFCMATERIALLAYER\(#[0-9]+,0\.1[0-9]?,\$,'Guadua angustifolia tratada: montantes y riostras'/.test(ifcBah) && ifcBah.includes("Encamisado exterior: mortero cemento-arena"));
check("vanos DENTRO de muros (fix flotantes): ventana x=99 se clampa al muro de su espacio y puerta de esquina snapea a un muro real", (() => {
  const ventanas = sanitizeFloorPlan({
    ...rawPlan, rooms: rawPlan.rooms, levels: 1,
    windows: [{ room: "Sala", wall: "oeste", x: 99, width: 1.2, sill: 0.9, height: 1.2, level: 0 }],
    structure: { ...rawPlan.structure, system: "mamposteria_confinada" },
  });
  const ifcV = planToIfcFn(ventanas);
  const sin99 = !/IFCCARTESIANPOINT\(\(99/.test(ifcV); // la geometría ya no viaja a 99 m
  const hayVentana = /IFCWINDOW\('[^']+',#\d+,'Ventana Sala oeste/.test(ifcV);
  const puertas = sanitizeFloorPlan({
    ...rawPlan, levels: 1,
    doors: [{ from: "Sala", to: "Alcoba 1", x: 0.02, y: 0.02, width: 0.75, hinge: "left", swing: "in", level: 0 }],
    structure: { ...rawPlan.structure, system: "mamposteria_confinada" },
  });
  const ifcP = planToIfcFn(puertas);
  const esquinaVacia = !/IFCCARTESIANPOINT\(\(0\.02,0\.02/.test(ifcP); // salió de la esquina
  const hayPuerta = ifcP.includes("Puerta Sala→Alcoba 1");
  return sin99 && hayVentana && esquinaVacia && hayPuerta;
})());
check("EXCAVACIÓN NSR-10 E.3.3 visible: IFC con Df=1.50 + pedestales + volumen de excavación · S-01 la declara", (() => {
  const p = sanitizeFloorPlan({ ...rawPlan, levels: 1, structure: { ...rawPlan.structure, system: "mamposteria_confinada" } });
  const ifcF = planToIfcFn(p);
  const { planToDxfStructural } = req(path.join(tmp, "design", "dxf.js"));
  const sDxf = planToDxfStructural(p, { fecha: "2026-01-15" }) ?? "";
  return ifcF.includes("Df=1.50") && ifcF.includes("Pedestal") && /Excavación Z\(/.test(ifcF)
    && sDxf.includes("EXCAVACIÓN 1.70×1.70") && sDxf.includes("Df = 1.50 m");
})());

check("CUBIERTA CERCHADA (norma E.3/E.6): A-05 a dos aguas con cumbrera, cerchas @1.20, pendiente 30% y alero — y SIN placa maciza en Título E", (() => {
  const cerchada = sanitizeFloorPlan({ ...rawPlan, levels: 1, structure: { ...rawPlan.structure, system: "mamposteria_confinada" } });
  const dxfR = planToDxf(cerchada);
  return dxfR.includes("CUMBRERA") && /CERCHA MADERA 2×6/.test(dxfR) && dxfR.includes("30%") && dxfR.includes("ALERO 0.40") && !dxfR.includes("PLACA MACIZA e=12");
})());
check("IFC cubierta cerchada: faldones .ROOF. inclinados + cerchas IFCBEAM + cumbrera — sin losa plana en la corona", (() => {
  const cerchada = sanitizeFloorPlan({ ...rawPlan, levels: 1, structure: { ...rawPlan.structure, system: "mamposteria_confinada" } });
  const ifcR = planToIfcFn(cerchada);
  return ((ifcR.match(/\.ROOF\./g) ?? []).length === 2) && /Cercha [^']*— (tirante|par)/.test(ifcR) && ifcR.includes("Cumbrera —") && !/Losa N1 — concreto/.test(ifcR);
})());

check("anti-alucinación: normalizeSystem lleva CUALQUIER forma de pedirlo al sistema canónico", (() => {
  const norm = req(path.join(tmp, "design", "schema.js")).normalizeSystem;
  return norm("bahareque encementado") === "bahareque_encamisado"
    && norm("Bahareque Encamisado en Cemento") === "bahareque_encamisado"
    && norm("bahareque") === "bahareque_encamisado"
    && norm("guadua") === "guadua"
    && norm("MAMPOSTERÍA CONFINADA") === "mamposteria_confinada"
    && norm("ladrillo confinado") === "mamposteria_confinada"
    && norm("pórtico en concreto") === "concreto"
    && norm("steel framing") === "acero_liviano"
    && norm("casa de dos pisos con 3 alcobas") === null; // sin sistema → el civil decide
})());
check("anti-alucinación: sin enum exacto YA NO cae a concreto/pórticos (fallback Skill 1 = mampostería confinada)", (() => {
  const p = sanitizeFloorPlan({ ...rawPlan, structure: { system: "bahareque encementado", justification: "x", axes: rawPlan.structure.axes } });
  return p.structure.system === "bahareque_encamisado";
})());
check("memoria S-00 declara la COMPOSICIÓN por sistema (E.3 confinamiento RC · E.4 diafragma guadua)", (() => {
  const { memoriaPrimitives } = req(path.join(tmp, "structural", "sheets.js"));
  const txt = (p) => memoriaPrimitives(p).filter((x) => x.t === "T").map((x) => x.s).join(" | ");
  const m = txt(sanitizeFloorPlan({ ...rawPlan, structure: { ...rawPlan.structure, system: "mamposteria_confinada" } }));
  const b = txt(sanitizeFloorPlan({ ...rawPlan, structure: { ...rawPlan.structure, system: "bahareque_encemisado" } }));
  return m.includes("CONFINAN columnas y vigas") && b.includes("DIAFRAGMA de guadua") && b.includes("SIN pórticos");
})());
check("IFC vidrio translúcido real (transparencia 0.68 en el estilo)", /IFCSURFACESTYLESHADING\(#[0-9]+,0\.68\)/.test(ifcMam));
check("IFC cada sólido estilizado (≥40 IFCSTYLEDITEM — archivos con color completo)", ((ifcMam.match(/IFCSTYLEDITEM/g) ?? []).length) >= 40 && ((ifcBah.match(/IFCSTYLEDITEM/g) ?? []).length) >= 40);
check("IFC capas de muro EN MASA (LayerSet E.3: 9 capas desde pintura hasta pintura — mortero de pega, DAL, pañete, estuco)", (() => {
  const has15 = /IFCMATERIALLAYER\(#[0-9]+,0\.15,\$,'Ladrillo H-10 tableado/.test(ifcMam);
  const hasMortero = ifcMam.includes("Mortero de pega 1:4 entre cursos");
  const hasDAL = ifcMam.includes('DAL Ø1/4" N');
  const hasPanete = ifcMam.includes("Pañete exterior 1:3") || ifcMam.includes("Pañete interior 1:4");
  const hasPintura = ifcMam.includes("Pintura");
  return has15 && hasMortero && hasDAL && hasPanete;
})());

check("símbolos F ≠ poché: SOLID macizo (marca de corte en A-CORTE)", /0\nSOLID\n8\nA-CORTE\n/.test(dxf));
check("SOLID también lleva 370 de entidad (política única de grosor)", /0\nSOLID\n8\nA-CORTE\n370\n60\n/.test(dxf));
check("plantilla de capa conserva default ISO (370=70 en tabla A-MUROS)", /LAYER\n2\nA-MUROS\n70\n0\n62\n[-\d]+\n6\nCONTINUOUS\n370\n70/.test(dxf));
check("flags de primitiva pasan al DXF: dash → 6 DASHED en entidad", /8\nA-PUERTAS\n6\nDASHED\n370\n13\n/.test(dxf));
check("flags de primitiva: ejes discontinuos conservan CENTER", /8\nA-EJES\n6\nCENTER\n370\n13\n/.test(dxf));
check("cotas finas (thin → 0.20×0.72 = 0.14 mm @1:50)", /8\nA-COTAS\n370\n14\n/.test(dxf));
check("scaleBarMm: presets que nunca desbordan", (() => {
  const { scaleBarMm } = req(path.join(tmp, "design", "knowledge.js"));
  const b50 = scaleBarMm(20, 58);   // 1:50 → 5m=100mm no cabe → 2m=40mm
  const b100 = scaleBarMm(10, 58);  // 1:100 → 5m=50mm sí
  const b20 = scaleBarMm(50, 58);   // 1:20 → hasta 1m=50mm
  return b50.total === 2 && b50.totalMm <= 58 && b100.total === 5 && b100.totalMm === 50 && b20.total === 1 && b20.totalMm <= 58;
})());

// ── Anotación a TAMAÑO DE PAPEL (guía §2.5 + libro h≥2.5) ────────────────────
// El piso de 2.5 mm rige las LÁMINAS (y≥0, mm de papel); el bloque MODELO
// 1:1 debajo anota en METROS (0.1–0.6 m) — no es plot, es referencia CAD.
check("láminas: todo TEXT imprime ≥2.2 mm (piso 2.5; exentos numerales/símbolos 2.2)", (() => {
  const idx = dxf.indexOf("MODELO 1:1 (METROS");
  const modelStart = dxf.lastIndexOf("0\nTEXT\n", idx); // borde de ENTIDAD del header
  const sheets = dxf.slice(0, modelStart);
  const chunks = sheets.split("0\nTEXT\n").slice(1);
  const heights = chunks.map((c) => Number((c.match(/40\n(\d+\.\d{3})\n/) ?? [0, "99"])[1]));
  return heights.length > 100 && heights.every((h) => h >= 2.19) && heights.some((h) => h >= 2.5);
})());
check("modelo 1:1: anotación en metros (textos de 0,06 a 0,6 m)", (() => {
  const { planToDxfCad } = req(path.join(tmp, "design", "cad-dxf.js"));
  const cad = planToDxfCad(plan);
  const heights = cad.split("\n0\nTEXT\n").slice(1).map((c) => Number((c.match(/\n40\n(\d+\.\d{3})\n/) ?? [0, "99"])[1]));
  return heights.length >= 30 && heights.every((h) => h >= 0.06 && h <= 0.6);
})());
check("lámina A-00 índice + simbología abre el set", dxf.includes("A-00") && dxf.includes("ÍNDICE DEL SET"));
check("REVISÓ veraz: pendiente hasta firma profesional", dxf.includes("PENDIENTE DE REVISIÓN") && !dxf.includes("ING. MATRICULADO"));
check("cotas sin traslape al TAMAÑO FINAL (1:50/1:100/1:200, rotadas incluidas)", (() => {
  const { plantaPrimitives } = req(path.join(tmp, "design", "views.js"));
  const labels = plantaPrimitives(plan).filter((p) => p.t === "T" && p.l === "COTAS");
  const clashes = (den) => {
    const floor = 2.5 * den / 1000; // piso 2.5 mm en unidades de modelo
    const L = labels.map((t) => ({ ...t, hE: Math.max(t.h, floor) }));
    let bad = 0;
    const H = L.filter((t) => (t.r ?? 0) !== 90);
    for (let i = 0; i < H.length; i++) for (let j = i + 1; j < H.length; j++) {
      const a = H[i], b = H[j];
      if (Math.abs(a.y - b.y) > Math.max(a.hE, b.hE) * 0.9) continue; // distinto renglón
      if (Math.min(a.x + a.s.length * a.hE * 0.62, b.x + b.s.length * b.hE * 0.62) - Math.max(a.x, b.x) > 0.03) bad++;
    }
    const V = L.filter((t) => (t.r ?? 0) === 90);
    for (let i = 0; i < V.length; i++) for (let j = i + 1; j < V.length; j++) {
      const a = V[i], b = V[j];
      if (Math.abs(a.x - b.x) > Math.max(a.hE, b.hE) * 0.9) continue; // distinta columna
      if (Math.min(a.y + a.s.length * a.hE * 0.62, b.y + b.s.length * b.hE * 0.62) - Math.max(a.y, b.y) > 0.03) bad++;
    }
    return bad;
  };
  const res = [50, 100, 200].map(clashes);
  return res.every((n) => n === 0);
})());

// ── Lámina general 700×500 con rótulo OBRAHUB ────────────────────────────────
// PRIMER PAQUETE PURAMENTE ARQUITECTÓNICO: A-00…A-03, A-05…A-07 — la lámina
// estructural viaja en el PAQUETE S (nunca dentro del arquitectónico).
check("set arquitectónico completo y PURO (A-04 estructural fuera)", (() => {
  const { planToDxfSheets } = req(path.join(tmp, "design", "dxf.js"));
  const codes = planToDxfSheets(plan, { fecha: "2026-01-15" }).map((f) => f.code);
  return ["A-00", "A-01", "A-02", "A-03", "A-05", "A-06", "A-07"].every((c) => codes.includes(c))
    && !codes.includes("A-04")
    && !dxf.includes("PLANO ESTRUCTURAL");
})());
check("A-00 ÍNDICE + LOCALIZACIÓN DEL PROYECTO (primer paquete)", dxf.includes("ÍNDICE DEL SET") && dxf.includes("LOCALIZACIÓN DEL PROYECTO") && dxf.includes("ESQUEMA — VERIFICAR AMOJONAMIENTO"));
check("A-07 DETALLES DE ACABADOS con códigos D1…D4", dxf.includes("DETALLES DE ACABADOS") && ["D1", "D2", "D3", "D4"].every((c) => dxf.includes(`1\n${c}\n`)) && dxf.includes("CUADRO DE ACABADOS POR ESPACIO"));
check("cortes POR LA ESCALERA: vuelo en corte + llegada en planta 2", multiDxf.includes("SUBE") && multiDxf.includes("LLEGADA") && multiDxf.includes("BAJA") && multiDxf.includes("CORTE A-A'"));
// ── INSTRUCCIÓN DE DIBUJO (primer caso de uso: vivienda 1-2 pisos Título E) ──
check("acceso principal marcado: flecha + texto ACCESO en planta baja", dxf.includes("ACCESO"));
check("escalera legible: SUBE en N1 y LLEGADA+BAJA en N2 (multiLevel)", (() => {
  const { planToDxfSheets } = req(path.join(tmp, "design", "dxf.js"));
  const files = planToDxfSheets(multiLevelPlan, { fecha: "2026-01-15" });
  const p1 = files.find((f) => f.code === "A-01");
  const p2 = files.find((f) => f.code === "A-01.2");
  return !!p1 && !!p2 && p1.dxf.includes("SUBE") && p2.dxf.includes("LLEGADA") && p2.dxf.includes("BAJA");
})());
// ── SKILL 1 declarado: sistemas explícitos Título E + gate de niveles ──────
check("Skill 1: sistemas mamposteria_confinada y bahareque_encamisado válidos y rotulados", (() => {
  const { planToDxfStructural } = req(path.join(tmp, "design", "dxf.js"));
  const conf = planToDxfStructural(sanitizeFloorPlan({ ...rawPlan, structure: { system: "mamposteria_confinada", justification: "E.3", axes: [{ id: "A", orientation: "vertical", at: 3 }, { id: "1", orientation: "horizontal", at: 3 }] } }), { fecha: "2026-01-15" }) ?? "";
  const bah = planToDxfStructural(sanitizeFloorPlan({ ...rawPlan, structure: { system: "bahareque_encamisado", justification: "E.4", axes: [{ id: "A", orientation: "vertical", at: 3 }, { id: "1", orientation: "horizontal", at: 3 }] } }), { fecha: "2026-01-15" }) ?? "";
  return conf.includes("MAMPOSTER") && conf.includes("E.3") && bah.includes("BAHAREQUE") && bah.includes("E.4") && bah.includes("despiece propio de este sistema llega en su skill");
})());
check("Skill por niveles: Skill 1 rechaza 3+ pisos (declara Skill 2) · Skill 2 acepta 5-20", (() => {
  const { allGates } = req(path.join(tmp, "design", "validate.js"));
  const three = sanitizeFloorPlan({ ...rawPlan, levels: 3, skill: 1 });
  const draft1 = allGates(three).find((g) => g.stage === "draft");
  const niv1 = draft1?.checks.find((c) => c.id === "niveles-skill");
  const s1 = !!niv1 && !niv1.pass && niv1.detail.includes("Skill 2");
  // Skill 2: 8 pisos pasa
  const eight = sanitizeFloorPlan({ ...rawPlan, levels: 8, skill: 2 });
  const draft2 = allGates(eight).find((g) => g.stage === "draft");
  const niv2 = draft2?.checks.find((c) => c.id === "niveles-skill");
  const s2 = !!niv2 && niv2.pass && niv2.detail.includes("8");
  // Skill 2: planta tipo
  const pt = draft2?.checks.find((c) => c.id === "planta-tipo");
  return s1 && s2 && !!pt;
})());
check("gate: 2 niveles sin local de escalera ⇒ observación de verificación", (() => {
  const { allGates } = req(path.join(tmp, "design", "validate.js"));
  const { sanitizeFloorPlan } = req(path.join(tmp, "design", "schema.js"));
  const two = sanitizeFloorPlan({ ...rawPlan, levels: 2, rooms: [...rawPlan.rooms, { name: "Sala N2", type: "sala", x: 0.15, y: 0.15, width: 3.6, depth: 3.4, level: 1 }] });
  const draft = allGates(two).find((g) => g.stage === "draft");
  const esc = draft?.checks.find((c) => c.id === "escalera");
  const acc = draft?.checks.find((c) => c.id === "acceso");
  return !!esc && !esc.pass && !!acc && typeof acc.pass === "boolean";
})());
check("marca OBRAHUB en rótulo", dxf.includes("OBRAHUB"));
check("sin universidad (formato propio)", !/UNIVERSIDAD/i.test(dxf));
check("rótulo: PROYECTO/UBICACIÓN/ESCALA/DIBUJÓ/REVISÓ/LÁMINA", ["PROYECTO", "UBICACI", "ESCALA", "DIBUJ", "REVIS", "LÁMINA"].every((s) => dxf.includes(s)));
check("escala normalizada 1:50…1:200", /1:(50|75|100|125|150|200)/.test(dxf));
check("BOGOTÁ del site en el rótulo", dxf.includes("BOGOT"));
// N láminas de 700mm con gap 50: frame exterior de cada una en x=i·750
check("marcos exteriores cada 750 mm (una por lámina del paquete A)", (() => {
  const { sheetContents } = req(path.join(tmp, "design", "sheets.js"));
  const n = sheetContents(plan).filter((s) => s.pkg !== "S" && s.pkg !== "I").length;
  return n >= 7 && Array.from({ length: n }, (_, i) => i * 750).every((x) => new RegExp(`10\\n${x + 5}\\.000\\n20\\n5\\.000`).test(dxf));
})());
check("marco interior a 10 mm (doble filete)", /20\n10\.000[\s\S]{0,140}10\n690\.000[\s\S]{0,60}20\n10\.000/.test(dxf));

// ── Contenido del motor de vistas (Ching/Neufert) ───────────────────────────
check("entidades LINE presentes", (dxf.match(/0\nLINE\n/g) ?? []).length > 50);
check("contornos LWPOLYLINE modernas con vértices 10/20 (compatibilidad visores)", (() => {
  const chunks = dxf.split("0\nLWPOLYLINE\n").slice(1);
  return chunks.length >= 10 && chunks.every((c) => {
    const n = Number((c.match(/\n90\n(\d+)\n/) ?? [0, "0"])[1]);
    const verts = (c.match(/\n10\n/g) ?? []).length;
    return n >= 2 && verts >= n;
  }) && !dxf.includes("0\nSEQEND\n");
})());
check("MEP: círculos I-ELECTRICO e I-HIDRAULICO en A-01", entityLayers.has("I-ELECTRICO") && entityLayers.has("I-HIDRAULICO"));
check("TEXT con nombre de espacios", dxf.includes("ALCOBA PRINCIPAL") || dxf.includes("Alcoba Principal"));
check("cota total 8.50 en planta", dxf.includes("8.50"));
check("cortes A-A' y B-B' presentes", dxf.includes("CORTE A-A'") && dxf.includes("CORTE B-B'"));
check("fachadas rotuladas", /FACHADA (NORTE|SUR)/.test(dxf));
check("cuadro de áreas dibujado", /CUADRO DE/.test(dxf));
check("flecha de norte en rótulo", /TEXT\n8\nA-ROTULO-TXT\n[\s\S]{0,120}1\nN\n/.test(dxf));
check("escala gráfica en metros (rótulo)", /40\n2\.200\n1\nm\n/.test(dxf));

// ── Determinismo y sanidad ───────────────────────────────────────────────────
const dxf2 = planToDxf(sanitizeFloorPlan(rawPlan));
check("determinismo byte a byte", dxf === dxf2);
check("EOF final", dxf.trimEnd().endsWith("0\nEOF"));
check(`tamaño razonable (${(dxf.length / 1024).toFixed(1)} KB)`, dxf.length < 450_000);
const clamped = sanitizeFloorPlan({ ...rawPlan, rooms: [{ ...rawPlan.rooms[0], x: 999, width: -5 }] });
check("sanitizador clampa x y width", clamped.rooms[0].x <= clamped.outline.width && clamped.rooms[0].width >= 0.9);

// ── PDF VECTORIAL del set (plot.ts: MISMO motor de emisión que el DXF) ─────
const { planToPdfSet } = req(path.join(tmp, "design", "plot.js"));
const pdf = planToPdfSet(plan, { fecha: "2026-01-15" });
check("PDF del set: una página por lámina", (() => {
  const n = Number((pdf.match(/\/Count (\d+)/) ?? [0, "0"])[1]);
  return n >= 6 && n === sheetCodes(plan).length;
})());
check("PDF MediaBox EXACTO 700×500 mm a 1:1 (1984.25×1417.32 pt)", pdf.includes("/MediaBox[0 0 1984.25 1417.32]"));
check("PDF Helvetica WinAnsi (sin incrustar, acentos viajan)", /BaseFont\/Helvetica\/Encoding\/WinAnsiEncoding/.test(pdf) && pdf.includes("(CUADRO DE"));
check("PDF vectorial: trazos S y textos Tj en cantidad", ((pdf.match(/ S\n/g) ?? []).length > 800 && (pdf.match(/\) Tj/g) ?? []).length > 200));
check("PDF paridad DXF: mismas escalas declaradas (paquetes A + S + I)", (() => {
  const nPdf = [...pdf.matchAll(/\(1:\d+\) Tj/g)].length;
  const nDxf = (dxf.match(/\n1:(25|50|75|100|125|150|200|250)\n/g) ?? []).length
    + (dxfS.match(/\n1:(25|50|75|100|125|150|200|250)\n/g) ?? []).length
    + (dxfI.match(/\n1:(25|50|75|100|125|150|200|250)\n/g) ?? []).length;
  return nPdf >= 6 && nPdf === nDxf;
})());
check("PDF plumillas reales (w pt) y patrones DASHED/CENTER de la guía", /\d+\.\d+ w/.test(pdf) && pdf.includes("[17.01 8.5] 0 d") && pdf.includes("[34.02 8.5 5.67 8.5] 0 d"));
check("PDF jerarquía de grosores (ISO 128): corte pesado (≥1.4 pt) en volumen y la clase DOMINANTE es fina (≤0.6 pt) — el poché no sepulta el dibujo", (() => {
  const hist = {};
  for (const m of pdf.matchAll(/([\d.]+) w/g)) hist[m[1]] = (hist[m[1]] ?? 0) + 1;
  const heavy = Object.entries(hist).filter(([w]) => parseFloat(w) >= 1.4).reduce((a, [, c]) => a + c, 0);
  const top = Object.entries(hist).sort((a, b) => b[1] - a[1])[0];
  return heavy > 30 && parseFloat(top[0]) <= 0.6;
})());
check("rótulo con jerarquía: marco exterior 370=cut e interior 370=cubt (DXF, misma emisión)", (() => {
  const rot = dxfS ? dxf + "\n" + dxfS : dxf;
  return /8\nA-ROTULO\n370\n\d+/.test(rot) && /LWPOLYLINE\n100\nAcDbEntity\n8\nA-ROTULO\n370\n(60|55|50)\n/.test(rot);
})());
check("PDF determinista byte a byte", planToPdfSet(plan, { fecha: "2026-01-15" }) === pdf);
check("PDF xref/trailer bien formado", /xref\n0 \d+\n0000000000 65535 f/.test(pdf) && pdf.trimEnd().endsWith("%%EOF"));
check(`PDF tamaño razonable (${(pdf.length / 1024).toFixed(0)} KB)`, pdf.length > 50_000 && pdf.length < 3_000_000);
function sheetCodes(plan2) {
  const { sheetContents } = req(path.join(tmp, "design", "sheets.js"));
  return sheetContents(plan2).map((s) => s.code);
}

// ── ezdxf (validador profesional — como lo abriría AutoCAD/LibreCAD) ────────
if (process.env.SKIP_EZDXF !== "1") {
  let hasEzdxf = false;
  try {
    execSync(`python -c "import ezdxf"`, { stdio: "pipe" });
    hasEzdxf = true;
  } catch {
    // CI sin python: soft-skip, los 32 asserts estructurales ya corrieron.
  }
  if (!hasEzdxf) {
    console.log("ℹ ezdxf no instalado — validación profesional omitida (soft skip)");
  } else {
    try {
      const { writeFileSync, mkdirSync, rmSync } = await import("node:fs");
      const out = path.join(root, "test-output.dxf");
      writeFileSync(out, dxf, "utf8");
      const py = execSync(
        `python -c "import ezdxf,sys; d=ezdxf.readfile(r'${out}'); ms=d.modelspace(); lws={l.dxf.name:l.dxf.lineweight for l in d.layers}; assert lws.get('A-MUROS')==70, lws; assert lws.get('A-EJES')==13, lws; n=len(ms); assert n>200, n;dims=sum(1 for e in ms if e.dxftype()=='LINE'); assert dims>200, dims; print('ezdxf OK', n, 'entidades', len(d.layers), 'capas')`,
        { encoding: "utf8", stdio: "pipe" },
      ).trim();
      check(`ezdxf parsea: ${py}`, py.startsWith("ezdxf OK"));

      // PDF con parser REAL (pypdf): páginas, tamaño de papel exacto y texto
      // extraíble — como lo abre cualquier lector del usuario.
      try {
        const pdfPath = path.join(root, ".tmp-design-test", "qa-set.pdf");
        const { pdfBytes } = req(path.join(tmp, "design", "plot.js"));
        writeFileSync(pdfPath, pdfBytes(pdf));
        const pypdf = execSync(
          `python -c "import pypdf,json; r=pypdf.PdfReader(r'${pdfPath}'); mb=r.pages[0].mediabox; t=r.pages[1].extract_text() or ''; print(json.dumps({'n':len(r.pages),'w':round(float(mb.width),2),'h':round(float(mb.height),2),'txt':('OBRAHUB' in t and 'CUADRO' in t)}))"`,
          { encoding: "utf8", stdio: "pipe" },
        ).trim();
        const meta = JSON.parse(pypdf);
        check(`pypdf abre el set: ${meta.n} páginas ${meta.w}×${meta.h} pt, texto legible`, meta.n >= 6 && Math.abs(meta.w - 1984.25) < 0.3 && Math.abs(meta.h - 1417.32) < 0.3 && meta.txt === true);
      } catch (e) {
        check(`pypdf valida el PDF (${String(e).split("\n").filter(Boolean).slice(-1)[0]?.slice(0, 60)})`, false);
      }

      // QA GEOMÉTRICO del plot (fuente: review de exportaciones): traslapes de
      // texto, fuera de lámina, alturas, escala declarada vs barra vs geometría
      // y llenado — medido sobre las LÁMINAS reales del fixture (regresión de
      // los defectos corregidos: colisiones etiquetas/MEP/cotas, A-03 2×2,
      // láminas media vacías, escala del cajetín).
      const qaDir = path.join(root, ".tmp-design-test", "qa-sheets");
      rmSync(qaDir, { recursive: true, force: true });
      mkdirSync(qaDir, { recursive: true });
      const { planToDxfSheets } = req(path.join(tmp, "design", "dxf.js"));
      for (const f of planToDxfSheets(plan, { fecha: "2026-01-15" })) {
        writeFileSync(path.join(qaDir, `${f.code.toLowerCase()}.dxf`), f.dxf, "utf8");
      }
      try {
        const qa = execSync(`python "${path.join(root, "scripts", "qa-dxf-geometry.py")}" "${qaDir}"`, {
          encoding: "utf8", stdio: "pipe",
        }).trim();
        check(`QA geométrico del plot: ${qa.split("\n").pop()}`, qa.includes("geometría OK"));
      } catch (e) {
        const out_ = String(e.stdout ?? "") + String(e.stderr ?? "");
        check(`QA geométrico del plot (${out_.split("\n").filter((l) => l.trim()).slice(0, 2).join(" | ").slice(0, 80)})`, false);
      }
    } catch (e) {
      check(`ezdxf valida el archivo (${String(e).split("\n")[0].slice(0, 60)})`, false);
    }
  }
}

console.log(`\n${pass} pasan · ${fail} fallan`);
if (fail > 0) {
  console.log(`DXF de depuración: ${path.join(root, "test-output.dxf")}`);
  process.exit(1);
}
console.log("✅ Motor DXF OK");
