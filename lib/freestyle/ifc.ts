/**
 * 🧊 Escritor IFC4 para Skill 0.0 Freestyle — liviano (~40–120 KB),
 * determinístico y compatible con web-ifc, Revit y BIMvision.
 *
 * Cada barra se extruye exactamente desde nodeA hacia nodeB usando su perfil
 * real (guadua hueca, madera rectangular, perfil I o tubo de acero).
 */

import type { FreestyleModel, FreestyleMember, MemberProfile } from "./schema";
import { JOINT_CATALOG } from "./joints";

const f = (n: number) => {
  const v = Math.round(n * 10000) / 10000;
  const s = Object.is(v, -0) ? "0" : String(v);
  return s.includes(".") ? s : `${s}.`;
};
const esc = (s: string) => s.replace(/'/g, "''");

// GUID buildingSMART determinístico de 22 caracteres
const B64 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$";
function makeGuid(seed: string): string {
  let h1 = 2166136261 >>> 0, h2 = 33554467 >>> 0, h3 = 16777619 >>> 0, h4 = 1013904223 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    const c = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 2246822519) >>> 0;
    h3 = Math.imul(h3 ^ (c * 31), 3266489917) >>> 0;
    h4 = Math.imul(h4 ^ (c + 7), 668265263) >>> 0;
  }
  const bytes = [
    (h1 >>> 24) & 3, (h1 >>> 16) & 255, (h1 >>> 8) & 255, h1 & 255,
    (h2 >>> 24) & 255, (h2 >>> 16) & 255, (h2 >>> 8) & 255, h2 & 255,
    (h3 >>> 24) & 255, (h3 >>> 16) & 255, (h3 >>> 8) & 255, h3 & 255,
    (h4 >>> 24) & 255, (h4 >>> 16) & 255, (h4 >>> 8) & 255, h4 & 255,
  ];
  let out = B64[bytes[0] & 63];
  for (let i = 1; i < 16; i += 3) {
    const v = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out += B64[(v >>> 18) & 63] + B64[(v >>> 12) & 63] + B64[(v >>> 6) & 63] + B64[v & 63];
  }
  return out;
}

const COLORS: Record<string, [number, number, number]> = {
  guadua: [0.68, 0.48, 0.22],
  madera: [0.55, 0.34, 0.16],
  acero: [0.38, 0.45, 0.50],
  concreto: [0.66, 0.68, 0.65],
  esterilla: [0.76, 0.62, 0.38],
  cubierta: [0.58, 0.28, 0.18],
  panel: [0.46, 0.48, 0.54],
};

export function freestyleToIfc(model: FreestyleModel): string {
  const lines: string[] = [
    "ISO-10303-21;",
    "HEADER;",
    "FILE_DESCRIPTION(('ObraHub Skill 0.0 Freestyle — modelo parametrico 3D'),'2;1');",
    `FILE_NAME('${esc(model.name)}.ifc','2026-12-01T00:00:00',('ObraHub Freestyle'),('Cratere S.A.S.'),'ObraHub Freestyle IFC4','ObraHub','');`,
    "FILE_SCHEMA(('IFC4'));",
    "ENDSEC;",
    "DATA;",
  ];

  let next = 0;
  const id = () => ++next;
  const cache = new Map<string, number>();
  const ent = (sig: string, build: (n: number) => string): number => {
    const hit = cache.get(sig);
    if (hit) return hit;
    const n = id();
    lines.push(build(n));
    cache.set(sig, n);
    return n;
  };

  const pt2 = (x: number, y: number) => ent(`P2:${f(x)},${f(y)}`, (n) => `#${n}= IFCCARTESIANPOINT((${f(x)},${f(y)}));`);
  const pt3 = (x: number, y: number, z: number) => ent(`P3:${f(x)},${f(y)},${f(z)}`, (n) => `#${n}= IFCCARTESIANPOINT((${f(x)},${f(y)},${f(z)}));`);
  const dir2 = (x: number, y: number) => ent(`D2:${f(x)},${f(y)}`, (n) => `#${n}= IFCDIRECTION((${f(x)},${f(y)}));`);
  const dir3 = (x: number, y: number, z: number) => ent(`D3:${f(x)},${f(y)},${f(z)}`, (n) => `#${n}= IFCDIRECTION((${f(x)},${f(y)},${f(z)}));`);
  const axis2 = ent("A2", (n) => `#${n}= IFCAXIS2PLACEMENT2D(#${pt2(0, 0)},#${dir2(1, 0)});`);
  const axisZ = ent("AZ", (n) => `#${n}= IFCAXIS2PLACEMENT3D(#${pt3(0, 0, 0)},#${dir3(0, 0, 1)},#${dir3(1, 0, 0)});`);

  const person = ent("PERS", (n) => `#${n}= IFCPERSON($,'ObraHub','Freestyle',$,$,$,$,$);`);
  const org = ent("ORG", (n) => `#${n}= IFCORGANIZATION($,'Cratere S.A.S. — ObraHub',$,$,$);`);
  const pando = ent("PANDO", (n) => `#${n}= IFCPERSONANDORGANIZATION(#${person},#${org},$);`);
  const app = ent("APP", (n) => `#${n}= IFCAPPLICATION(#${org},'1.0','ObraHub Freestyle','ObraHub-FS');`);
  const owner = ent("OWNER", (n) => `#${n}= IFCOWNERHISTORY(#${pando},#${app},$,.ADDED.,$,#${pando},#${app},1764547200);`);

  const lu = ent("LU", (n) => `#${n}= IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);`);
  const au = ent("AU", (n) => `#${n}= IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.);`);
  const vu = ent("VU", (n) => `#${n}= IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.);`);
  const units = ent("UNITS", (n) => `#${n}= IFCUNITASSIGNMENT((#${lu},#${au},#${vu}));`);

  const ctx = ent("CTX", (n) => `#${n}= IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#${axisZ},$);`);
  const proj = ent("PROJ", (n) => `#${n}= IFCPROJECT('${makeGuid(model.name + ":P")}',#${owner},'${esc(model.name)}',$,$,$,$,(#${ctx}),#${units});`);
  const sitePl = ent("SPL", (n) => `#${n}= IFCLOCALPLACEMENT($,#${axisZ});`);
  const site = ent("SITE", (n) => `#${n}= IFCSITE('${makeGuid(model.name + ":S")}',#${owner},'Sitio',$,$,#${sitePl},$,$,.ELEMENT.,$,$,0.,$,$);`);
  const bldgPl = ent("BPL", (n) => `#${n}= IFCLOCALPLACEMENT(#${sitePl},#${axisZ});`);
  const bldg = ent("BLDG", (n) => `#${n}= IFCBUILDING('${makeGuid(model.name + ":B")}',#${owner},'${esc(model.name)}',$,$,#${bldgPl},$,$,.ELEMENT.,$,$,$);`);
  const stPl = ent("STPL", (n) => `#${n}= IFCLOCALPLACEMENT(#${bldgPl},#${axisZ});`);
  const storey = ent("ST0", (n) => `#${n}= IFCBUILDINGSTOREY('${makeGuid(model.name + ":N0")}',#${owner},'Nivel 0.00',$,$,#${stPl},$,$,.ELEMENT.,0.);`);

  ent("AGG1", (n) => `#${n}= IFCRELAGGREGATES('${makeGuid(model.name + ":A1")}',#${owner},$,$,#${proj},(#${site}));`);
  ent("AGG2", (n) => `#${n}= IFCRELAGGREGATES('${makeGuid(model.name + ":A2")}',#${owner},$,$,#${site},(#${bldg}));`);
  ent("AGG3", (n) => `#${n}= IFCRELAGGREGATES('${makeGuid(model.name + ":A3")}',#${owner},$,$,#${bldg},(#${storey}));`);

  const styleOf = (key: string) => {
    const [r, g, b] = COLORS[key] ?? COLORS.concreto;
    const col = ent(`COL:${key}`, (n) => `#${n}= IFCCOLOURRGB($,${f(r)},${f(g)},${f(b)});`);
    const sh = ent(`SH:${key}`, (n) => `#${n}= IFCSURFACESTYLESHADING(#${col},0.);`);
    const st = ent(`ST:${key}`, (n) => `#${n}= IFCSURFACESTYLE('${esc(key)}',.BOTH.,(#${sh}));`);
    return ent(`PSA:${key}`, (n) => `#${n}= IFCPRESENTATIONSTYLEASSIGNMENT((#${st}));`);
  };
  const matOf = (label: string) => ent(`MAT:${label}`, (n) => `#${n}= IFCMATERIAL('${esc(label)}',$,$);`);

  const products: number[] = [];
  let seq = 0;

  const addProduct = (solid: number, entity: string, name: string, colorKey: string, matLabel: string, tail: string) => {
    const tag = `${seq++}:${name}`;
    ent(`STI:${solid}`, (n) => `#${n}= IFCSTYLEDITEM(#${solid},(#${styleOf(colorKey)}),$);`);
    const sr = id();
    lines.push(`#${sr}= IFCSHAPEREPRESENTATION(#${ctx},'Body','SweptSolid',(#${solid}));`);
    const pds = id();
    lines.push(`#${pds}= IFCPRODUCTDEFINITIONSHAPE($,$,(#${sr}));`);
    const pl = ent(`PL:${tag}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${stPl},#${axisZ});`);
    const p = id();
    lines.push(`#${p}= ${entity}('${makeGuid(model.name + ":" + tag)}',#${owner},'${esc(name)}',$,$,#${pl},#${pds},${tail});`);
    ent(`RM:${tag}`, (n) => `#${n}= IFCRELASSOCIATESMATERIAL('${makeGuid(model.name + ":M:" + tag)}',#${owner},$,$,(#${p}),#${matOf(matLabel)});`);
    products.push(p);
    return p;
  };

  const boxSolid = (cx: number, cy: number, z0: number, w: number, d: number, h: number) => {
    const prof = ent(`RP:${f(w)},${f(d)}`, (n) => `#${n}= IFCRECTANGLEPROFILEDEF(.AREA.,$,#${axis2},${f(w)},${f(d)});`);
    const pl = id();
    lines.push(`#${pl}= IFCAXIS2PLACEMENT3D(#${pt3(cx, cy, z0)},#${dir3(0, 0, 1)},#${dir3(1, 0, 0)});`);
    const s = id();
    lines.push(`#${s}= IFCEXTRUDEDAREASOLID(#${prof},#${pl},#${dir3(0, 0, 1)},${f(h)});`);
    return s;
  };

  const profileId = (p: MemberProfile): number => {
    if (p.kind === "guadua_hueca") {
      return ent(`PCH:${f(p.d)},${f(p.t)}`, (n) => `#${n}= IFCCIRCLEHOLLOWPROFILEDEF(.AREA.,'Guadua',#${axis2},${f(p.d / 2)},${f(p.t)});`);
    }
    if (p.kind === "madera_rect") {
      return ent(`PMR:${f(p.w)},${f(p.h)}`, (n) => `#${n}= IFCRECTANGLEPROFILEDEF(.AREA.,'Madera',#${axis2},${f(p.w)},${f(p.h)});`);
    }
    if (p.kind === "acero_tubo") {
      return ent(`PST:${f(p.w)},${f(p.h)},${f(p.t)}`, (n) => `#${n}= IFCRECTANGLEHOLLOWPROFILEDEF(.AREA.,'Tubo',#${axis2},${f(p.w)},${f(p.h)},${f(p.t)},$,$);`);
    }
    return ent(`PSI:${f(p.d)},${f(p.b)},${f(p.tw)},${f(p.tf)}`, (n) => `#${n}= IFCISHAPEPROFILEDEF(.AREA.,'Perfil I',#${axis2},${f(p.b)},${f(p.d)},${f(p.tw)},${f(p.tf)},$,$,$);`);
  };

  const nodeMap = new Map(model.nodes.map((n) => [n.id, n]));

  // 1. Dados de concreto (IFCFOOTING)
  for (const ft of model.footings) {
    const n = nodeMap.get(ft.nodeId);
    if (!n) continue;
    const solid = boxSolid(n.x, n.y, 0, ft.w, ft.d, ft.h);
    addProduct(solid, "IFCFOOTING", `Dado concreto ${ft.nodeId}`, "concreto", "Concreto 3000 PSI", "$,.PAD_FOOTING.");
  }

  // 2. Barras estructurales (IFCCOLUMN / IFCBEAM / IFCMEMBER)
  for (const m of model.members) {
    const a = nodeMap.get(m.from);
    const b = nodeMap.get(m.to);
    if (!a || !b) continue;
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const L = Math.hypot(dx, dy, dz);
    if (L < 0.05) continue;
    const ux = dx / L, uy = dy / L, uz = dz / L;
    // RefDirection ortogonal al eje de la barra
    const ref = Math.abs(uz) > 0.95 ? dir3(1, 0, 0) : dir3(0, 0, 1);
    const pl = id();
    lines.push(`#${pl}= IFCAXIS2PLACEMENT3D(#${pt3(a.x, a.y, a.z)},#${dir3(ux, uy, uz)},#${ref});`);
    const s = id();
    lines.push(`#${s}= IFCEXTRUDEDAREASOLID(#${profileId(m.profile)},#${pl},#${dir3(0, 0, 1)},${f(L)});`);

    const entity =
      m.role === "columna" ? "IFCCOLUMN"
      : m.role === "viga" || m.role === "correa" ? "IFCBEAM"
      : "IFCMEMBER";
    const predefined =
      entity === "IFCCOLUMN" ? ".COLUMN."
      : entity === "IFCBEAM" ? ".BEAM."
      : m.role === "riostra" || m.role === "diagonal" ? ".BRACE."
      : ".CHORD.";
    const matLabel =
      m.material === "guadua" ? "Guadua angustifolia"
      : m.material === "madera" ? "Madera estructural"
      : "Acero estructural A36";
    addProduct(s, entity, `${m.id} ${m.role} (${m.material})`, m.material, matLabel, `$,${predefined}`);
  }

  // 3. Uniones constructivas (pletinas + pernos)
  const boltProf = ent("PBLT", (n) => `#${n}= IFCCIRCLEPROFILEDEF(.AREA.,'Perno',#${axis2},0.008);`);
  for (const j of model.joints) {
    const n = nodeMap.get(j.nodeId);
    if (!n) continue;
    const spec = JOINT_CATALOG[j.type];
    if (spec?.plateBox) {
      const pb = spec.plateBox;
      const s = boxSolid(n.x, n.y, Math.max(0, n.z - pb.h / 2), pb.w, pb.d, pb.h);
      addProduct(s, "IFCPLATE", `Herraje ${j.type} (${j.nodeId})`, "acero", "Acero A36", "$,.SHEET.");
    }
    // 1 perno representativo por unión (liviano)
    const pl = id();
    lines.push(`#${pl}= IFCAXIS2PLACEMENT3D(#${pt3(n.x - 0.08, n.y, n.z)},#${dir3(1, 0, 0)},#${dir3(0, 0, 1)});`);
    const bs = id();
    lines.push(`#${bs}= IFCEXTRUDEDAREASOLID(#${boltProf},#${pl},#${dir3(0, 0, 1)},0.16);`);
    addProduct(bs, "IFCMECHANICALFASTENER", `Pernos x${j.bolts} Ø${j.boltDiameterMm}mm (${j.nodeId})`, "acero", "Acero A325", `$,${f(j.boltDiameterMm / 1000)},0.16,.BOLT.`);
  }

  // 4. Superficies (cubierta, esterilla, paneles, gradas, placa de piso)
  for (const sf of model.surfaces) {
    const xs = sf.corners.map((c) => c[0]);
    const ys = sf.corners.map((c) => c[1]);
    const zs = sf.corners.map((c) => c[2]);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    const minZ = Math.min(...zs), maxZ = Math.max(...zs);
    const w = Math.max(0.05, maxX - minX);
    const d = Math.max(0.05, maxY - minY);
    const h = Math.max(sf.thickness, maxZ - minZ);
    const solid = boxSolid((minX + maxX) / 2, (minY + maxY) / 2, minZ, w, d, h);
    const colorKey = sf.kind === "esterilla" ? "esterilla" : sf.kind === "panel" ? "panel" : sf.kind === "placa_piso" ? "concreto" : "cubierta";
    const entity = sf.kind === "panel" ? "IFCCOVERING" : "IFCSLAB";
    const tail = entity === "IFCCOVERING" ? "$,.CLADDING." : sf.kind === "cubierta" ? "$,.ROOF." : "$,.FLOOR.";
    addProduct(solid, entity, `${sf.id} ${sf.material}`, colorKey, sf.material, tail);
  }

  if (products.length > 0) {
    ent("CONT", (n) => `#${n}= IFCRELCONTAINEDINSPATIALSTRUCTURE('${makeGuid(model.name + ":C")}',#${owner},$,$,(${products.map((p) => `#${p}`).join(",")}),#${storey});`);
  }

  lines.push("ENDSEC;", "END-ISO-10303-21;");
  return lines.join("\n");
}
