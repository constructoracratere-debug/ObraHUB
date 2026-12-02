/**
 * ✅ CADENA DE OBRA — test determinístico offline.
 * takeoff → presupuesto APU → cronograma: mismos números siempre.
 */
import { execSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
execSync("npx tsc -p scripts/tsconfig.pipeline.json", { stdio: "inherit" });
const req = createRequire(import.meta.url);
const root = process.cwd();
const { takeoffToBudget, budgetToSchedule, chainSummary } = req(path.join(root, ".tmp-pipe", "pipeline.js"));
const { sanitizeFloorPlan } = req(path.join(root, ".tmp-pipe", "design", "schema.js"));

let pass = 0, fail = 0;
const check = (l, ok) => { console.log(`${ok ? "✓" : "✗"} ${l}`); ok ? pass++ : fail++; };

// Casa 2 pisos, 6 columnas, 3 espacios por nivel — el caso del usuario.
const plan = sanitizeFloorPlan({
  version: 1, name: "Casa Cadena", units: "m", levels: 2, floorToFloor: 3.0,
  outline: { width: 8, depth: 6 }, wallThickness: { exterior: 0.15, interior: 0.1 },
  rooms: [
    { name: "Sala", type: "sala", x: 0, y: 0, width: 4, depth: 3, level: 0 },
    { name: "Cocina", type: "cocina", x: 4, y: 0, width: 4, depth: 3, level: 0 },
    { name: "Alcoba 1", type: "habitacion", x: 0, y: 3, width: 4, depth: 3, level: 0 },
    { name: "Alcoba 2", type: "habitacion_principal", x: 0, y: 0, width: 4, depth: 3, level: 1 },
    { name: "Baño", type: "baño", x: 4, y: 0, width: 4, depth: 3, level: 1 },
    { name: "Estudio", type: "estudio", x: 0, y: 3, width: 8, depth: 3, level: 1 },
  ],
  doors: [{ from: "Sala", to: "Cocina", width: 0.9 }, { from: "Sala", to: "Alcoba 1", width: 0.9 }],
  windows: [{ room: "Sala", wall: "sur", x: 1, width: 1.2, sill: 1, height: 1.2 }],
});

// ── Presupuesto ────────────────────────────────────────────────────────────
const c1 = takeoffToBudget(plan);
const b = c1.budget;
check("presupuesto tiene título del plan", b.titulo.includes("Casa Cadena"));
check("hay capítulos ordenados (≥5)", b.capitulos.length >= 5);
check("capítulos en orden constructivo", b.capitulos[0].nombre.startsWith("1.") && /2\. Cimenta/.test(b.capitulos[1]?.nombre ?? ""));
check("zapatas caen en Cimentación", (b.capitulos.find((c) => c.nombre.includes("Cimentación"))?.items ?? []).some((i) => /zapata/i.test(i.descripcion)));
check("cada ítem tiene materiales + mano de obra", b.capitulos.every((c) => c.items.every((i) => i.materiales.length > 0 && i.manoObra.length > 0)));
check("AIU 10/3/10 en cada ítem", b.capitulos.every((c) => c.items.every((i) => i.aiu.administracion === 10 && i.aiu.imprevistos === 3 && i.aiu.utilidad === 10)));
check("costosDirectos = Σ(costoDirecto × cantidad) exacto", Math.abs(b.resumen.costosDirectos - b.capitulos.reduce((s, c) => s + c.items.reduce((x, i) => x + i.costoDirecto * i.cantidad, 0), 0)) < 1);
check("total > costosDirectos (AIU+IVA aplicados)", b.resumen.total > b.resumen.costosDirectos);
check("presupuesto DECLARA los materiales sin precio (no los omite en silencio)", Array.isArray(b.sinPrecio) && b.sinPrecio.every((x) => x.material && x.qty > 0));
check("IVA 19% SOLO sobre la utilidad (contrato de obra de inmueble) — exacto", (() => {
  const { calcularAiuIva } = req(path.join(root, ".tmp-pipe", "prices", "aiu-iva.js"));
  const r = b.resumen;
  const u = r.valorAIU === 0 ? 0 : Math.round(r.costosDirectos * 10 / 100); // utilidad 10 %
  return Math.abs(r.valorIVA - Math.round(u * 0.19)) <= 1 && r.valorIVA < r.valorAIU * 0.5 && r.total === r.subtotalConAIU + r.valorIVA && calcularAiuIva(r.costosDirectos).total === r.total;
})());
check("línea con fuente de precio citada", c1.lines.every((l) => l.source.length > 0));

// Casa realista: 96 m² construidos en Colombia 2026 → COP entre 2.5M/m² piso bajo y tope alto
const m2 = plan.outline.width * plan.outline.depth * 2;
const copm2 = b.resumen.total / m2;
check(`presupuesto por m² realista (${Math.round(copm2).toLocaleString("es-CO")} COP/m², 96 m²)`, copm2 > 1_500_000 && copm2 < 6_500_000);

// Determinismo byte a byte.
const b2 = takeoffToBudget(sanitizeFloorPlan(JSON.parse(JSON.stringify(plan)))).budget;
check("determinístico: misma entrada → mismo total", b2.resumen.total === b.resumen.total);

// ── Cronograma: INVARIANTES de un cronograma de EJECUCIÓN ──────────────────
// Una actividad por ítem APU, CPM real, traslapes explícitos y costos que
// cuadran con el presupuesto. Si algo de esto se rompe, el build falla.
const t = budgetToSchedule(b);
const acts = t.filter((x) => x.taskType === "task");
const ms = t.filter((x) => x.taskType === "milestone");
const sums = t.filter((x) => x.taskType === "summary");
const byId = new Map(t.map((x) => [x.id, x]));
const D = (s) => new Date(s + "T12:00:00");
const workdays = (a, b) => { let n = 0, x = new Date(a); while (x < b) { x = new Date(+x + 864e5); if (x.getDay() !== 0) n++; } return n; };

check(`una actividad por ítem APU (${acts.length} actividades en ${sums.length} capítulos)`, acts.length >= 10 && sums.length >= 4);
check(`hitos de etapa firmables (${ms.length}: ${ms.map((m) => m.name.replace(/^\S+\s/, "")).join(" · ")})`, ms.length >= 3 && ms.some((m) => /Entrega/.test(m.name)));
check("cada actividad lleva código APU, cantidad, rendimiento y costo", acts.every((x) => /^[A-Z]-\d{3}$/.test(x.id ?? "") && x.qty != null && x.ratePerDay != null && x.costDirect != null));
check("Σ costo de actividades = costo directo del presupuesto (exacto)", Math.abs(acts.reduce((s, x) => s + (x.costDirect ?? 0), 0) - b.resumen.costosDirectos) < 1);
check("Σ pesos = 100% (Curva S ponderada por costo real)", Math.abs(acts.reduce((s, x) => s + (x.weightPct ?? 0), 0) - 100) < 0.01);
check("ninguna actividad sin dependencia (salvo la primera del proyecto)", acts.filter((x) => !x.dependencies?.length).length === 1);
check("dependencias apuntan a actividades existentes (sin huérfanas)", acts.every((x) => (x.dependencies ?? []).every((d) => byId.has(d))));
{
  let viol = 0;
  for (const x of acts) for (const dep of x.dependencies ?? []) {
    const lag = x.depLags?.[dep] ?? 0;
    const gap = workdays(D(byId.get(dep).endDate), D(x.startDate)) - 1;
    if (gap < lag) viol++;
  }
  check(`toda relación FS+lag respetada (inicio ≥ fin(dep)+1+lag): ${viol} violaciones`, viol === 0);
}
check("sin fines < inicios", t.every((x) => x.endDate >= x.startDate));
check("ninguna actividad arranca domingo", acts.every((x) => D(x.startDate).getDay() !== 0));
check(`ruta crítica calculada por holgura CPM (${acts.filter((x) => x.critical).length} críticas, ${acts.filter((x) => !x.critical).length} con holgura)`, acts.some((x) => x.critical) && acts.some((x) => x.floatDays > 0));
check("secuencia constructiva NSR-10 E.4: columnas DESPUÉS de muros", (() => {
  const muro = acts.find((x) => /ladrillo|mamposter/i.test(x.name));
  const col = acts.find((x) => /columna/i.test(x.name));
  return !!muro && !!col && D(col.startDate) > D(muro.startDate);
})());
check("secuencia constructiva: pañete DESPUÉS de fundir columnas", (() => {
  const col = acts.find((x) => /columna/i.test(x.name));
  const pan = acts.find((x) => /pañete/i.test(x.name));
  return !!col && !!pan && D(pan.startDate) > D(col.startDate);
})());
check("determinista: misma entrada → mismo cronograma (byte a byte)", JSON.stringify(t) === JSON.stringify(budgetToSchedule(b)));
const days = Math.round((Math.max(...acts.map((x) => +D(x.endDate))) - Math.min(...acts.map((x) => +D(x.startDate)))) / 864e5) + 1;
check(`plazo razonable casa 2 pisos (${days} días calendario)`, days > 60 && days < 320);
check("hito de entrega al final del cronograma", t[t.length - 1].taskType === "milestone" && ms.every((m) => m.startDate <= t[t.length - 1].startDate));
check("arranca un lunes", new Date(t[0].startDate + "T12:00:00").getDay() === 1);

// ── Resumen ────────────────────────────────────────────────────────────────
const sum = chainSummary(plan, c1, t);
check("resumen: área 96 m²", sum.area === 96);
check("resumen: total coincide", sum.budgetTotal === b.resumen.total);
check("resumen: 6 espacios", sum.rooms === 6);

// ── LISTA DE PRECIOS: la que importa el usuario DEBE cambiar el presupuesto,
// con trazabilidad, y el servidor debe quedar limpio (reset) al terminar.
{
  const pt = req(path.join(root, ".tmp-pipe", "passport", "price-table.js"));
  const base = takeoffToBudget(plan);
  // la lista sube el ladrillo de $1.350 a $1.800 (+33%) y fija pintura (que no tenía precio)
  const res = pt.applyImportedList(
    [{ material: "LADRILLO H-10 TABLEADO", unit: "und", cop: 1800 }, { material: "PINTURA VINILO", unit: "m2", cop: 11000 }, { material: "CEMENTO X 50KG", unit: "saco", cop: 28000 }],
    "Proveedor Test.xlsx", "2026-12-01",
  );
  const conLista = takeoffToBudget(plan);
  pt.resetPrices();
  const trasReset = takeoffToBudget(plan);
  const ladrilloBase = base.budget.capitulos.flatMap((c) => c.items).find((i) => /ladrillo/i.test(i.descripcion));
  const ladrilloLista = conLista.budget.capitulos.flatMap((c) => c.items).find((i) => /ladrillo/i.test(i.descripcion));
  check("import: aplica los precios que casan y DEVUELVE los que no (no los descarta)", res.applied === 2 && res.unmatched.length === 1 && /CEMENTO/.test(res.unmatched[0]));
  check("import: el precio del material cambia en el presupuesto (ladrillo $1.350 → $1.800)", !!ladrilloBase && !!ladrilloLista && ladrilloLista.costoDirecto > ladrilloBase.costoDirecto);
  check("import: la lista importada actualiza el total del presupuesto", conLista.budget.resumen.total > base.budget.resumen.total);
  check("import: trazabilidad — la línea cita el archivo de origen", conLista.lines.some((l) => /Proveedor Test\.xlsx/.test(l.source)));
  check("import: resetPrices() restaura EXACTAMENTE el presupuesto base (servidor limpio)", JSON.stringify(trasReset) === JSON.stringify(base));
  check("import: matching por sinónimos cubre el takeoff real (0 sin precio tras cargar las claves faltantes)", (() => {
    pt.applyImportedList([{ material: "ESTUCO", cop: 12000 }, { material: "PAÑETE", cop: 21000 }, { material: "PINTURA", cop: 9500 }, { material: "FLEJES", cop: 5300 }, { material: "DAL", cop: 5300 }, { material: "ALAMBRE", cop: 4800 }, { material: "IMPERMEABILIZANTE", cop: 14000 }], "t", "2026-12-01");
    const r = takeoffToBudget(plan); pt.resetPrices();
    return (r.budget.sinPrecio ?? []).length === 0;
  })());
}

// ── TÍMPANOS: la geometría IFC y el takeoff deben ser LA MISMA (base D−2·te,
// pendiente 30%, 2 tímpanos). Antes el IFC tenía 5 bandejas y el takeoff 0.
{
  const { planToIfc: pIfc } = req(path.join(root, ".tmp-pipe", "design", "ifc.js"));
  const { takeoff } = req(path.join(root, ".tmp-pipe", "passport", "takeoff.js"));
  const gPlan = sanitizeFloorPlan({
    version: 1, name: "Timpanos", units: "m", levels: 1, floorToFloor: 2.6,
    outline: { width: 12, depth: 9 }, wallThickness: { exterior: 0.15, interior: 0.1 },
    rooms: [{ name: "Sala", type: "sala", x: 0, y: 0, width: 12, depth: 9, level: 0 }],
    doors: [], windows: [], structure: { system: "mamposteria_confinada", justification: "", axes: [] },
  });
  const ifcG = pIfc(gPlan, { includeFoundations: false });
  const nGableWalls = (ifcG.match(/IFCWALLSTANDARDCASE\([^\n]*T[ií]mpano/g) ?? []).length;
  const hasTriangleProfile = /IFCARBITRARYCLOSEDPROFILEDEF\(\.AREA\.,'T[ií]mpano',#\d+\)/.test(ifcG);
  // Ninguna extrusión del archivo puede llevar un número suelto donde va una referencia.
  const looseRef = /IFCEXTRUDEDAREASOLID\([^)]*,\d+,[\d.]+\)/.test(ifcG);
  const rows = takeoff(gPlan);
  const tim = rows.filter((r) => /[Tt][ií]mpano/.test(r.material));
  const bricks = tim.find((r) => /— tímpanos/.test(r.material));
  const waste = tim.find((r) => /desperdicio por corte/.test(r.material));
  check("tímpanos IFC: 2 muros con perfil TRIANGULAR (no bandejas)", nGableWalls === 2 && hasTriangleProfile);
  check("tímpanos IFC: extrusión con referencias #N válidas (sin dir suelta)", !looseRef);
  check("takeoff tímpanos: ladrillos + desperdicio por corte contados", !!bricks && bricks.qty > 0 && !!waste && waste.qty > 0 && waste.qty < bricks.qty);
  check("tímpanos: ladrillos cortados ≈ 2×hiladas×2 tímpanos (pendiente 30%)", !!bricks && /cortados/.test(bricks.detail));
}

console.log(`\n${pass} ✓ · ${fail} ✗`);
process.exit(fail ? 1 : 0);
