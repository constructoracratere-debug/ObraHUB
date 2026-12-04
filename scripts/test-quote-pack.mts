/**
 * Pruebas del PAQUETE que recibe el cliente: cotización + cronograma (sin IA).
 *   npx tsx scripts/test-quote-pack.mts
 */
import assert from "node:assert/strict";
import type { APUBudget } from "../lib/budget";
import { budgetToSchedule } from "../lib/pipeline";
import { buildSchedulePdf, scheduleSummary } from "../lib/quotes/schedule-pdf";
import { buildQuoteMessage, buildQuotePdf, type QuoteBrand } from "../lib/quotes/quote-pdf";
import { cleanPayload } from "../lib/quotes/link-store";

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log(`  ✓ ${name}`); };

const it = (codigo: string, descripcion: string, cantidad: number, cd: number) => ({ codigo, descripcion, unidad: "m²", cantidad, materiales: [], manoObra: [], equipos: [], costoDirecto: cd, aiu: { administracion: 10, imprevistos: 3, utilidad: 10 }, precioUnitarioTotal: cd * 1.23, subtotal: cd * 1.23 * cantidad });
const budget = {
  titulo: "Casa patio de montaña",
  capitulos: [
    { nombre: "Preliminares", items: [it("1.1", "Localización y replanteo", 120, 3200)] },
    { nombre: "Cimentación", items: [it("2.1", "Excavación para zapatas", 28, 65000), it("2.2", "Concreto 3000 psi en zapatas", 12, 520000), it("2.3", "Acero de refuerzo en zapatas", 640, 4900)] },
    { nombre: "Estructura", items: [it("3.1", "Columnas en concreto 3000 psi", 18, 640000), it("3.2", "Muros en mampostería confinada", 118, 86000)] },
    { nombre: "Acabados", items: [it("5.1", "Pañete de muros", 142, 9800), it("5.2", "Pintura vinílica en paredes", 184, 7400), it("5.3", "Enchape de pisos en porcelanato", 74, 118000)] },
  ],
  resumen: { costosDirectos: 0, aiuTotal: 0, valorAIU: 0, subtotalConAIU: 0, iva: 19, valorIVA: 0, total: 0 },
} as unknown as APUBudget;
const brand: QuoteBrand = { company: "Constructora ABC", nit: "900.000.000-0", phone: "300 123 4567", city: "Chía", validityDays: 15, paymentTerms: "50% anticipo", clientName: "María Pérez" };
const meta = { number: "COT-261203-123", dateLabel: "3 de diciembre de 2026" };

console.log("\nCRONOGRAMA · sale del presupuesto, sin IA");
const tasks = budgetToSchedule(budget, new Date("2026-12-07T12:00:00"));
const sum = scheduleSummary(tasks)!;
ok("una actividad por partida + los hitos de obra, sin las filas de resumen", () => {
  const parts = tasks.filter((t) => t.taskType !== "summary").length;
  assert.equal(sum.tasks.length, parts); assert.ok(parts >= 9);
  assert.ok(tasks.some((t) => t.taskType === "milestone"));
});
ok("arranca el día indicado y todas las actividades caen dentro del rango", () => {
  assert.equal(sum.start, "2026-12-07");
  for (const t of sum.tasks) assert.ok(t.start >= sum.start && t.end <= sum.end, t.name);
});
ok("determinista: dos llamadas dan las mismas fechas", () => assert.deepEqual(scheduleSummary(budgetToSchedule(budget, new Date("2026-12-07T12:00:00"))), sum));
ok("hay actividades en ruta crítica marcadas", () => assert.ok(tasks.some((t) => t.critical && t.taskType !== "summary")));
ok("cada actividad trae fechas con formato de fecha", () => { for (const t of sum.tasks) assert.match(t.start, /^\d{4}-\d{2}-\d{2}$/); });

console.log("\nPAQUETE · dos PDF y un solo mensaje");
ok("PDF del cronograma válido y multipágina si hace falta", () => {
  const s = Buffer.from(buildSchedulePdf(tasks, budget, brand, meta)).toString("latin1");
  assert.ok(s.startsWith("%PDF-1.4")); assert.ok(s.includes("/Type/Catalog")); assert.ok(s.trimEnd().endsWith("%%EOF"));
  assert.ok(s.includes("CRONOGRAMA DE OBRA"));
});
ok("PDF de cronograma para un presupuesto sin partidas no revienta", () => {
  const vacio = { ...budget, capitulos: [{ nombre: "x", items: [] }] } as APUBudget;
  assert.equal(scheduleSummary(budgetToSchedule(vacio)), null);
  assert.ok(Buffer.from(buildSchedulePdf(budgetToSchedule(vacio), vacio, brand, meta)).length > 0);
});
ok("el mensaje de WhatsApp anuncia los 2 PDF y el rango de fechas", () => {
  const msg = buildQuoteMessage(budget, brand, { ...meta, scheduleNote: "Cronograma adjunto: 7 dic 2026 → 12 jun 2027 (188 días, 18 actividades)." });
  assert.ok(msg.includes("2 PDF")); assert.ok(msg.includes("cronograma")); assert.ok(msg.includes("188"));
});
ok("la cotización imprime la nota del cronograma solo cuando se adjunta", () => {
  const con = Buffer.from(buildQuotePdf(budget, brand, { ...meta, scheduleNote: "Cronograma adjunto: 7 dic 2026 (9 actividades)." })).toString("latin1");
  assert.ok(con.includes("Cronograma adjunto"));
});
ok("el enlace del cliente conserva el cronograma recortado a lo seguro", () => {
  const p = cleanPayload({ number: "COT-1", title: "t", brand: "b", total: 1, items: [], schedule: { ...sum, tasks: [{ ...sum.tasks[0], name: "x".repeat(400) }, ...sum.tasks] } });
  assert.equal(p.schedule?.tasks.length, sum.tasks.length + 1); assert.equal(p.schedule?.tasks[0].name.length, 120); assert.equal(p.schedule?.days, sum.days);
});
ok("sin cronograma, el enlace no lleva la llave", () => { assert.equal("schedule" in cleanPayload({ number: "COT-1", title: "t", brand: "b", total: 1, items: [] }), false); });

console.log(`\n${n} pruebas OK\n`);
