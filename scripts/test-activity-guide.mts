/**
 * Pruebas de la GUÍA PASO A PASO de cada actividad (dimensión 4).
 *   npx tsx scripts/test-activity-guide.mts
 */
import assert from "node:assert/strict";
import type { APUBudget } from "../lib/budget";
import { activityGuide, goalText, shoppingList } from "../lib/schedule/howto";
import { budgetToSchedule } from "../lib/pipeline";
import { buildSchedulePdf, scheduleSummary } from "../lib/quotes/schedule-pdf";
import { cleanPayload } from "../lib/quotes/link-store";
import type { QuoteBrand } from "../lib/quotes/quote-pdf";

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log(`  ✓ ${name}`); };

console.log("\nGUÍA · cada actividad encuentra su oficio");
const CASES: Array<[string, string]> = [
  ["Localización y replanteo", "Inicio de obra"],
  ["Excavación para zapatas", "Tierras y excavación"],
  ["Acero de refuerzo en zapatas", "Estructura — acero"],
  ["Concreto 3000 psi en zapatas", "Cimentación"],
  ["Columnas en concreto 3000 psi", "Estructura"],
  ["Muros en mampostería confinada", "Mampostería"],
  ["Mortero de pega", "Mampostería"],
  ["Pañete de muros", "Acabados — pañete y estuco"],
  ["Pintura vinílica en paredes", "Acabados — pintura"],
  ["Pintura de pisos", "Acabados — pintura"],
  ["Enchape de pisos en porcelanato", "Acabados — enchape"],
  ["Impermeabilización de terraza", "Impermeabilización"],
  ["Cubierta en teja de fibrocemento", "Cubierta"],
  ["Puerta en madera", "Carpintería — puertas"],
  ["Ventana en aluminio", "Carpintería — ventanas"],
  ["Puntos hidráulicos y tubería PVC", "Instalaciones hidráulicas"],
  ["Sanitario lavamanos y ducha", "Instalaciones hidráulicas"],
  ["Circuito de tomacorrientes", "Instalaciones eléctricas"],
  ["Tablero eléctrico con breakers", "Instalaciones eléctricas"],
  ["Closet en madera con 3 puertas", "Carpintería de madera"],
  ["Muro en drywall", "Drywall"],
  ["Placa de yeso", "Drywall"],
  ["Placa de piso", "Estructura"],
  ["Escalera en concreto", "Estructura — escalera"],
  ["Aseo y limpieza final", "Entrega"],
];
for (const [name, oficio] of CASES) {
  ok(`${name} → ${oficio}`, () => assert.equal(activityGuide({ name })?.oficio, oficio));
}

console.log("\nGUÍA · contenido completo y sin errores de tipeo");
const ALL = CASES.map(([name]) => activityGuide({ name })!);
ALL.push(activityGuide({ name: "Trabajo raro que nadie conoce" })!);
const NAMES = [...CASES.map(([name]) => name), "Trabajo raro que nadie conoce"];
for (const [i, g] of ALL.entries()) {
  const short = NAMES[i].slice(0, 34);
  ok(`${short}: qué es, necesitas, ≥4 pasos, ≥2 señales, ≥2 errores, ≥2 consejos`, () => {
    assert.ok(g.queEs.length > 30 && g.necesitas.length >= 1);
    assert.ok(g.pasos.length >= 4 && g.listo.length >= 2 && g.errores.length >= 2 && g.consejos.length >= 2);
    for (const t of [...g.pasos, ...g.listo, ...g.errores, ...g.consejos, ...g.necesitas, g.queEs]) {
      assert.ok(t.trim().length > 12, `texto muy corto: "${t}"`);
      assert.ok(!/\s{2,}/.test(t), `doble espacio: "${t}"`);
      assert.ok(!/  /.test(t), `espacio doble: "${t}"`);
      // palabras pegadas con mayúscula en medio ("yRevísalo", "latodo") o con ligaduras
      assert.ok(!/[a-záéíóúñ][A-ZÁÉÍÓÚÑ][a-záéíóúñ]/.test(t.replace(/\b(m²|m³|kWh|pH|LED|MDP|PVC|RETIE|NSR)\b/g, "")), `palabra pegada: "${t}"`);
      assert.ok(!/[\uFB00-\uFB06]/.test(t), `ligadura: "${t}"`);
    }
  });
}
ok("una actividad desconocida recibe la guía general (nunca se queda sin guía)", () => {
  const g = activityGuide({ name: "Trabajo raro que nadie conoce" })!;
  assert.equal(g.oficio, "Obra"); assert.ok(g.pasos.length >= 4);
});
ok("sin nombre no hay guía", () => { assert.equal(activityGuide({ name: "" }), null); assert.equal(activityGuide({ name: "   " }), null); });
ok("ignora el código que precede al nombre (A-101 · Pintura…)", () => assert.equal(activityGuide({ name: 'A-101 · Pintura vinílica en paredes' })?.oficio, "Acabados — pintura"));
ok("la electricidad advierte que la firma un profesional (RETIE)", () => {
  for (const nm of ["Circuito de cable THHN", "Tablero eléctrico"]) assert.match(activityGuide({ name: nm })!.advertencia ?? "", /RETIE/);
});

console.log("\nGUÍA · se personaliza con la cantidad y los materiales del presupuesto");
ok("la meta dice la cantidad y la unidad", () => {
  assert.match(activityGuide({ name: "Pintura vinílica en paredes", qty: 50, unit: "m²" })!.queEs, /Tu meta en esta actividad: 50 m²/);
  assert.equal(goalText(1, "und"), "1 unidad");
  assert.equal(goalText(3, "und"), "3 unidades");
  assert.equal(goalText(1500.5, "kg"), "1.500,5 kg");
  assert.equal(goalText(0, "m²"), null); assert.equal(goalText(12, undefined), null);
});
ok("qué comprar = consumo por unidad × cantidad de la partida", () => {
  const list = shoppingList([{ name: "Pintura vinílica", qty: 0.04, unit: "gal" }, { name: "Masilla", qty: 0.5, unit: "kg" }], 50)!;
  assert.deepEqual(list, [{ name: "Pintura vinílica", qty: 2, unit: "gal" }, { name: "Masilla", qty: 25, unit: "kg" }]);
  assert.equal(shoppingList([], 50), undefined); assert.equal(shoppingList(undefined, 50), undefined);
});

const it = (codigo: string, descripcion: string, cantidad: number, unit = "m²") => ({
  codigo, descripcion, unidad: unit, cantidad,
  materiales: [{ name: "Pintura vinílica", unit: "gal", qty: 0.04, unitPrice: 1, subtotal: 1 }],
  manoObra: [{ name: "Pintor", unit: "día", qty: 0.033, unitPrice: 1, subtotal: 1 }],
  equipos: [], costoDirecto: 1000, aiu: { administracion: 10, imprevistos: 3, utilidad: 10 }, precioUnitarioTotal: 0, subtotal: 0,
});
const budget = {
  titulo: "Pintura de casa",
  capitulos: [
    { nombre: "Preliminares", items: [it("1.1", "Localización y replanteo", 120)] },
    { nombre: "Acabados", items: [it("2.1", "Pintura vinílica en paredes", 50), it("2.2", "Enchape de pisos en porcelanato", 30)] },
  ],
  resumen: {} as APUBudget["resumen"],
} as unknown as APUBudget;
const S = new Date("2026-12-07T12:00:00");
const tasks = budgetToSchedule(budget, S);
const brand: QuoteBrand = { company: "Constructora ABC", nit: "900.000.000-0", phone: "300 123 4567", city: "Chía", validityDays: 15, paymentTerms: "50% anticipo", clientName: "María Pérez" };
const meta = { number: "COT-264-1", dateLabel: "7 de diciembre de 2026" };
const pdfText = (b: Uint8Array) => Buffer.from(b).toString("latin1");

console.log("\nCRONOGRAMA · la guía viaja con cada actividad");
ok("cada actividad del cronograma trae su guía; hitos y capítulos no", () => {
  const acts = tasks.filter((t) => t.taskType === "task");
  assert.ok(acts.length >= 3);
  for (const t of acts) { assert.ok(t.howto, t.name); assert.ok(t.howto!.pasos.length >= 4); }
  assert.ok(tasks.filter((t) => t.taskType !== "task").every((t) => !t.howto));
});
ok("la guía de la partida lleva su lista de compras calculada", () => {
  const t = tasks.find((x) => /Pintura/.test(x.name))!;
  assert.deepEqual(t.howto!.materiales, [{ name: "Pintura vinílica", qty: 2, unit: "gal" }]);
  assert.match(t.howto!.queEs, /Tu meta en esta actividad: 50 m²/);
});
ok("el PDF del cronograma incluye las páginas de la guía", () => {
  const withGuide = pdfText(buildSchedulePdf(tasks, budget, brand, meta));
  assert.ok(withGuide.includes("PASO A PASO DE LA OBRA"));
  assert.ok(withGuide.includes("COMPRAR"));
  assert.ok(withGuide.includes("Cmo saber") || withGuide.includes("saber que qued"));
  const pages = (s: string) => Number((s.match(/[/]Count (\d+)/) ?? [0, "0"])[1]);
  const plain = pdfText(buildSchedulePdf(tasks, budget, brand, meta, { includeGuide: false }));
  assert.ok(pages(withGuide) > pages(plain), `${pages(withGuide)} vs ${pages(plain)}`);
  assert.ok(pages(withGuide) >= 2);
});
ok("sin la guía, el PDF del cronograma es el de siempre", () => {
  const a = buildSchedulePdf(tasks, budget, brand, meta, { includeGuide: false });
  const b = buildSchedulePdf(tasks.map((t) => ({ ...t, howto: undefined })), budget, brand, meta);
  assert.ok(Buffer.from(a).equals(Buffer.from(b)));
});
ok("el resumen para el enlace del cliente lleva la guía corta", () => {
  const sum = scheduleSummary(tasks)!;
  assert.ok(sum.tasks.every((t) => t.guide && t.guide.pasos.length >= 4 && t.guide.listo.length >= 2));
  const clean = cleanPayload({ number: "COT-1", title: "t", brand: "b", total: 1, items: [], schedule: sum });
  assert.equal(clean.schedule?.tasks.length, sum.tasks.length);
  assert.ok(clean.schedule!.tasks[0].guide!.pasos.length >= 4);
});
ok("el enlace antiguo (sin guía) sigue válido", () => {
  const clean = cleanPayload({ number: "COT-1", title: "t", brand: "b", total: 1, items: [], schedule: { ...scheduleSummary(tasks)!, tasks: [{ name: "x", start: "2026-12-07", end: "2026-12-08", chapter: "c" }] } });
  assert.equal("guide" in clean.schedule!.tasks[0], false);
});
ok("guías deterministas (mismo texto siempre)", () => assert.deepEqual(activityGuide({ name: "Enchape de pisos", qty: 30, unit: "m²" }), activityGuide({ name: "Enchape de pisos", qty: 30, unit: "m²" })));

console.log(`\n${n} pruebas OK\n`);
