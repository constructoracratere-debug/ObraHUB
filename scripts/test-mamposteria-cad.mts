/**
 * Prueba de TODAS las casas modelo de mampostería confinada a través del DXF
 * "por capas" (el paquete completo) tal como lo lee el visor de la Dimensión 1:
 * cada lámina del set entra, su título no se pisa con el de otra, y ninguna
 * figura queda sin coordenadas.
 *   npx tsx scripts/test-mamposteria-cad.mts
 */
import assert from "node:assert/strict";
import { ARCHITECTURAL_LIBRARY } from "../lib/design/library";
import { sanitizeFloorPlan } from "../lib/design/schema";
import { planToDxfCad } from "../lib/design/cad-dxf";
import { planToDxfSheets } from "../lib/design/dxf";
import { readDxf, type Fig } from "../lib/cad/dxf-read";
import { destinations } from "../lib/cad/dxf-nav";

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log(`  ✓ ${name}`); };
const models = ARCHITECTURAL_LIBRARY.filter((t) => sanitizeFloorPlan(t.build()).structure?.system === "mamposteria_confinada");
console.log(`\n${models.length} casas de mampostería confinada en la librería`);

for (const t of models) {
  const plan = sanitizeFloorPlan(t.build());
  const dxf = planToDxfCad(plan);
  const d = readDxf(dxf);
  const texts = d.figs.filter((f): f is Extract<Fig, { type: "text" }> => f.type === "text");
  const titles = texts.filter((f) => /^(LÁMINA|ÍNDICE|CUADRO)/.test(f.s));
  const byLayer = new Map<string, number>();
  for (const f of d.figs) byLayer.set(f.layer, (byLayer.get(f.layer) ?? 0) + 1);
  const sheets = planToDxfSheets(plan);
  console.log(`\n${t.name}: ${(dxf.length / 1024).toFixed(0)} KB · ${d.figs.length} figuras · ${d.layers.length} capas · ${sheets.length} láminas en el set`);
  console.log(`  capas con dibujo: ${[...byLayer.keys()].join(", ")}`);
  console.log(`  títulos: ${titles.map((f) => f.s.slice(0, 34)).join(" | ")}`);

  ok(`${t.name}: el paquete se lee completo y sin figuras inválidas`, () => {
    assert.ok(d.figs.length > 500, String(d.figs.length));
    assert.equal(d.layers.length, 27, "las 27 capas de siempre");
    const bad = d.figs.filter((f) => (Object.values(f).flat(Infinity) as unknown[]).some((v) => typeof v === "number" && Number.isNaN(v)));    assert.equal(bad.length, 0, JSON.stringify(bad[0]));
    assert.ok(d.bounds && Number.isFinite(d.bounds.minX + d.bounds.maxX + d.bounds.minY + d.bounds.maxY));
  });
  // las plantas y cortes A-01/A-02 van dibujados directo en el modelo, sin marco de lámina
  const native = (code: string) => /^A-01(\.\d+)?$/.test(code) || /^A-02$/.test(code);
  ok(`${t.name}: cada lámina del set entra en el DXF por capas`, () => {
    for (const s of sheets) if (!native(s.code)) assert.ok(titles.some((f) => f.s.includes(s.code)), `falta la lámina ${s.code} (${s.dxf.length} caracteres)`);
    for (const s of sheets) { const n2 = readDxf(s.dxf).figs.length; assert.ok(n2 > 30, `la lámina suelta ${s.code} queda casi vacía (${n2})`); assert.equal(readDxf(s.dxf).unitsPerMetre, 1000, `${s.code}: la lámina de papel va en milímetros`); }
  });
  ok(`${t.name}: dos láminas distintas no quedan dibujadas una encima de otra`, () => {
    // el rótulo de cada lámina es su esquina: no puede caer dentro del rectángulo de otra
    const boxes = titles.map((f) => ({ s: f.s, x0: f.x, y0: f.y, x1: f.x + f.s.length * f.h * 0.62, y1: f.y + f.h }));
    for (let i = 0; i < boxes.length; i++) for (let j = 0; j < boxes.length; j++) {
      if (i === j) continue;
      const a = boxes[i], b = boxes[j];
      const inside = a.x0 >= b.x0 - 1e-6 && a.x1 <= b.x1 + 1e-6 && a.y0 >= b.y0 - 1e-6 && a.y1 <= b.y1 + 1e-6;
      assert.ok(!inside, `"${a.s.slice(0, 30)}" cae dentro de "${b.s.slice(0, 30)}"`);
    }
  });
  ok(`${t.name}: las disciplinas de obra están todas`, () => {
    for (const l of ["A-MUROS", "A-PUERTAS", "A-VENTANAS", "S-COLUMNAS", "S-VIGAS", "S-CIMENTACION", "S-ACERO-LONG", "I-ELECTRICO", "I-HIDRAULICO", "A-ACABADOS", "S-DESPIECE"])
      assert.ok((byLayer.get(l) ?? 0) > 0, `la capa ${l} no tiene dibujo`);
  });
  ok(`${t.name}: ningún rótulo degenerado y títulos de lámina legibles`, () => {
    // en el modelo a escala real un rótulo de 0,12 m es normal (2,4 mm impreso a 1:50); menos de 5 cm ya es basura
    const tiny = texts.filter((f) => f.h < 0.05);
    assert.equal(tiny.length, 0, `${tiny.length} rótulos demasiado pequeños: ${tiny.slice(0, 4).map((f) => `${JSON.stringify(f.s.slice(0, 14))} h=${f.h}`).join(", ")}`);
    assert.ok(titles.filter((f) => f.s.startsWith("LÁMINA")).every((f) => f.h >= 0.4), "los títulos de lámina van a 0,4–0,5");
  });
  ok(`${t.name}: el índice "Ir a…" cubre plantas, cortes, fachadas y todas las láminas`, () => {
    const ds = destinations(d);
    const lam = ds.filter((x) => x.group === "Láminas");
    const expected = sheets.map((s) => s.code).filter((c) => !native(c));
    for (const c of expected) assert.ok(lam.some((x) => x.label.startsWith(c + " ")), `falta ${c} en el índice`);
    assert.equal(lam.length, expected.length, `láminas de más o de menos: ${lam.length} vs ${expected.length}`);
    const levels = plan.levels;
    // una planta en el índice por cada nivel ("PLANTA ARQUITECTÓNICA" si es de un piso, "PLANTA NIVEL n" si hay varios)
    const plantas = ds.filter((x) => x.group === "Plantas");
    assert.equal(plantas.length, levels, `plantas de más o de menos: ${plantas.map((p) => p.label).join(" | ")}`);
    assert.ok(plantas.every((p) => p.label.startsWith("PLANTA")));
    for (const v of ["CORTE A - A'", "CORTE B - B'", "FACHADA SUR", "FACHADA NORTE", "FACHADA ESTE", "FACHADA OESTE"]) assert.ok(ds.some((x) => x.label === v), `falta ${v}`);
    assert.ok(ds.some((x) => x.id === "todo"), "siempre se puede volver a todo el dibujo");
  });
  ok(`${t.name}: cada destino es un recuadro con contenido, adentro del dibujo y distinto de los demás`, () => {
    const ds = destinations(d);
    const b = d.bounds!;
    for (const x of ds) {
      assert.ok(x.box.maxX - x.box.minX > 1 && x.box.maxY - x.box.minY > 1, `${x.label}: recuadro vacío`);
      assert.ok(x.box.minX >= b.minX - 0.01 && x.box.maxX <= b.maxX + 0.01 && x.box.minY >= b.minY - 0.01 && x.box.maxY <= b.maxY + 0.01, `${x.label}: se sale del dibujo`);
      for (const o of ds) if (o !== x) assert.ok(o.id !== x.id, `id repetido ${x.id}`);
    }
    const plano = ds.find((x) => x.group === "Plantas")!;
    // la planta mide lo que la casa (con cotas y ejes alrededor), no una lámina entera
    assert.ok(plano.box.maxX - plano.box.minX < plan.outline.width + 14 && plano.box.maxY - plano.box.minY < plan.outline.depth + 16, `la primera planta mide ${JSON.stringify(plano.box)}`);
    // cortes y fachadas: los seis del paquete, y nada de adentro de una lámina
    assert.equal(ds.filter((x) => x.group === "Cortes y fachadas").length, 6, ds.filter((x) => x.group === "Cortes y fachadas").map((x) => x.label).join(" | "));
  });
}
console.log(`\n${n} pruebas OK`);
