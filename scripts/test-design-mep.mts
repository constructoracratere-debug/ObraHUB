/**
 * Pruebas de las INSTALACIONES y la CUBIERTA PLANA de las casas modelo
 * (lo que se reportó viéndolas en el visor 3D):
 *   · el piso 2 no puede quedar con sus tubos y cables por encima del techo;
 *   · la terraza plana lleva pendientes, sumideros, rellas y bajantes;
 *   · la red sanitaria tiene la lógica de una casa: una acometida y un
 *     registro, aparatos cercanos con bajante compartida, ventilación coherente.
 *   npx tsx scripts/test-design-mep.mts
 */
import assert from "node:assert/strict";
import { ARCHITECTURAL_LIBRARY } from "../lib/design/library";
import { buildElectricalNetwork } from "../lib/design/electrical";
import { checkRas, DRAIN_SLOPE, HYDRAULIC_MAIN, buildPlumbingNetwork, wetClusters } from "../lib/design/plumbing";
import { flatRoofDrainage } from "../lib/design/roof-drain";
import { roofPlanPrimitives } from "../lib/design/views";
import { hydroSheetPrimitives } from "../lib/design/mep";
import { sheetContents } from "../lib/design/sheets";
import type { FloorPlan } from "../lib/design/schema";
import type { Prim } from "../lib/design/views";

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log(`  ✓ ${name}`); };
const texts = (prims: Prim[]) => prims.filter((p) => p.t === "T").map((p) => (p as { s: string }).s).join(" | ");

console.log("\nNUCLEOS HÚMEDOS · los aparatos cercanos comparten bajante");
ok("un baño (3 aparatos juntos) es UN núcleo; la cocina lejos es otro", () => {
  const pts = [
    { kind: "sanitario" as const, room: "Baño", x: 5.8, y: 1.2, level: 0 },
    { kind: "lavamanos" as const, room: "Baño", x: 5.2, y: 0.6, level: 0 },
    { kind: "ducha" as const, room: "Baño", x: 6.6, y: 0.6, level: 0 },
    { kind: "lavaplatos" as const, room: "Cocina", x: 0.8, y: 5.2, level: 0 },
  ];
  const cl = wetClusters(pts);
  assert.equal(cl.length, 2);
  assert.equal(cl[0].points.length, 3);
  assert.ok(cl[0].points.every((p) => p.room === "Baño"));
  assert.equal(cl[1].points[0].room, "Cocina");
});
ok("todos los aparatos quedan en algún núcleo, sin repetirse", () => {
  for (const t of ARCHITECTURAL_LIBRARY) {
    const p = t.build();
    for (let lvl = 0; lvl < p.levels; lvl++) {
      const pts = (p.hydro?.points ?? []).filter((q) => q.level === lvl);
      const inside = wetClusters(pts).flatMap((c) => c.points);
      assert.equal(inside.length, pts.length, p.name);
    }
  }
});

console.log("\nRED SANITARIA · lógica de una casa");
for (const t of ARCHITECTURAL_LIBRARY) {
  const p = t.build();
  ok(`${p.name}: una sola acometida y un solo registro (en el primer piso, fuera de la casa)`, () => {
    const nets = Array.from({ length: p.levels }, (_, l) => buildPlumbingNetwork(p, l));
    const registros = nets.flatMap((x) => x.fittings.filter((f) => f.kind === "registro"));
    const acometidas = nets.flatMap((x) => x.fittings.filter((f) => f.kind === "acometida"));
    assert.equal(registros.length, 1);
    assert.equal(acometidas.length, 1);
    assert.ok(nets[0].outlet && nets[0].inlet);
    assert.ok(nets.slice(1).every((x) => x.outlet === null && x.inlet === null), "los pisos de arriba no tienen acometida propia");
    // fuera de la huella: x < 0 (la caja no queda dentro de un cuarto)
    assert.ok(registros[0].at[0] < 0 && acometidas[0].at[0] < 0);
    assert.deepEqual([registros[0].at[0], registros[0].at[1]], [...HYDRAULIC_MAIN.drain]);
  });
  ok(`${p.name}: cada núcleo descarga por SU bajante al colector, no con un tubo por aparato hasta la esquina`, () => {
    for (let lvl = 0; lvl < p.levels; lvl++) {
      const net = buildPlumbingNetwork(p, lvl);
      const [dx, dy] = HYDRAULIC_MAIN.drain;
      for (const cl of net.clusters) {
        const drains = net.pipes.filter((q) => q.kind === "desague" && q.fixture);
        // ningún desagüe de aparato termina en el registro: terminan en la bajante del núcleo
        for (const q of drains) assert.ok(Math.hypot(q.to[0] - dx, q.to[1] - dy) > 0.5, `${q.id} va directo al registro`);
        // el colector del núcleo nace en su bajante y llega al eje del registro
        const collectors = net.pipes.filter((q) => q.kind === "desague" && !q.fixture && q.from[0] === cl.x && q.from[1] === cl.y);
        assert.ok(collectors.length >= 1, `núcleo ${cl.id} sin colector`);
        const reach = net.pipes.filter((q) => q.kind === "desague" && !q.fixture && q.to[0] === dx && q.to[1] === dy);
        assert.ok(reach.length >= 1, "el colector no llega al registro");
      }
    }
  });
  ok(`${p.name}: los desagües de cada aparato llegan a la bajante de su núcleo`, () => {
    for (let lvl = 0; lvl < p.levels; lvl++) {
      const net = buildPlumbingNetwork(p, lvl);
      for (const cl of net.clusters) {
        for (const pt of cl.points) {
          const last = net.pipes.filter((q) => q.kind === "desague" && q.fixture === pt.kind).find((q) => Math.hypot(q.to[0] - cl.x, q.to[1] - cl.y) < 0.01 && Math.hypot(q.from[0] - pt.x, q.from[1] - pt.y) < 2.6);
          assert.ok(last, `${pt.kind} del ${cl.id} no llega a su bajante`);
        }
      }
    }
  });
  ok(`${p.name}: reglas RAS en verde en cada piso (conectividad · Ø · pendiente · registro)`, () => {
    for (let lvl = 0; lvl < p.levels; lvl++) {
      const pts = (p.hydro?.points ?? []).filter((q) => q.level === lvl);
      const bad = checkRas(buildPlumbingNetwork(p, lvl), pts).filter((f) => !f.ok);
      for (const b of bad) console.log(`      ✗ ${b.rule}: ${b.measured}`);
      assert.equal(bad.length, 0, `nivel ${lvl}`);
    }
  });
  ok(`${p.name}: ventilación coherente (sale a la losa o, si tiene un cuarto encima, VAA)`, () => {
    for (let lvl = 0; lvl < p.levels; lvl++) {
      const net = buildPlumbingNetwork(p, lvl);
      const fft = p.floorToFloor, z0 = lvl * fft;
      for (const cl of net.clusters) {
        const covered = p.rooms.some((r) => r.level === lvl + 1 && cl.x >= r.x - 0.05 && cl.x <= r.x + r.width + 0.05 && cl.y >= r.y - 0.05 && cl.y <= r.y + r.depth + 0.05);
        const toRoof = lvl === p.levels - 1 || !covered;
        const vents = net.pipes.filter((q) => q.kind === "ventilacion" && q.from[0] === cl.x && q.from[1] === cl.y);
        assert.equal(vents.length, 1, `núcleo ${cl.id}`);
        const vaa = net.fittings.some((f) => f.kind === "vaa" && f.at[0] === cl.x && f.at[1] === cl.y);
        if (toRoof) {
          // termina por encima de la losa del último piso
          assert.ok(vents[0].to[2] > p.levels * fft, "la ventilación debe salir sobre la losa");
          assert.ok(!vaa);
        } else {
          // no atraviesa el cuarto de arriba: se queda bajo el techo de su propio piso
          assert.ok(vents[0].to[2] < z0 + fft, "atraviesa el cuarto del piso de arriba");
          assert.ok(vaa, "sin VAA");
        }
      }
    }
  });
}

console.log("\nALTURAS · las redes traen la altura absoluta de su piso (piso 2 ≠ techo)");
ok("tubos, cables y tablero de un piso caen DENTRO de ese piso, nunca por encima de la losa", () => {
  for (const t of ARCHITECTURAL_LIBRARY.filter((x) => x.levels === 2)) {
    const p = t.build();
    const fft = p.floorToFloor;
    for (let lvl = 0; lvl < 2; lvl++) {
      const z0 = lvl * fft;
      const hyd = buildPlumbingNetwork(p, lvl);
      const ele = buildElectricalNetwork(p, lvl);
      // lo que pertenece a un aparato o punto del piso: entre su losa y su techo
      for (const q of [...hyd.pipes.filter((x) => x.fixture), ...ele.conduits, ...ele.cables]) {
        const zs = [q.from[2], q.to[2]];
        assert.ok(zs.every((z) => z > z0 - fft * 0.35 && z < z0 + fft + 0.05), `${q.id} del piso ${lvl} fuera del piso: ${zs}`);
      }
      assert.ok(Math.abs(ele.panel.at[2] - (z0 + 1.4)) < 0.01, "el tablero a 1.40 m del piso que le toca");
      // el montante y los colectores suben desde el suelo hasta la altura de ESTE piso
      for (const q of hyd.pipes.filter((x) => x.kind === "alimentacion" && !x.fixture)) {
        assert.ok(Math.abs(q.to[2] - (z0 + 0.3)) < 0.011, `alimentación del piso ${lvl} no llega a su altura`);
      }
    }
  }
});
ok("la pendiente de cada tramo horizontal es la adoptada (2 %)", () => {
  const p = ARCHITECTURAL_LIBRARY[0].build();
  for (const q of buildPlumbingNetwork(p, 0).pipes.filter((x) => x.kind === "desague")) {
    const h = Math.hypot(q.to[0] - q.from[0], q.to[1] - q.from[1]);
    if (h >= 0.2) assert.ok((q.from[2] - q.to[2]) / h >= DRAIN_SLOPE - 0.003, `${q.id} sin pendiente`);
  }
});

console.log("\nLÁMINA I-02 · dibuja la misma red");
ok("el primer piso trae acometida, contador y registro; el segundo no", () => {
  const p = ARCHITECTURAL_LIBRARY.find((x) => x.levels === 2)!.build();
  const t0 = texts(hydroSheetPrimitives(p, 0)), t1 = texts(hydroSheetPrimitives(p, 1));
  assert.match(t0, /ACUEDUCTO/); assert.match(t0, /CONTADOR/); assert.match(t0, /C\.I\./); assert.match(t0, /MONTANTE/);
  assert.doesNotMatch(t1, /ACUEDUCTO/);
  // en el piso 2 "contador" y "caja" solo aparecen en las notas, no como aparato dibujado
  assert.equal(t1.split("CONTADOR").length - 1, 1);
  assert.equal(t1.split("C.I. Ø 0.70").length - 1, 1);
  assert.match(t1, /BAJA DE PB/); assert.match(t1, /BAJA A C\.I\. DE PB/);
  // el último piso siempre ventea a la losa: su bajante no lleva válvula
  assert.match(t1, /\| VENT Ø2" \+0\.30 \|/);
  assert.doesNotMatch(t1, /AGUA Ø1\/2" \| V\.A\.A\./);
  assert.match(t0, /MONTANTE/);
});

console.log("\nVENTILACIÓN SEGÚN LO DE ARRIBA · el primer piso ventea si no hay cuarto encima");
ok("bajo una terraza o un balcón ventea a la losa; bajo un cuarto, válvula de admisión de aire", () => {
  const base = ARCHITECTURAL_LIBRARY[0].build();
  const bajoCuarto = { ...base, levels: 2 as const, rooms: [...base.rooms, ...base.rooms.map((r) => ({ ...r, level: 1 }))] };
  // todos los núcleos del primer piso quedan tapados por un cuarto del piso 2
  for (const cl of wetClusters((base.hydro?.points ?? []).filter((q) => q.level === 0))) {
    const net = buildPlumbingNetwork(bajoCuarto, 0);
    assert.ok(net.fittings.some((f) => f.kind === "vaa" && f.at[0] === cl.x && f.at[1] === cl.y), `el núcleo ${cl.id} tapado no lleva VAA`);
  }
  // y en la casa de un solo piso, el mismo núcleo sale a la losa
  for (const cl of wetClusters((base.hydro?.points ?? []).filter((q) => q.level === 0))) {
    const net = buildPlumbingNetwork(base, 0);
    assert.ok(!net.fittings.some((f) => f.kind === "vaa"), "una casa de un piso no necesita VAA");
    assert.ok(net.pipes.some((q) => q.kind === "ventilacion" && q.from[0] === cl.x && q.to[2] > base.floorToFloor));
  }
});
ok("cada núcleo aparece con su bajante rotulada", () => {
  const p = ARCHITECTURAL_LIBRARY[0].build();
  const txt = texts(hydroSheetPrimitives(p, 0));
  for (const cl of wetClusters((p.hydro?.points ?? []).filter((q) => q.level === 0))) assert.match(txt, new RegExp(`BJ 3" · ${cl.id}`));
});

console.log("\nCUBIERTA PLANA · pendientes, sumideros, rellas y bajantes");
ok("losa grande: dos sumideros en diagonal; losa chica: uno pegado al muro", () => {
  assert.equal(flatRoofDrainage(10, 9).length, 2);
  const small = flatRoofDrainage(5, 4.5);
  assert.equal(small.length, 1);
  assert.ok(small[0].y < 0.6, "el sumidero de una losa chica no va al centro");
});
ok("sumideros, bajantes y rellas adentro de la losa; flechas hacia el sumidero", () => {
  for (const [W, D] of [[8, 8], [10, 9], [6, 12], [5, 4.5]] as Array<[number, number]>) {
    for (const dr of flatRoofDrainage(W, D)) {
      for (const pt of [dr, dr.bajante]) assert.ok(pt.x > 0 && pt.x < W && pt.y >= 0 && pt.y <= D);
      assert.ok(dr.slopes.length >= 2);
      for (const sl of dr.slopes) {
        assert.ok(Math.hypot(sl.x2 - dr.x, sl.y2 - dr.y) < Math.hypot(sl.x1 - dr.x, sl.y1 - dr.y), "la flecha no apunta al sumidero");
        assert.ok(sl.x2 > 0 && sl.x2 < W && sl.y2 > 0 && sl.y2 < D);
      }
    }
  }
});
ok("la lámina A-05 de una casa con terraza plana ya no sale a dos aguas", () => {
  for (const t of ARCHITECTURAL_LIBRARY.filter((x) => x.roofType === "terraza_plana")) {
    const p = t.build();
    const txt = texts(roofPlanPrimitives(p));
    assert.doesNotMatch(txt, /CUMBRERA|CERCHA/, p.name);
    assert.match(txt, /RELLA 20×10 · CANALETA/);
    assert.match(txt, /SUMIDERO Ø4" · BJP Ø4"/);
    assert.match(txt, /PENDIENTE MÍN\. 2%/);
    assert.match(txt, /ANTEPECHO/);
    const a05 = sheetContents(p).find((sh) => sh.code === "A-05")!;
    assert.equal(a05.title, "TERRAZA PLANA — PENDIENTES · SUMIDEROS · BAJANTES");
  }
});
ok("las de techo a dos aguas siguen a dos aguas, con canaletas y bajantes", () => {
  for (const t of ARCHITECTURAL_LIBRARY.filter((x) => x.roofType === "dos_aguas")) {
    const txt = texts(roofPlanPrimitives(t.build()));
    assert.match(txt, /CUMBRERA/);
    assert.match(txt, /BJS 3in/);
  }
});

console.log(`\n${n} pruebas OK`);
