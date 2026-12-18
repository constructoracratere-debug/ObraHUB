// REBAR CHECK · lee el IFC generado, reconstruye el EJE de cada varilla y mide:
//   1) extremos "flotando": que no tocan ninguna otra varilla (salvo la punta
import { writeFileSync } from "node:fs";
//      libre de un gancho, que por definición termina libre), y
//   2) barras longitudinales que NINGÚN fleje encierra ("canastas sin amarrar").
//   node scripts/check-rebar.mjs
import { execSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

execSync("npx tsc lib/design/ifc.ts lib/design/schema.ts lib/design/materials.ts lib/design/materials3d.ts lib/design/symbols.ts lib/design/views.ts lib/design/knowledge.ts lib/design/validate.ts lib/design/geometry.ts lib/design/plumbing.ts lib/design/electrical.ts lib/design/nsr10-check.ts --outDir .tmp-rb --module commonjs --target es2020 --skipLibCheck --esModuleInterop", { stdio: "inherit" });
const req = createRequire(import.meta.url);
const { planToIfc } = req(path.join(process.cwd(), ".tmp-rb", "design", "ifc.js"));
const { sanitizeFloorPlan } = req(path.join(process.cwd(), ".tmp-rb", "design", "schema.js"));

const fft = 2.6, W = 7.8, D = 7.6;
const base = {
  version: 1, name: "Apto Repro", units: "m", floorToFloor: fft,
  outline: { width: W, depth: D }, wallThickness: { exterior: 0.15, interior: 0.1 },
  rooms: [
    { name: "Sala", type: "sala", x: 0, y: 0, width: 4, depth: 4, level: 0 },
    { name: "Cocina", type: "cocina", x: 4, y: 0, width: 3.8, depth: 4, level: 0 },
    { name: "Habitación 1", type: "habitacion", x: 0, y: 4, width: 3.8, depth: 3.6, level: 0 },
    { name: "Baño", type: "baño", x: 3.8, y: 4, width: 1.9, depth: 3.6, level: 0 },
    { name: "Habitación 2", type: "habitacion", x: 5.7, y: 4, width: 2.1, depth: 3.6, level: 0 },
  ],
  doors: [{ from: "Sala", to: "Cocina", width: 0.9 }, { from: "Sala", to: "Habitación 1", width: 0.9 }],
  windows: [{ room: "Sala", wall: "sur", x: 1, width: 1.4, sill: 1, height: 1.2 }],
  structure: {
    system: "mamposteria_confinada",
    axes: [
      { label: "A", orientation: "vertical", at: 0 }, { label: "B", orientation: "vertical", at: 3.9 }, { label: "C", orientation: "vertical", at: W },
      { label: "1", orientation: "horizontal", at: 0 }, { label: "2", orientation: "horizontal", at: 4.0 }, { label: "3", orientation: "horizontal", at: D },
    ],
  },
};

/** Eje de cada varilla en coordenadas de proyecto: {p1, p2, r, name}. */
function barsOf(text) {
  const byId = new Map();
  for (const line of text.split("\n")) {
    const m = /^#(\d+)=\s*([A-Z0-9]+)\((.*)\);\s*$/.exec(line);
    if (m) byId.set(m[1], { type: m[2], args: m[3] });
  }
  const vec = (s) => { const v = s?.args.match(/\((.*)\)$/)?.[1].split(",").map(Number); return v && v.length === 3 && v.every(Number.isFinite) ? v : [0, 0, 0]; };
  const ids = (s) => ((s?.args ?? s ?? "").match(/#(\d+)/g) ?? []).map((x) => x.slice(1));

  /** IFCAXIS2PLACEMENT3D o IFCLOCALPLACEMENT → origen y eje Z en proyecto. */
  const frame = (id) => {
    const e = byId.get(String(id));
    if (!e) return { o: [0, 0, 0], z: [0, 0, 1] };
    if (e.type === "IFCAXIS2PLACEMENT3D") {
      const [pt, ax] = ids(e.args);
      const z = vec(byId.get(String(ax)));
      return { o: vec(byId.get(String(pt))), z: z.length === 3 && z.some((v) => v) ? z : [0, 0, 1] };
    }
    const [parent, inner] = ids(e.args);
    const p = frame(parent);
    if (!inner) return p;
    const i = frame(inner);
    return { o: p.o.map((v, k) => v + i.o[k]), z: i.z };
  };

  const bars = [];
  for (const e of byId.values()) {
    if (e.type !== "IFCREINFORCINGBAR") continue;
    // IFCREINFORCINGBAR(guid,owner,name,descr,objectType,placement,rep,BarLength,Ø,color,role,bends)
    const name = e.args.match(/^[^,]+,[^,]+,'((?:[^']|'')*)'/)?.[1] ?? "?";
    const [placement, rep] = e.args.match(/,\$,\$,#(\d+),#(\d+),/).slice(1).map(Number);
    const tail = e.args.slice(e.args.indexOf(`,#${rep},`) + `,#${rep},`.length).split(",");
    const r = Number(tail[1]) / 2;
    // Representation → ShapeRepresentation → solid
    const srId = ids(byId.get(String(rep))?.args)[0];
    const solidId = ids(byId.get(String(srId))?.args).at(-1); // el último # es el solid (el primero es el contexto)
    const solid = byId.get(String(solidId));
    const m = solid?.type === "IFCEXTRUDEDAREASOLID" ? solid.args.match(/^(#\d+),(#\d+),(#\d+),([\d.]+)$/) : null;
    if (!m) continue;
    const pl = frame(placement);            // producto: tienda del nivel (z0)
    const loc = frame(m[2].replace("#", ""));                // miembro: origen + dirección de extrusión
    const o = pl.o.map((v, k) => v + loc.o[k]);
    bars.push({ p1: o, p2: o.map((v, k) => v + loc.z[k] * Number(m[4])), r: Number.isFinite(r) && r > 0 ? r : 0.0048, name });
  }
  return bars;
}

const distPtSeg = (p, a, b) => {
  const ab = b.map((v, i) => v - a[i]);
  const den = ab.reduce((s, v) => s + v * v, 0);
  const t = den ? Math.max(0, Math.min(1, ab.reduce((s, v, i) => s + v * (p[i] - a[i]), 0) / den)) : 0;
  return Math.hypot(...a.map((v, i) => v + ab[i] * t - p[i]));
};
const distSegSeg = (a1, a2, b1, b2) => {
  // se muestrea el segmento CORTO (paso ≤ 5 mm) contra el largo como segmento
  const L1 = Math.hypot(...a1.map((v, i) => a2[i] - v)), L2 = Math.hypot(...b1.map((v, i) => b2[i] - v));
  const [p1, p2, q1, q2] = L1 <= L2 ? [a1, a2, b1, b2] : [b1, b2, a1, a2];
  const L = Math.min(L1, L2), n = Math.max(1, Math.ceil(L / 0.005));
  let best = Infinity;
  for (let i = 0; i <= n; i++) best = Math.min(best, distPtSeg(p1.map((v, k) => v + (p2[k] - v) * (i / n)), q1, q2));
  return best;
};

let pass = 0, fail = 0;
const check = (name, cond, extra = "") => { if (cond) { pass++; console.log(`  ✓ ${name}`); } else { fail++; console.log(`  ✗ ${name}${extra ? " — " + extra : ""}`); } };

for (const [label, levels, found] of [["1 nivel (vista viva, sin fundaciones)", 1, false], ["1 nivel + fundaciones", 1, true], ["2 niveles + fundaciones", 2, true]]) {
  console.log(`\n${label}`);
  const plan = sanitizeFloorPlan({ ...base, levels });
  const text = planToIfc(plan, { includeFoundations: found });
  if (process.env.REBAR_DEBUG) writeFileSync(".tmp-rb/dump.ifc", text);
  const bars = barsOf(text);
  console.log(`  varillas: ${bars.length} · IFC ${(text.length / 1e6).toFixed(2)} MB`);
  // Un lector que pusiera todo en el origen daría "0 flotando" sin querer: se exige
  // que las varillas ocupen el volumen real del edificio.
  { const zs = bars.flatMap((b) => [b.p1[2], b.p2[2]]);
    if (process.env.REBAR_DEBUG && zs.some(Number.isNaN)) console.log('    NaN:', bars.filter((b) => [...b.p1, ...b.p2].some(Number.isNaN)).slice(0, 4).map((b) => b.name).join(' | '));
  check(`el lector ubica las varillas en el edificio (z ${Math.min(...zs).toFixed(2)}…${Math.max(...zs).toFixed(2)} m)`, Math.min(...zs) < -1 && Math.max(...zs) > fft - 0.3 || (!found && Math.max(...zs) > fft - 0.3)); }
  const isStirrup = (b) => /^Fleje/.test(b.name);
  check(`el lector encuentra las varillas (${bars.length})`, bars.length > 500);
  const touches = (b, p, o) => o !== b && distPtSeg(p, o.p1, o.p2) <= b.r + o.r + 0.003;

  // 1) extremos flotando (la punta libre de un gancho no cuenta)
  const floating = [];
  for (const b of bars) {
    const freeEnds = /^(Gancho|Alambre)/.test(b.name) ? [b.p2] : / G[12]$/.test(b.name) ? [b.p2] : [];
    for (const p of [b.p1, b.p2]) {
      if (freeEnds.some((q) => q === p)) continue;
      if (/^Traslapo/.test(b.name) && p === b.p2) continue; // punta libre del traslapo: va amarrada y dentro de la jaula del piso de arriba
      if (!bars.some((o) => touches(b, p, o))) floating.push(`${b.name} @${p.map((v) => v.toFixed(2)).join(",")}`);
    }
  }
  // 2) barras longitudinales que ningún fleje toca a lo largo de su eje
  // El tramo de traslapo corre por DENTRO del fleje (pegado a la varilla que amarra)
  const caged = bars.filter((b) => /^Ø/.test(b.name));
  const uncaged = caged.filter((b) => {
    // flejes DISTINCT cuyo anillo queda pegado al eje de la barra (se necesitan ≥ 3)
    const near = new Set();
    for (const o of bars) {
      if (!isStirrup(o) || distSegSeg(b.p1, b.p2, o.p1, o.p2) > b.r + o.r + 0.003) continue;
      near.add(o.name.replace(/ [LG]\d$/, ""));
    }
    return near.size < 3;
  });
  // 3) un fleje debe ser un anillo CERRADO: cada lado arranca donde termina otro
  const rings = new Map();
  for (const b of bars) { const k = b.name.replace(/ [LG]\d$/, ""); if (/^Fleje/.test(b.name)) (rings.get(k) ?? rings.set(k, []).get(k)).push(b); }
  const open = [...rings].filter(([, sides]) => {
    const segs = sides.filter((s) => / L\d$/.test(s.name));
    if (segs.length !== 4) return true;
    return segs.some((s) => ![s.p1, s.p2].every((p) => segs.some((o) => o !== s && (distPtSeg(p, o.p1, o.p2) < 1e-4))));
  }).map(([k]) => k);
  const noHooks = [...rings].filter(([, sides]) => !sides.some((s) => / G[12]$/.test(s.name))).length;

  const kinds = [...new Set(floating.map((s) => s.split(" (")[0].replace(/ [xy]=.*$/, "").replace(/ \[T.*/, "").replace(/ (ini|fin)$/, "")))];
  if (process.env.REBAR_DEBUG) for (const b of bars.filter((x) => /cero negativo/i.test(x.name))) {
    const gap = (p) => Math.min(...bars.filter((o) => o !== b).map((o) => distPtSeg(p, o.p1, o.p2) - b.r - o.r));
    console.log("    dintel", b.name, "p1", b.p1.map((v) => v.toFixed(3)).join(","), "p2", b.p2.map((v) => v.toFixed(3)).join(","), "hueco", gap(b.p1).toFixed(3));
  }
  check(`ningún extremo de varilla flota (${floating.length})`, floating.length === 0, floating.slice(0, 8).join(" | "));
  if (floating.length) console.log(`    tipos: ${kinds.slice(0, 12).join(" · ")}`);
  check(`toda barra longitudinal va dentro de flejes (${uncaged.length} sueltas de ${caged.length})`, uncaged.length === 0, uncaged.slice(0, 6).map((b) => b.name).join(" | "));
  check(`todo fleje es un anillo cerrado (${open.length} abiertos de ${rings.size})`, open.length === 0, open.slice(0, 5).join(" | "));
  check(`todo fleje lleva ganchos a 135° (${noHooks} sin ganchos)`, noHooks === 0);
  check("hay traslapos entre pisos amarrados con alambre", levels < 2 || (bars.some((b) => /^Traslapo/.test(b.name)) && bars.some((b) => /^Alambre #18 amarre traslapo col/.test(b.name))));
  // Los vanos suben hasta la cadena de amarre (sin dinteles): no debe quedar ni un
  // fleje ni una varilla de dintel, porque flotarían sin concreto alrededor.
  check("sin armadura de dintel flotando (los vanos van hasta la cadena)", !bars.some((b) => /Dintel/i.test(b.name)), bars.filter((b) => /Dintel/i.test(b.name)).slice(0, 4).map((b) => b.name).join(" | "));
}

console.log(`\n${pass} ✓ · ${fail} ✗\n`);
process.exit(fail ? 1 : 0);
