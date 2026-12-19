/**
 * PRECIOS OFICIALES — el presupuesto medido sale de APUs oficiales actualizados
 * con el índice del DANE, y las casas modelo de la biblioteca cierran.
 *   npx tsx scripts/test-official-apu.mts
 */
import assert from "node:assert/strict";
import { sanitizeApuBudget } from "../lib/budget";
import { ARCHITECTURAL_LIBRARY } from "../lib/design/library";
import { measurePlan } from "../lib/kit-measures";
import { takeoff, type TakeoffLine } from "../lib/passport/takeoff";
import { takeoffToBudget } from "../lib/pipeline";
import { calcularAiuIva } from "../lib/prices/aiu-iva";
import { NO_INCLUYE, OFFICIAL_ITEMS, OFFICIAL_UPDATE, REFERENCE_LABEL, UPDATE_FACTOR, officialApu, officialForLine, officialMepItems } from "../lib/prices/official-apu";

let n = 0;
const TOTAL = 15;
const ok = (name: string, fn: () => void | Promise<void>) => {
  void Promise.resolve(fn()).then(() => { n++; console.log(`  ✓ ${name}`); if (n === TOTAL) { console.log(`\n${n} pruebas OK`); } });
};

const line = (material: string, unit: TakeoffLine["unit"], extra: Partial<TakeoffLine> = {}): TakeoffLine =>
  ({ category: "mamposteria", material, unit, qty: 1, detail: "", ...extra }) as TakeoffLine;

// ── La fuente y la actualización ──────────────────────────────────────────
ok("el factor de actualización es el número índice oficial ICOCED: 136,31 / 109,314", () => {
  assert.equal(OFFICIAL_UPDATE.base, 109.314);
  assert.equal(OFFICIAL_UPDATE.actual, 136.31);
  assert.equal(Math.round(UPDATE_FACTOR * 10000) / 10000, 1.247);
});
ok("cada APU oficial tiene código único, precio positivo y mano de obra que no pasa del total", () => {
  assert.ok(OFFICIAL_ITEMS.length >= 50);
  assert.equal(new Set(OFFICIAL_ITEMS.map((i) => i.code)).size, OFFICIAL_ITEMS.length);
  for (const i of OFFICIAL_ITEMS) { assert.ok(i.total > 0 && i.mo > 0 && i.mo <= i.total, i.code); }
});
ok("un APU oficial se trae a precios de hoy y se parte en materiales + mano de obra", () => {
  const a = officialApu("6.03.02")!;
  assert.equal(a.total, Math.round(4427.28 * UPDATE_FACTOR));
  assert.equal(a.total, a.mo + a.mat);
  assert.equal(officialApu("9.99.99"), null);
});

// ── Cada línea del takeoff encuentra su partida oficial ────────────────────
ok("el muro se paga por m² con el APU oficial de su espesor: 15 cm = ladrillo estructural 1.04.19", () => {
  const a = officialApu("1.04.19")!;
  const o = officialForLine(line("Ladrillo H-10 tableado e=15cm + DAL", "und", { qty: 625, m2: 10, e: 15 }))!;
  assert.equal(o.code, "1.04.19");
  assert.equal(o.pu, a.total * 10 / 625); // 625 ladrillos = 10 m² de muro
  assert.equal(officialForLine(line("Ladrillo H-10", "und", { qty: 417, m2: 10, e: 10 }))!.code, "1.04.11");
  // sin superficie no se inventa: cae a la tabla de referencia
  assert.equal(officialForLine(line("Ladrillo H-10", "und", { qty: 417 })), null);
});
ok("pañete, estuco, pintura, acero, mortero, cubierta, puertas y pisos van a su partida oficial", () => {
  const cases: Array<[string, TakeoffLine["unit"], string]> = [
    ["Pañete interior 1:4", "m2", "1.05.13"], ["Pañete exterior 1:3", "m2", "1.05.15"], ["Pañete mortero 1:4", "m2", "1.05.13"],
    ["Estuco interior", "m2", "1.09.11"], ["Pintura exterior acrílica 2 manos", "m2", "1.09.17"], ["Pintura vinílica 2 manos", "m2", "1.09.18"],
    ["Acero refuerzo 60000 PSI", "kg", "6.03.02"], ["Acero horizontal DAL Ø1/4\" (NSR-10 E.3.2)", "kg", "6.03.02"],
    ["Mortero de nivelación 1:4 zapatas e=3cm", "m3", "6.01.05"], ["Concreto 3000 PSI — zapatas", "m3", "1.02.10"],
    ["Concreto 3000 PSI — columnas", "m3", "1.03.01"], ["Concreto 3000 PSI — vigas", "m3", "1.03.23"],
    ["Teja de barro", "m2", "1.12.46"], ["Madera pino tratada para cerchas y latas", "m2", "1.12.36"],
    ["Puerta madera", "und", "1.14.22"], ["Ventana vidrio 6mm + PVC", "m2", "1.15.15"],
    ["Cerámica pisos zonas húmedas", "m2", "1.11.15"], ["Alistado piso e=4cm 1:5", "m2", "1.11.04"], ["Cielorraso drywall 1/2 pulg", "m2", "1.13.06"],
  ];
  for (const [m, u, code] of cases) {
    const o = officialForLine(line(m, u))!;
    assert.equal(o?.code, code, m);
    assert.equal(o.pu, officialApu(code)!.total, m);
  }
});
ok("la losa maciza se paga por m³ según su espesor (APU oficial por m² ÷ espesor)", () => {
  const a = officialApu("1.03.20")!;
  const o = officialForLine(line("Concreto 3000 PSI — losas", "m3", { category: "estructura", detail: "2 losa(s) e=12cm" }))!;
  assert.equal(o.code, "1.03.20");
  assert.equal(o.pu, a.total / 0.12);
});
ok("un material sin partida oficial se marca como referencia, nunca como oficial", () => {
  assert.equal(officialForLine(line("Panel metálico prepintado 0.5mm", "m3")), null);
  assert.match(REFERENCE_LABEL, /sin partida oficial/);
});

// ── Las casas modelo de la biblioteca ─────────────────────────────────────
// Las casas de mampostería (Título E); las de acero tienen su propia prueba (test-skill3.mts)
const casas = ARCHITECTURAL_LIBRARY.filter((t) => t.category === "vivienda_titulo_e").map((t) => ({ t, plan: t.build() }));
ok("la biblioteca trae las 6 casas modelo de mampostería", () => { assert.equal(casas.length, 6); });

for (const { t, plan } of casas) {
  ok(`Casa modelo "${t.name}": todo con precio oficial, suma que cierra y $/m² coherente`, () => {
    const { budget: b, fuentes } = takeoffToBudget(plan);
    const area = measurePlan(plan).builtM2;
    // nada sin precio y ningún precio "de referencia sin fuente"
    assert.equal(b.sinPrecio?.length ?? 0, 0, JSON.stringify(b.sinPrecio));
    const items = b.capitulos.flatMap((c) => c.items);
    assert.ok(items.length > 25, `${items.length} partidas`);
    for (const it of items) {
      const src = it.materiales[0]?.source ?? "";
      assert.ok(src.startsWith("Oficial ") || src === REFERENCE_LABEL, `${it.descripcion}: ${src}`);
      // toda partida lleva su mano de obra dentro del APU
      assert.ok(it.manoObra.length > 0 && it.manoObra[0].unitPrice > 0, it.descripcion);
      assert.ok(it.subtotal < b.resumen.total * 0.3, `${it.descripcion} se dispara: ${it.subtotal}`);
    }
    // solo el aseo final queda como referencia propia (no hay partida oficial)
    assert.equal(fuentes!.referencia, 1, JSON.stringify(items.filter((i) => i.materiales[0]?.source === REFERENCE_LABEL).map((i) => i.descripcion)));
    assert.ok(fuentes!.oficial >= items.length - 1);
    // la suma cierra: directo = Σ(unitario × cantidad) → AIU + IVA = total
    const directo = Math.round(items.reduce((s, i) => s + i.costoDirecto * i.cantidad, 0));
    assert.ok(Math.abs(directo - b.resumen.costosDirectos) <= items.length, `${directo} vs ${b.resumen.costosDirectos}`);
    const tot = calcularAiuIva(b.resumen.costosDirectos, { administracion: 10, imprevistos: 3, utilidad: 10 });
    assert.equal(b.resumen.total, tot.total);
    assert.equal(b.resumen.valorIVA, Math.round(b.resumen.costosDirectos * 0.1 * 0.19));
    // al pasar por el sanitizador de la pantalla el presupuesto no se mueve
    const s = sanitizeApuBudget(JSON.parse(JSON.stringify(b)));
    assert.ok(Math.abs(s.resumen.total - b.resumen.total) <= items.length * 60, `${s.resumen.total} vs ${b.resumen.total}`);
    assert.equal(s.fuentes?.oficial, fuentes!.oficial);
    // determinista: mismo plano, mismo presupuesto
    assert.equal(JSON.stringify(takeoffToBudget(plan).budget), JSON.stringify(b));
    // rango de vivienda en mampostería confinada a precios de oct-2026 (con AIU e IVA)
    const m2 = b.resumen.total / area;
    assert.ok(m2 > 1_400_000 && m2 < 2_900_000, `${Math.round(m2)} $/m²`);
    assert.deepEqual((fuentes! as { noIncluye?: string[] }).noIncluye, NO_INCLUYE);
  });
}

// ── Errores de medición que ya no vuelven ─────────────────────────────────
ok("una casa de un nivel con teja NO lleva losa maciza bajo la cubierta; con terraza plana sí", () => {
  const teja = casas.find((c) => c.t.levels === 1 && c.t.roofType === "dos_aguas")!;
  const plancha = casas.find((c) => c.t.levels === 1 && c.t.roofType === "terraza_plana")!;
  assert.ok(!takeoff(teja.plan).some((l) => /losas/i.test(l.material)));
  assert.ok(takeoff(plancha.plan).some((l) => /losas/i.test(l.material)));
  // y la de dos niveles con teja lleva UNA losa (el entrepiso)
  const duplex = casas.find((c) => c.t.levels === 2 && c.t.roofType === "dos_aguas")!;
  assert.match(takeoff(duplex.plan).find((l) => /losas/i.test(l.material))?.detail ?? "", /1 losa/);
});
ok("el desperdicio de tímpanos no vuelve a cobrar el muro: ladrillos + desperdicio = una sola vez la superficie", () => {
  const ls = takeoff(casas[0].plan).filter((l) => /t[íi]mpanos/i.test(l.material));
  assert.equal(ls.length, 3, ls.map((l) => l.material).join(" | "));
  const m2 = ls.filter((l) => l.unit === "und").reduce((s, l) => s + (l.m2 ?? 0), 0);
  const mortero = ls.find((l) => l.unit === "m3")!;
  assert.ok(Math.abs(m2 - Number(/([0-9.]+) m²/.exec(mortero.detail)![1])) < 0.05, `${m2}`);
  for (const l of ls.filter((x) => x.unit === "und")) assert.ok(officialForLine(l));
});
ok("las instalaciones se miden de las redes del plano (puntos, ml y aparatos), no con un monto plano por m²", () => {
  const mep = officialMepItems(casas[0].plan);
  assert.ok(mep.length >= 12, `${mep.length} partidas`);
  assert.ok(mep.some((m) => m.code === "1.07.28" && m.unidad === "und"));
  assert.ok(mep.some((m) => m.code === "1.02.40" && m.unidad === "ml" && m.cantidad > 5));
  assert.ok(mep.some((m) => m.code === "1.16.04" && m.cantidad > 0));
  const { budget: b } = takeoffToBudget(casas[0].plan);
  const inst = b.capitulos.flatMap((c) => c.items).filter((i) => i.codigo.startsWith("I-"));
  assert.ok(inst.length >= 12);
  assert.ok(inst.every((i) => (i.materiales[0]?.source ?? "").startsWith("Oficial ")));
});
ok("un plano sin puntos eléctricos no se inventa instalaciones medidas: usa la estimación marcada como referencia", () => {
  const sinPuntos = JSON.parse(JSON.stringify(casas[0].plan)) as typeof casas[0]["plan"];
  delete (sinPuntos as { electrical?: unknown }).electrical;
  delete (sinPuntos as { hydro?: unknown }).hydro;
  assert.equal(officialMepItems(sinPuntos).length, 0);
  const { budget: b, fuentes } = takeoffToBudget(sinPuntos);
  const ref = b.capitulos.flatMap((c) => c.items).filter((i) => i.materiales[0]?.source === REFERENCE_LABEL);
  assert.equal(ref.length, 3, ref.map((i) => i.descripcion).join(" | "));
  assert.ok(ref.filter((i) => /estimada por m²/.test(i.descripcion)).length === 2);
  assert.equal(fuentes!.referencia, 3);
});
