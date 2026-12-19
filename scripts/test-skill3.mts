/**
 * SKILL 3 — casas modernas en acero (NSR-10 Título F): el plano conserva la skill
 * y el cerramiento, el pórtico se paga por kg, la losa es la aligerada sobre deck
 * y las seis variantes cierran con precios oficiales.
 *   npx tsx scripts/test-skill3.mts
 */
import assert from "node:assert/strict";
import { ARCHITECTURAL_LIBRARY } from "../lib/design/library";
import { sanitizeFloorPlan } from "../lib/design/schema";
import { STEEL_KG_M, wallAssemblyOf } from "../lib/design/materials";
import { wallMatOf, roofMatOf } from "../lib/design/materials3d";
import { structureOf } from "../lib/design/geometry";
import { planToIfc } from "../lib/design/ifc";
import { gateDraft } from "../lib/design/validate";
import { takeoff, type TakeoffLine } from "../lib/passport/takeoff";
import { takeoffToBudget } from "../lib/pipeline";
import { officialForLine, REFERENCE_LABEL } from "../lib/prices/official-apu";
import { measurePlan } from "../lib/kit-measures";
import { deadLoads } from "../lib/structural/loads";
import { despiecesPrimitives } from "../lib/structural/sheets";

let n = 0;
const TOTAL = 17;
const ok = (name: string, fn: () => void | Promise<void>) => {
  void Promise.resolve(fn()).then(() => { n++; console.log(`  ✓ ${name}`); if (n === TOTAL) { console.log(`\n${n} pruebas OK`); } })
    .catch((e) => { console.error(`  ✗ ${name}\n${e?.stack ?? e}`); process.exit(1); });
};
const line = (material: string, unit: TakeoffLine["unit"]) => ({ category: "estructura", material, unit, qty: 1, detail: "" }) as TakeoffLine;
const clone = (p: unknown) => JSON.parse(JSON.stringify(p));

const acero = ARCHITECTURAL_LIBRARY.filter((t) => t.category === "vivienda_acero");
const byId = (id: string) => acero.find((t) => t.id === id)!;

ok("la biblioteca trae 3 casas en acero, cada una en bloquelón y en drywall", () => {
  assert.equal(acero.length, 6);
  assert.equal(new Set(acero.map((t) => t.name.replace(/ · .*$/, ""))).size, 3);
  for (const t of acero) assert.ok(t.enclosure === "bloquelon" || t.enclosure === "drywall");
});

// ── Plano y cerramiento ───────────────────────────────────────────────────
ok("el sanitario conserva la skill 3 y el cerramiento; sin cerramiento, drywall; la mampostería no lo arrastra", () => {
  const p = sanitizeFloorPlan({ ...clone(byId("loft-78-1p-bloquelon").build()), skill: 3 });
  assert.equal(p.skill, 3);
  assert.equal(p.structure?.enclosure, "bloquelon");
  assert.equal(p.roofType, "terraza_plana");
  const d = sanitizeFloorPlan({ name: "x", levels: 1, outline: { width: 6, depth: 6 }, rooms: [{ name: "Sala", type: "sala", x: 0, y: 0, width: 6, depth: 6, level: 0 }], structure: { system: "titulo F", justification: "", axes: [] }, skill: 3 });
  assert.equal(d.structure?.system, "acero_estructural");
  assert.equal(d.structure?.enclosure, "drywall");
  assert.equal(sanitizeFloorPlan(ARCHITECTURAL_LIBRARY[0].build()).structure?.enclosure, undefined);
});
ok("gate de niveles: la casa en acero acepta hasta 3 pisos y la de mampostería solo 2", () => {
  const p = byId("loft-78-1p-bloquelon").build();
  const g = (skill: number) => gateDraft({ ...p, skill, levels: 3 } as typeof p).checks.find((x) => x.id === "niveles-skill")!;
  assert.ok(g(3).pass && !g(1).pass);
  assert.match(g(3).label, /Título F/);
});
ok("el ensamblaje de muro sigue el cerramiento: bloquelón, o panel + steel framing", () => {
  const bl = wallAssemblyOf("acero_estructural", "bloquelon"), dw = wallAssemblyOf("acero_estructural", "drywall");
  assert.ok(bl.ext.layers.some((l) => /bloquel/i.test(l.name)));
  assert.ok(dw.ext.layers.some((l) => /panel metálico/i.test(l.name)) && !dw.ext.layers.some((l) => /bloquel/i.test(l.name)));
  assert.ok(bl.int.layers.every((l) => /dry ?wall/i.test(l.name)));
  assert.ok(wallAssemblyOf("mamposteria_confinada", undefined).ext.layers.some((l) => /ladrillo/i.test(l.name)));
});
ok("la luz del pórtico de acero llega a 6 m sin columnas de confinamiento; la mampostería sigue en 4 m", () => {
  const axes = [{ id: "A", orientation: "vertical" as const, at: 0 }, { id: "B", orientation: "vertical" as const, at: 5.4 }, { id: "1", orientation: "horizontal" as const, at: 0 }, { id: "2", orientation: "horizontal" as const, at: 4.2 }];
  const geo = (system: string) => structureOf(sanitizeFloorPlan({ ...clone(byId("loft-78-1p-bloquelon").build()), structure: { system, justification: "", axes } }));
  assert.equal(geo("acero_estructural").kind, "steel");
  // la luz de 5,25 m se queda con DOS ejes: no entra una columna intermedia
  assert.deepEqual(geo("acero_estructural").xs, [0.15, 5.4]);
  assert.ok(geo("mamposteria_confinada").xs.length >= 3);
});
ok("3D: la casa en acero lee negro por fuera, blanco por dentro y losa sobre deck en la cubierta", () => {
  assert.equal(wallMatOf("acero_estructural", "ext", "bloquelon"), "Pintura fachada negro mate");
  assert.equal(wallMatOf("acero_estructural", "ext", "drywall"), "Panel metálico prepintado negro mate");
  assert.equal(wallMatOf("acero_estructural", "int"), "Muro en drywall 1/2 pulg doble cara");
  assert.equal(roofMatOf("acero_estructural"), "Losa aligerada steel deck");
  assert.equal(wallMatOf("mamposteria_confinada", "ext"), "Ladrillo cerámico H-10");
});

// ── Precios oficiales ─────────────────────────────────────────────────────
ok("el perfil estructural se paga como estructura metálica, nunca como varilla de refuerzo", () => {
  const perfil = officialForLine(line("Estructura metálica A36 — columnas I 160×160", "kg"))!;
  assert.equal(perfil.code, "3.13.22");
  assert.ok(perfil.pu > 20000, `${perfil.pu}`);
  assert.equal(officialForLine(line("Estructura metálica A36 — riostras L 50×50×5", "kg"))!.code, "3.13.22");
  assert.equal(officialForLine(line("Acero refuerzo 60000 PSI", "kg"))!.code, "6.03.02");
});
ok("deck, malla, drywall, pintura y bloquelón encuentran su partida oficial", () => {
  assert.equal(officialForLine(line("Losa aligerada sobre steel deck e=10cm", "m2"))!.code, "1.03.13");
  assert.equal(officialForLine(line("Malla electrosoldada en losa deck", "kg"))!.code, "1.03.22");
  assert.equal(officialForLine(line("Muro en drywall 1/2 pulg doble cara", "m2"))!.code, "1.04.17");
  assert.equal(officialForLine(line("Pintura de estructura metálica (anticorrosiva)", "kg"))!.code, "3.13.34");
  const bl = officialForLine(line("Bloquelón e=14cm", "m2"))!;
  assert.equal(bl.code, "1.04.15");
  assert.match(bl.nota ?? "", /bloquelón no está en el catálogo/);
});

// ── Cada variante ─────────────────────────────────────────────────────────
for (const t of acero) {
  ok(`Casa "${t.name}": pórtico por kg, deck, cerramiento, suma que cierra y presupuesto oficial`, () => {
    const p = t.build();
    const ls = takeoff(p);
    assert.equal(p.skill, 3);
    assert.equal(p.structure?.enclosure, t.enclosure);
    // nada de pórtico de concreto ni de mampostería confinada
    const prohibido = new RegExp("concreto.*columnas|DAL|flejes|alambre|teja de barro|cercha|pa[nñ]ete mortero", "i");
    for (const l of ls) assert.ok(!prohibido.test(l.material), l.material);
    const byName = (re: RegExp) => ls.find((l) => re.test(l.material));
    const col = byName(/columnas I 160/), vig = byName(/vigas I 200/), deck = byName(/steel deck/);
    assert.ok(col && vig && deck, "faltan perfiles o deck");
    assert.equal(col.unit, "kg");
    // kg de columna = nudos × altura × niveles × kg/m, más las placas base (5 kg por nudo)
    const geo = structureOf(p);
    const sinPlaca = geo.nodes.length * p.floorToFloor * p.levels * STEEL_KG_M.column;
    assert.ok(col.qty > sinPlaca && col.qty < sinPlaca + geo.nodes.length * 5 + 1, `${col.qty} vs ${sinPlaca}`);
    // deck = planta × (entrepisos + cubierta plana)
    assert.ok(Math.abs(deck.qty - p.outline.width * p.outline.depth * p.levels) < 1, `${deck.qty}`);
    // cerramiento según la variante; divisiones en drywall en las dos
    assert.equal(!!byName(/Bloquelón/), t.enclosure === "bloquelon");
    assert.equal(!!byName(/Panel metálico/), t.enclosure === "drywall");
    assert.ok(ls.some((l) => /dry ?wall/i.test(l.material)));
    // presupuesto
    const { budget: b, fuentes } = takeoffToBudget(p);
    const items = b.capitulos.flatMap((c) => c.items);
    assert.equal(b.sinPrecio?.length ?? 0, 0, JSON.stringify(b.sinPrecio));
    assert.ok(items.length > 25, `${items.length} partidas`);
    for (const it of items) {
      const src = it.materiales[0]?.source ?? "";
      assert.ok(src.startsWith("Oficial ") || src.startsWith("Referencia"), `${it.descripcion}: ${src}`);
      if (/Estructura metálica/.test(it.descripcion)) assert.match(src, /Oficial 3\.13\.22/, it.descripcion);
    }
    // referencia propia: aseo final, y en drywall el panel y el aislante de fachada
    const refs = items.filter((i) => (i.materiales[0]?.source ?? "").startsWith("Referencia")).map((i) => i.descripcion);
    assert.equal(refs.length, t.enclosure === "drywall" ? 3 : 1, refs.join(" | "));
    assert.equal(fuentes!.oficial, items.length - refs.length);
    const directo = Math.round(items.reduce((s, i) => s + i.costoDirecto * i.cantidad, 0));
    assert.ok(Math.abs(directo - b.resumen.costosDirectos) <= items.length, `${directo} vs ${b.resumen.costosDirectos}`);
    assert.equal(JSON.stringify(takeoffToBudget(p).budget), JSON.stringify(b));
    // casa en acero a precios de oct-2026 (con AIU e IVA): más cara que la de mampostería, sin dispararse
    const m2 = b.resumen.total / measurePlan(p).builtM2;
    assert.ok(m2 > 2_200_000 && m2 < 4_500_000, `${Math.round(m2)} $/m²`);
  });
}
ok("en cada casa la variante en drywall sale más cara que la de bloquelón", () => {
  const total = (id: string) => takeoffToBudget(byId(id).build()).budget.resumen.total;
  for (const h of ["loft-78-1p", "terraza-126-2p", "angosta-108-2p"]) assert.ok(total(`${h}-drywall`) > total(`${h}-bloquelon`), h);
});
ok("cargas muertas: losa de 10 cm con deck y muro según el cerramiento (drywall pesa menos que bloquelón)", () => {
  const bl = deadLoads(byId("loft-78-1p-bloquelon").build()), dw = deadLoads(byId("loft-78-1p-drywall").build());
  assert.match(bl.lines[0].item, /aligerada sobre deck/);
  assert.ok(dw.totalKgf < bl.totalKgf, `${dw.totalKgf} vs ${bl.totalKgf}`);
  assert.match(dw.lines.find((l) => /Cerramiento/.test(l.item))!.item, /drywall/);
});
ok("S-05: el despiece de acero trae perfiles, uniones, cimentación y la norma; IFC con perfiles I, deck y sin varilla de confinamiento", () => {
  const p = acero[0].build();
  const txt = despiecesPrimitives(p).filter((x) => x.t === "T").map((x) => String((x as { s?: string }).s)).join("\n");
  for (const s of ["Columna I 160", "Viga I 200", "Riostra L 50", "Placa base", "Pedestal", "Losa sobre deck", "Título F"]) assert.ok(txt.includes(s), s);
  const ifc = planToIfc(p);
  assert.match(ifc, /IFCISHAPEPROFILEDEF/);
  assert.match(ifc, /aligerada sobre deck/);
  assert.ok(!/Fleje Ø|Vert Col|Teja de barro/.test(ifc));
});
