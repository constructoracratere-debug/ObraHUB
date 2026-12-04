/**
 * Pruebas de la cadena DIMENSIÓN 5 → 4: la duración de cada actividad sale de la
 * mano de obra del propio presupuesto (días-hombre ÷ cuadrilla), no de una tabla.
 *   npx tsx scripts/test-schedule-from-apu.mts
 */
import assert from "node:assert/strict";
import type { APUBudget, APULineItem } from "../lib/budget";
import { budgetToSchedule } from "../lib/pipeline";

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log(`  ✓ ${name}`); };

const line = (name: string, qty: number, unit = "día"): APULineItem => ({ name, unit, qty, unitPrice: 0, subtotal: 0 });
const mk = (desc: string, labor: APULineItem[], qty = 50, unit = "m²", equipos: APULineItem[] = []): APUBudget => ({
  titulo: "t",
  capitulos: [{ nombre: "Acabados", items: [{ codigo: "1.1", descripcion: desc, unidad: unit, cantidad: qty, materiales: [], manoObra: labor, equipos, costoDirecto: 1000, aiu: { administracion: 10, imprevistos: 3, utilidad: 10 }, precioUnitarioTotal: 0, subtotal: 0 }] }],
  resumen: {} as APUBudget["resumen"],
});
const S = new Date("2026-12-07T12:00:00"); // lunes
type Opts = Parameters<typeof budgetToSchedule>[2];
const first = (b: APUBudget, o?: Opts) => budgetToSchedule(b, S, o).find((t) => t.taskType === "task")!;

console.log("\nDIMENSIÓN 5 → 4 · la duración sale del APU");

ok("pintar 50 m² (pintor 0,033 + ayudante 0,033 día/m²) = 2 días: 1,67 redondeado", () => {
  const t = first(mk("Pintura vinílica en paredes", [line("Pintor profesional", 0.0333), line("Ayudante", 0.0333)]));
  assert.equal(t.durationDays, 2);
  assert.match(t.description!, /según el presupuesto/);
  assert.match(t.description!, /cuadrilla de 2/);
});

ok("la cuadrilla es la composición del APU (1 pintor + 2 ayudantes = 3), no siempre 1", () => {
  assert.match(first(mk("Pintura en paredes", [line("Pintor", 0.0333), line("Ayudante", 0.0333), line("Ayudante", 0.0333)])).description!, /cuadrilla de 3/);
});

ok("sin tabla de rendimientos ('Closet') el APU decide solo", () => {
  assert.equal(first(mk("Closet en madera con 3 puertas", [line("Carpintero", 0.4)], 1, "und")).durationDays, 1);
  assert.equal(first(mk("Closet en madera con 3 puertas", [line("Carpintero", 2.4)], 1, "und")).durationDays, 3);
  assert.match(first(mk("Closet en madera con 3 puertas", [line("Carpintero", 2.4)], 1, "und")).description!, /según el presupuesto/);
});

ok("la tabla no pisa al APU: 'closet con 3 puertas' no es '3 puertas/día'", () => {
  assert.equal(first(mk("Closet en madera con 3 puertas", [line("Carpintero", 2.4)], 1, "und")).durationDays, 3);
});

ok("si el presupuesto cobra 50 días-hombre, el cronograma dice 50 días (5 y 4 nunca se contradicen)", () => {
  assert.equal(first(mk("Pintura vinílica en paredes", [line("Pintor", 1)])).durationDays, 50);
});

ok("jornal en horas o semanas también sirve", () => {
  assert.equal(first(mk("Pintura en paredes", [line("Pintor", 0.1, "hora")])).durationDays, 1); // 0,1 h/m² = 0,0125 día → 0,6 día
  assert.equal(first(mk("Pintura en paredes", [line("Pintor", 0.008, "semana")])).durationDays, 2); // 0,04 día/m²
});

ok("un renglón de mano de obra absurdo (> 3 días por unidad) se ignora y responde la tabla", () => {
  assert.equal(first(mk("Pintura en paredes", [line("Pintor", 5)])).durationDays, 2); // 50 ÷ 40 = 1,25
});

ok("sin mano de obra usable se usa la tabla de rendimientos", () => {
  assert.match(first(mk("Pintura en paredes", [])).description!, /40 m²\/día/);
  assert.match(first(mk("Pintura en paredes", [line("Pintor", 3, "ml")])).description!, /40 m²\/día/);
});

ok("el equipo alquilado por día acota la duración (mezcladora)", () => {
  assert.equal(first(mk("Pañete de muros", [line("Pañetero", 0.01)], 50, "m²", [line("Mezcladora", 0.05)])).durationDays, 3); // el equipo manda: 2,5 dias (la mano de obra sola daria 0,5)
  assert.equal(first(mk("Pañete de muros", [line("Pañetero", 0.01)])).durationDays, 1); // sin el equipo: 0,5 día
});

ok("dos cuadrillas en paralelo ≈ mitad de tiempo", () => {
  const b = mk("Pintura en paredes", [line("Pintor", 0.2)]); // 10 días con una cuadrilla
  assert.equal(first(b).durationDays, 10);
  assert.equal(first(b, { crews: 2 }).durationDays, 5);
  assert.match(first(b, { crews: 2 }).description!, /2 cuadrillas/);
  assert.equal(first(b, { crews: 99 }).durationDays, 2); // tope: 6 cuadrillas
});

ok("con sábados laborables la fecha de fin se adelanta", () => {
  const b = mk("Pintura en paredes", [line("Pintor", 0.3)]); // 15 días
  assert.equal(first(b).endDate, "2026-12-23"); // lun 7 + 15 laborables: salta domingos 13 y 20
  assert.equal(first(b, { workSaturdays: true }).endDate, "2026-12-21"); // 15 días corridos;
  assert.ok(budgetToSchedule(b, S).every((t) => new Date(t.startDate + "T12:00:00").getDay() !== 0));
});

ok("la opción de una llamada no contamina la siguiente", () => {
  budgetToSchedule(mk("Pintura", [line("Pintor", 0.3)]), S, { workSaturdays: true });
  assert.equal(first(mk("Pintura", [line("Pintor", 0.3)])).endDate, "2026-12-23");
});

ok("la duración nunca es 0 ni negativa", () => {
  assert.equal(first(mk("Pintura", [line("Pintor", 0.000001)], 1)).durationDays, 1);
  assert.equal(first(mk("Pintura", [line("Pintor", 0.2)], 0)).durationDays, 1);
});

ok("el costo de la actividad no cambia por la cuadrilla (solo el tiempo)", () => {
  const b = mk("Pintura en paredes", [line("Pintor", 0.2)]);
  assert.equal(first(b, { crews: 2 }).costDirect, first(b).costDirect);
});

console.log(`\n${n} pruebas OK\n`);
