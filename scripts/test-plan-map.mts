/**
 * Pruebas de 📍 EL PLANO DICE DÓNDE (dimensión 4 ↔ 5): espacios, unión con las
 * partidas, y el plano viajando en el resumen, el enlace y el PDF.
 *   npx tsx scripts/test-plan-map.mts
 */
import assert from "node:assert/strict";
import type { APUBudget } from "../lib/budget";
import { linkPlanToBudget, normName, spacesForItem, spacesFromReading, whereText } from "../lib/plan-map";
import { budgetToSchedule } from "../lib/pipeline";
import { buildSchedulePdf, scheduleSummary } from "../lib/quotes/schedule-pdf";
import { cleanPayload } from "../lib/quotes/link-store";
import { pdfImageFromDataUrl } from "../lib/quotes/quote-pdf";
import type { QuoteBrand } from "../lib/quotes/quote-pdf";

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log(`  ✓ ${name}`); };

// JPEG gris de 8x8, hecho solo para las pruebas
const JPEG = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAAIAAgBAREA/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/9oACAEBAAA/APSK/9k=";

const espacios = spacesFromReading([
  { nombre: "Sala", x0: 0.05, y0: 0.05, x1: 0.45, y1: 0.45 },
  { nombre: "  cocina  ", x0: 0.55, y0: 0.1, x1: 0.95, y1: 0.5 },
  { nombre: "Baño social", x0: 0.2, y0: 0.6, x1: 0.4, y1: 0.9 },
  { nombre: "Alcoba 1", x0: 0.5, y0: 0.55, x1: 0.7, y1: 0.95 },
  { nombre: "Alcoba 2", x0: 0.75, y0: 0.55, x1: 0.95, y1: 0.95 },
  { nombre: "  " },
  { nombre: "nada", x0: 1.2, y0: 0, x1: 1.3, y1: 0.1 },
  { nombre: "chiquito", x0: 0.5, y0: 0.5, x1: 0.501, y1: 0.6 },
  { nombre: "sala", x0: 0.1, y0: 0.1, x1: 0.2, y1: 0.2 },
  { nombre: "al revés", x0: 0.3, y0: 0.3, x1: 0.1, y1: 0.2 },
]);
const plano = { imagen: JPEG, espacios };
const S = new Date("2026-12-07T12:00:00");
const it = (codigo: string, descripcion: string, cantidad: number, unidad = "m2"): APUBudget["capitulos"][number]["items"][number] => ({
  codigo, descripcion, cantidad, unidad, materiales: [], manoObra: [], equipos: [],
  costoDirecto: 1000, aiu: { administracion: 10, imprevistos: 3, utilidad: 10 }, precioUnitarioTotal: 0, subtotal: 0,
});
const mk = () => ({
  titulo: "Casa",
  capitulos: [
    { nombre: "Preliminares", items: [it("1.1", "Localización y replanteo", 120)] },
    { nombre: "Acabados", items: [
      it("2.1", "Enchape de pisos en cocina y baño social", 30),
      it("2.2", "Pintura de alcobas", 50),
      it("2.3", "Puerta principal en madera", 1, "und"),
      it("2.4", "Closet de alcoba 2", 1, "und"),
    ] },
  ],
  resumen: {} as APUBudget["resumen"],
} as APUBudget);
const brand: QuoteBrand = { company: "Constructora ABC", nit: "900.000.000-7", phone: "300 123 4567", city: "Chía", validityDays: 15, paymentTerms: "50% anticipo", clientName: "María Pérez" };
const meta = { number: "COT-301-1", dateLabel: "7 de diciembre de 2026" };
const pdfText = (b: Uint8Array) => Buffer.from(b).toString("latin1");
const ids = (b: APUBudget, code: string) => b.capitulos.flatMap((c) => c.items).find((i) => i.codigo === code)!.espacios;

console.log("\nESPACIOS · lo que vio la IA se limpia y se numera");
ok("solo cajas válidas, sin repetidos, numeradas de 1 a n", () => {
  assert.deepEqual(espacios.map((e) => [e.id, e.nombre]), [[1, "SALA"], [2, "COCINA"], [3, "BAÑO SOCIAL"], [4, "ALCOBA 1"], [5, "ALCOBA 2"], [6, "AL REVÉS"]]);
  assert.equal(espacios[5].x, 0.1, "la caja invertida se endereza");
  assert.ok(espacios.every((e) => e.x >= 0 && e.y >= 0 && e.w > 0 && e.h > 0 && e.x + e.w <= 1 && e.y + e.h <= 1));
});
ok("sin lectura no hay espacios", () => {
  assert.deepEqual(spacesFromReading(undefined), []);
  assert.deepEqual(spacesFromReading([]), []);
});
ok("máximo 40 espacios", () => {
  const many = Array.from({ length: 60 }, (_, i) => ({ nombre: `Zona ${i + 1}`, x0: 0.1, y0: 0.1, x1: 0.2, y1: 0.2 }));
  assert.equal(spacesFromReading(many).length, 40);
});
ok("nombres sin acentos, sin mayúsculas y sin plural", () => {
  assert.equal(normName("  Baños-Sociales "), "banos sociales");
});

console.log("\nPARTIDA ↔ ESPACIO · cada partida sabe dónde se hace");
ok("nombra varios espacios con acentos y mayúsculas distintas", () => {
  assert.deepEqual(spacesForItem("Enchape de pisos en COCINA y Baño social", espacios), [2, 3]);
});
ok("el plural liga todas las alcobas", () => {
  assert.deepEqual(spacesForItem("Pintura de alcobas", espacios), [4, 5]);
});
ok("el nombre completo manda sobre la palabra principal", () => {
  assert.deepEqual(spacesForItem("Closet de alcoba 2", espacios), [5]);
});
ok("'principal' de una puerta no es la alcoba principal", () => {
  assert.deepEqual(espacios.filter((e) => /PRINCIPAL/.test(e.nombre)), []);
  const conPrincipal = spacesFromReading([{ nombre: "Alcoba principal", x0: 0.5, y0: 0.55, x1: 0.7, y1: 0.95 }, { nombre: "Alcoba 2", x0: 0.75, y0: 0.55, x1: 0.95, y1: 0.95 }]);
  assert.deepEqual(spacesForItem("Puerta principal en madera", conPrincipal), []);
  assert.deepEqual(spacesForItem("Pintura de la alcoba principal", conPrincipal), [1]);
  assert.deepEqual(spacesForItem("Pintura de alcobas", conPrincipal), [1, 2]);
});
ok("lo que no es de un espacio es de toda la obra", () => {
  assert.deepEqual(spacesForItem("Localización y replanteo", espacios), []);
  assert.deepEqual(spacesForItem("Muros en mampostería", espacios), []);
});
ok("la palabra debe ser entera: 'salar' no es 'sala'", () => {
  assert.deepEqual(spacesForItem("Suministro de salarios", espacios), []);
});
ok("en palabras simples", () => {
  assert.equal(whereText([], espacios), "En toda la obra (no es un solo espacio).");
  assert.equal(whereText(undefined, espacios), "En toda la obra (no es un solo espacio).");
  assert.equal(whereText([3], espacios), "En el espacio 3 (Baño Social).");
  assert.equal(whereText([2, 3], espacios), "En el espacio espacios 2 (Cocina) y 3 (Baño Social).");
  assert.equal(whereText([1, 2, 3, 4, 5, 6], espacios), "En toda la obra: los 6 espacios.");
  assert.equal(whereText([99], espacios), "En toda la obra (no es un solo espacio).");
});

console.log("\nPRESUPUESTO ↔ PLANO");
ok("el plano queda en el presupuesto y cada partida con sus espacios", () => {
  const b = linkPlanToBudget(mk(), plano);
  assert.equal(b.plano, plano);
  assert.deepEqual(ids(b, "2.1"), [2, 3]);
  assert.deepEqual(ids(b, "2.2"), [4, 5]);
  assert.deepEqual(ids(b, "2.3"), []);
  assert.deepEqual(ids(b, "1.1"), []);
});
ok("sin espacios el presupuesto no cambia", () => {
  const base = mk();
  assert.equal(linkPlanToBudget(base, null), base);
  assert.equal(linkPlanToBudget(base, { imagen: JPEG, espacios: [] }), base);
  assert.equal(linkPlanToBudget(base, undefined).plano, undefined);
});
ok("el cronograma hereda los espacios y la partida sin plano no", () => {
  const con = budgetToSchedule(linkPlanToBudget(mk(), plano), S).filter((t) => t.taskType === "task");
  assert.deepEqual(con.find((t) => /Enchape/.test(t.name))!.espacios, [2, 3]);
  assert.deepEqual(con.find((t) => /replanteo/.test(t.name))!.espacios, []);
  assert.ok(con.every((t) => t.howto), "sigue llevando su guía");
  const sin = budgetToSchedule(mk(), S).filter((t) => t.taskType === "task");
  assert.ok(sin.every((t) => !t.espacios?.length));
});
ok("reasignar los espacios religa las partidas", () => {
  const b = linkPlanToBudget(mk(), plano);
  const moved = linkPlanToBudget({ ...b, plano: null } as APUBudget, { imagen: JPEG, espacios: [{ id: 1, nombre: "TERRAZA", x: 0.1, y: 0.1, w: 0.5, h: 0.5 }] });
  assert.deepEqual(ids(moved, "2.2"), []);
  assert.deepEqual(moved.plano!.espacios.map((e) => e.nombre), ["TERRAZA"]);
});

console.log("\nRESUMEN Y ENLACE · el plano viaja con el cronograma");
ok("solo viaja si alguna actividad tiene espacios", () => {
  const con = scheduleSummary(budgetToSchedule(linkPlanToBudget(mk(), plano), S), plano)!;
  assert.equal(con.plano!.imagen, JPEG);
  assert.deepEqual(con.plano!.espacios.map((e) => e.id), [1, 2, 3, 4, 5, 6]);
  const t = con.tasks.find((x) => /Enchape/.test(x.name))!;
  assert.deepEqual(t.espacios, [2, 3]);
  assert.equal(t.donde, "En el espacio espacios 2 (Cocina) y 3 (Baño Social).");
  assert.equal(scheduleSummary(budgetToSchedule(mk(), S), plano)!.plano, undefined);
  assert.equal(scheduleSummary(budgetToSchedule(mk(), S))!.tasks[0].espacios, undefined);
  assert.equal(scheduleSummary([], plano), null);
});
ok("un hito o capítulo nunca apunta a espacios", () => {
  const con = scheduleSummary(budgetToSchedule(linkPlanToBudget(mk(), plano), S), plano)!;
  con.tasks.filter((t) => !/Enchape|Pintura|Closet/.test(t.name)).forEach((t) => assert.deepEqual(t.espacios ?? [], [], t.name));
});
ok("el enlace guarda el plano y recorta lo que sobra", () => {
  const con = scheduleSummary(budgetToSchedule(linkPlanToBudget(mk(), plano), S), plano)!;
  const p = cleanPayload({ number: "COT", title: "Casa", brand: "X", phone: "", total: 1, items: [], schedule: con });
  assert.equal(p.schedule!.plano!.imagen, JPEG);
  assert.equal(p.schedule!.plano!.espacios.length, 6);
  assert.equal(p.schedule!.tasks.find((t) => /Enchape/.test(t.name))!.donde, con.tasks.find((t) => /Enchape/.test(t.name))!.donde);
});
ok("el enlace rechaza planos que no son JPEG o vienen muy grandes", () => {
  const con = scheduleSummary(budgetToSchedule(linkPlanToBudget(mk(), plano), S), plano)!;
  assert.equal(cleanPayload({ number: "1", title: "t", brand: "", phone: "", total: 0, items: [], schedule: { ...con, plano: { ...plano, imagen: "data:image/png;base64,AAAA" } } }).schedule!.plano, undefined);
  assert.equal(cleanPayload({ number: "1", title: "t", brand: "", phone: "", total: 0, items: [], schedule: { ...con, plano: { ...plano, imagen: JPEG.slice(0, 22) + "A".repeat(900_000) } } }).schedule!.plano, undefined);
  assert.equal(cleanPayload({ number: "1", title: "t", brand: "", phone: "", total: 0, items: [], schedule: { ...con, plano: { imagen: JPEG } } as typeof con }).schedule!.plano, undefined);
});

console.log("\nPDF · el plano se incrusta y cada actividad lo trae con sus espacios en verde");
ok("lee el JPEG y sus dimensiones", () => {
  const img = pdfImageFromDataUrl("p1", JPEG)!;
  assert.deepEqual([img.key, img.w, img.h], ["p1", 8, 8]);
  assert.equal(pdfImageFromDataUrl("p1", "data:image/png;base64,AAAA"), null);
  assert.equal(pdfImageFromDataUrl("p1", "data:image/jpeg;base64,/384AAA"), null);
  assert.equal(pdfImageFromDataUrl("p1", ""), null);
});
ok("con plano el PDF trae la imagen, la página del plano y DÓNDE por actividad", () => {
  const linked = linkPlanToBudget(mk(), plano);
  const tasks = budgetToSchedule(linked, S);
  const con = pdfText(buildSchedulePdf(tasks, linked, brand, meta));
  const sin = pdfText(buildSchedulePdf(tasks.map((t) => ({ ...t, espacios: undefined })), { ...linked, plano: null }, brand, meta));
  assert.match(con, /\/DCTDecode/);
  assert.match(con, /\/Subtype\s*\/Image/);
  assert.match(con, /\/Width 8\s*\/Height 8/);
  assert.match(con, /EL PLANO Y SUS ESPACIOS/);
  // el PDF escapa los paréntesis: se comprueba hasta justo antes del nombre del espacio
  assert.match(con, /NDE: En el espacio espacios 2 \\\(Cocina\\\) y 3 /);
  assert.match(con, /NDE: en toda la obra \\\(se hace en todos los espacios/);
  assert.doesNotMatch(sin, /EL PLANO Y SUS ESPACIOS/, "sin plano no va la página de espacios");
  assert.doesNotMatch(sin, /\/DCTDecode/);
  assert.doesNotMatch(sin, /NDE: /);
  assert.ok(pages(con) > pages(sin), `con plano ${pages(con)} páginas, sin plano ${pages(sin)}`);
});
ok("la casilla apaga la guía y con ella el plano", () => {
  const linked = linkPlanToBudget(mk(), plano);
  const off = pdfText(buildSchedulePdf(budgetToSchedule(linked, S), linked, brand, meta, { includeGuide: false }));
  assert.doesNotMatch(off, /\/DCTDecode/);
  assert.doesNotMatch(off, /NDE: /);
});
ok("un plano con imagen dañada no rompe el PDF", () => {
  const linked = linkPlanToBudget(mk(), { imagen: "data:image/jpeg;base64,AAAA", espacios });
  const out = pdfText(buildSchedulePdf(budgetToSchedule(linked, S), linked, brand, meta));
  assert.doesNotMatch(out, /\/DCTDecode/);
  assert.doesNotMatch(out, /NDE: /);
});
ok("cada página que dibuja el plano declara su imagen", () => {
  const linked = linkPlanToBudget(mk(), plano);
  const out = pdfText(buildSchedulePdf(budgetToSchedule(linked, S), linked, brand, meta));
  const drawn = (out.match(/\/Im1 Do/g) ?? []).length;
  const withRes = (out.match(/\/XObject<<\/Im1 \d+ 0 R>>>/g) ?? []).length;
  assert.ok(drawn >= 3, `dibujado ${drawn} veces`);
  assert.ok(withRes >= 2, `${withRes} páginas declaran la imagen`);
  assert.ok(drawn >= withRes, "cada página que declara la imagen la dibuja al menos una vez");
});

function pages(s: string): number {
  const m = /\/Type\s*\/Pages[^>]*?\/Count\s+(\d+)/.exec(s);
  assert.ok(m, "no se encontró /Count");
  return Number(m[1]);
}

console.log(`\n${n} pruebas ✓\n`);
