/**
 * EL KIT MANDA — pruebas de que el plano del kit se conserva y alimenta todo.
 *   npx tsx scripts/test-kit-chain.mts
 */
import assert from "node:assert/strict";
import { sanitizeApuBudget, escenariosDe } from "../lib/budget";
import { isInternalMemory } from "../lib/memories";
import { measurePlan, planMeasuresText, kitMeasuresText } from "../lib/kit-measures";
import { matchPriceKey } from "../lib/passport/price-table";
import { takeoff } from "../lib/passport/takeoff";
import { takeoffToBudget } from "../lib/pipeline";
import { sanitizeFloorPlan, type FloorPlan } from "../lib/design/schema";

let n = 0;
const ok = (name: string, fn: () => void | Promise<void>) => { void Promise.resolve(fn()).then(() => { n++; console.log(`  ✓ ${name}`); if (n === TOTAL) { console.log(`
${n} pruebas OK`); } }); };

const plan = sanitizeFloorPlan({
  version: 2, name: "Casa Kit", units: "m", levels: 2, floorToFloor: 3.0,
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
} as unknown as Parameters<typeof sanitizeFloorPlan>[0]);

// ── Escenarios de precio ──────────────────────────────────────────────────
const inventado = {
  titulo: "Pintura",
  capitulos: [{
    nombre: "8. Acabados",
    items: [{
      codigo: "A-01", descripcion: "Pintura vinílica interior en muros", unidad: "m²", cantidad: 100,
      materiales: [{ name: "Pintura vinílica", unit: "galón", qty: 0.04, unitPrice: 120000, subtotal: 4800, source: "Base ObraHub" }],
      manoObra: [{ name: "Pintor", unit: "día", qty: 0.033, unitPrice: 170000, subtotal: 5610, source: "Base ObraHub" }],
      equipos: [],
      costoDirecto: 10410, aiu: { administracion: 10, imprevistos: 3, utilidad: 10 },
      precioUnitarioTotal: 12492, subtotal: 1249200,
      // lo que escribe la IA: montos que no cuadran con nada
      escenarios: [
        { nombre: "Estándar", descripcion: "", costoDirecto: 9960, precioUnitarioTotal: 12151, subtotal: 489000000 },
        { nombre: "Económico", descripcion: "", costoDirecto: 8500, precioUnitarioTotal: 10370, subtotal: 2074000 },
        { nombre: "Premium", descripcion: "", costoDirecto: 25000, precioUnitarioTotal: 900000, subtotal: 9800000000 },
      ],
    }],
  }],
  resumen: { costosDirectos: 0, aiuTotal: 23, valorAIU: 0, subtotalConAIU: 0, iva: 19, valorIVA: 0, total: 0 },
} as unknown as Parameters<typeof sanitizeApuBudget>[0];

ok("el escenario Estándar es EXACTAMENTE el precio del ítem (ni un peso de diferencia)", () => {
  const it = sanitizeApuBudget(inventado).capitulos[0].items[0];
  const est = it.escenarios!.find((e) => e.nombre === "Estándar")!;
  assert.equal(est.costoDirecto, it.costoDirecto);
  assert.equal(est.precioUnitarioTotal, it.precioUnitarioTotal);
  assert.equal(est.subtotal, it.subtotal);
});
ok("los montos inventados por la IA no llegan a la pantalla", () => {
  const it = sanitizeApuBudget(inventado).capitulos[0].items[0];
  for (const e of it.escenarios!) assert.ok(e.subtotal < it.subtotal * 2, `${e.nombre}: ${e.subtotal}`);
});
ok("Económico y Premium se mueven 10 % abajo y 25 % arriba del cálculo", () => {
  const it = sanitizeApuBudget(inventado).capitulos[0].items[0];
  const eco = it.escenarios!.find((e) => e.nombre === "Económico")!;
  const pre = it.escenarios!.find((e) => e.nombre === "Premium")!;
  assert.equal(eco.subtotal, Math.round(it.precioUnitarioTotal * 0.9) * 100);
  assert.equal(pre.subtotal, Math.round(it.precioUnitarioTotal * 1.25) * 100);
  assert.ok(eco.subtotal < it.subtotal && pre.subtotal > it.subtotal);
});
ok("el primer escenario (el que la pantalla marca como activo) siempre es Estándar", () => {
  assert.equal(sanitizeApuBudget(inventado).capitulos[0].items[0].escenarios![0].nombre, "Estándar");
  assert.equal(escenariosDe({ costoDirecto: 1000, precioUnitarioTotal: 1230, subtotal: 12300, cantidad: 10 })[0].nombre, "Estándar");
});

// ── El kit no es una nota: no se lista ni se borra ────────────────────────
ok("el plano del kit y la sesión del diseño NO son notas del proyecto", () => {
  assert.equal(isInternalMemory('KIT::{"name":"Kit de obra","plan":{}}'), true);
  assert.equal(isInternalMemory('DSGN::{"plan":{"version":2}}'), true);
  assert.equal(isInternalMemory("El cliente paga a 30 días"), false);
  assert.equal(isInternalMemory(""), false);
});

// ── Medidas del plano ─────────────────────────────────────────────────────
const m = measurePlan(plan);
ok("área construida = planta × niveles, y suma de interiores del plano", () => {
  assert.equal(m.builtM2, 96);
  assert.equal(m.footprintM2, 48);
  assert.equal(m.perimeterM, 28);
  assert.equal(m.interiorM2, 84);
  assert.equal(m.levels, 2);
});
ok("muros: exteriores + divisiones interiores × altura × niveles, y vanos descontados", () => {
  // perímetro 28 + divisiones (Σ ancho+fondo)/2 = 23 → 51 m × 3 m × 2 niveles
  assert.equal(m.wallGrossM2, 306);
  // puertas añadidas por el sanitizador incluidas: el neto nunca supera el bruto
  assert.ok(m.openingsM2 > 0 && m.wallNetM2 < m.wallGrossM2);
  assert.equal(m.wallNetM2, Math.round((m.wallGrossM2 - m.openingsM2) * 100) / 100);
});
ok("el texto trae TODAS las dimensiones: planta, niveles, áreas por espacio, muros y vanos", () => {
  const t = planMeasuresText(m);
  for (const s of ["Casa Kit", "8 m × 6 m", "96 m²", "Sala 12 m²", "Alcoba 2 12 m²", "Estudio 24 m²", "306 m² de muro bruto", "28 m", "puerta(s)", "ventana(s)", "nivel 2"]) {
    assert.ok(t.includes(s), `falta "${s}"`);
  }
});
ok("sin plano válido en el kit no se inventan medidas", () => {
  assert.equal(kitMeasuresText(null), null);
  assert.equal(kitMeasuresText({ version: 1 }), null);
  assert.equal(kitMeasuresText({ version: 2, rooms: [] }), null);
  assert.ok((kitMeasuresText(JSON.parse(JSON.stringify(plan))) ?? "").includes("96 m²"));
});

// ── Presupuesto medido: precios y unidades ────────────────────────────────
ok("el precio casa con la unidad en que se mide: pañete en m² → $/m² (antes caía en el mortero por m³)", () => {
  assert.equal(matchPriceKey("Pañete mortero 1:4", "m2"), "Pañete");
  assert.equal(matchPriceKey("Mortero de pega 1:4", "m3"), "Mortero de pega");
  assert.equal(matchPriceKey("Ladrillo H-10 tableado", "und"), "Ladrillo");
  // sin unidad se conserva el sinónimo más largo
  assert.equal(matchPriceKey("Estuco interior"), "Estuco");
});
ok("ninguna partida del presupuesto medido cuesta más que el 25 % del total (ninguna se dispara)", () => {
  const b = takeoffToBudget(plan).budget;
  const total = b.resumen.total;
  for (const c of b.capitulos) for (const it of c.items) assert.ok(it.subtotal < total * 0.25, `${it.descripcion}: ${it.subtotal}`);
  assert.equal(b.resumen.ivaBase, "utilidad");
  assert.equal(b.resumen.valorIVA, Math.round(b.resumen.costosDirectos * 0.1 * 0.19));
});
ok("la pintura y el estuco se miden en m², el acero DAL en kg y siempre hay cubierta", () => {
  const ls = takeoff(plan);
  assert.ok(ls.filter((l) => /pintura|estuco|pa[nñ]ete/i.test(l.material)).every((l) => l.unit === "m2"));
  assert.equal(ls.find((l) => /acero horizontal DAL/i.test(l.material))?.unit, "kg");
  assert.ok(ls.some((l) => l.category === "cubiertas"));
  // ningún material repetido con la misma unidad
  const keys = ls.map((l) => `${l.category}|${l.material}|${l.unit}`);
  assert.equal(new Set(keys).size, keys.length);
});

const TOTAL = 12;
