/**
 * ✏️ Diseño IA — Escritor IFC4 (obra gris detallada + instalaciones).
 *
 * Genera texto STEP determinístico desde el mismo FloorPlan del DXF:
 *  · Muros por CAPAS DE MATERIAL (IfcMaterialLayerSet según sistema constructivo)
 *  · Columnas en intersecciones de la retícula, vigas sobre ejes, losa por nivel
 *  · Cimentación: zapatas aisladas bajo cada columna
 *  · Puertas/ventanas como sólidos con material propio (madera/vidrio)
 *  · Aparatos eléctricos e hidrosanitarios como bloques paramétricos NOMBRADOS
 *    (seleccionables en el visor IFC de ObraHub con su nombre)
 *
 * Reglas aprendidas del bug de placements: IFCCARTESIANPOINT SIEMPRE entidad
 * separada (nunca inline) y todo IFCAXIS2PLACEMENT3D referencia entidades #N.
 */

import type { FloorPlan, Room } from "./schema";
import { balconySpot } from "./schema";
import { WALL_ASSEMBLIES, CONCRETE, MEP_BLOCKS, MATERIALS } from "./materials";
import { mat3d, wallMatOf, roofMatOf, furnitureMatOf } from "./materials3d";
import { furniture3D } from "./symbols";
import { structureOf, chainPerimeter } from "./geometry";
import { FDN_BEAM_MIN } from "./nsr10-check";
import { buildPlumbingNetwork, type Pipe, type Fitting } from "./plumbing";
import { buildElectricalNetwork, AWG_MM } from "./electrical";
import { flatRoofDrainage } from "./roof-drain";

type Line = string;

export function planToIfc(plan: FloorPlan, opts: { includeFoundations?: boolean } = {}): string {
  /** includeFoundations=false → modelo CAJA LIMPIA en 000: nada por debajo
   *  de N+0.00 ni por encima del último nivel (la vista vivo y el editor
   *  trabajan así; el export/descarga lleva zapatas y contrapiso). */
  const FOUND = opts.includeFoundations !== false;
  guidCounter = 0; // reproducibilidad: cada generación parte de cero
  guidSeen.clear(); // los IDs de ESTA generación no ven los de la anterior
  // Identidad PERSISTENTE del proyecto (review #12): sin esto, Project/Site/
  // Building compartían GlobalId entre proyectos distintos (semillas fijas).
  guidScope = `${plan.name}|${plan.outline.width}x${plan.outline.depth}|L${plan.levels}|${plan.floorToFloor}|${plan.site?.city ?? ""}`;
  const lines: Line[] = [];
  let next = 0;
  const id = () => ++next;
  const cache = new Map<string, number>();

  /** Entidad cacheada por firma — determinismo y reuso de instancias. */
  const ent = (signature: string, build: (n: number) => string): number => {
    const hit = cache.get(signature);
    if (hit) return hit;
    const n = id();
    lines.push(build(n));
    cache.set(signature, n);
    return n;
  };

  const pt2 = (x: number, y: number) => ent(`P2:${x},${y}`, (n) => `#${n}= IFCCARTESIANPOINT((${f(x)},${f(y)}));`);
  const pt3 = (x: number, y: number, z: number) => ent(`P3:${x},${y},${z}`, (n) => `#${n}= IFCCARTESIANPOINT((${f(x)},${f(y)},${f(z)}));`);
  const dir3 = (x: number, y: number, z: number) => ent(`D3:${x},${y},${z}`, (n) => `#${n}= IFCDIRECTION((${f(x)},${f(y)},${f(z)}));`);
  const dir2 = (x: number, y: number) => ent(`D2:${x},${y}`, (n) => `#${n}= IFCDIRECTION((${f(x)},${f(y)}));`);

  const axisZ = ent("AZ", (n) => `#${n}= IFCAXIS2PLACEMENT3D(#${pt3(0, 0, 0)},#${dir3(0, 0, 1)},#${dir3(1, 0, 0)});`);
  const place3 = (x: number, y: number, z: number) =>
    ent(`PL:${x},${y},${z}`, (n) => `#${n}= IFCAXIS2PLACEMENT3D(#${pt3(x, y, z)},#${dir3(0, 0, 1)},${x !== 0 || y !== 0 ? `#${dir3(1, 0, 0)}` : `#${dir3(1, 0, 0)}`});`);

  const levels = Math.max(1, plan.levels);
  const fft = plan.floorToFloor;
  const { width: W, depth: D } = plan.outline;
  const system = plan.structure?.system ?? "concreto";
  const asm = WALL_ASSEMBLIES[system] ?? WALL_ASSEMBLIES.concreto;

  // ── Header + contexto ─────────────────────────────────────────────────────
  // Timestamp DETERMINISTA derivado del nombre (reproducibilidad byte a byte).
  let h0 = 0;
  for (const ch of plan.name) h0 = (h0 * 31 + ch.charCodeAt(0)) >>> 0;
  const epoch = 1735689600 + (h0 % 31536000); // base 2025-01-01 + hash
  const ts = new Date(epoch * 1000).toISOString().slice(0, 19);
  lines.unshift(
    "ISO-10303-21;",
    "HEADER;",
    "FILE_DESCRIPTION(('ObraHub — Diseño IA: modelo de obra gris + instalaciones'),'2;1');",
    `FILE_NAME('${plan.name.replace(/'/g, "")}.ifc','${ts}',('ObraHub Diseño IA'),('Cratere S.A.S.'),'ObraHub IFC Writer 1.0','ObraHub','');`,
    "FILE_SCHEMA(('IFC4'));",
    "ENDSEC;",
    "DATA;",
  );

  const person = ent("PERS", (n) => `#${n}= IFCPERSON($,'Pineda Escobar','Diego Orlando',$,$,$,$,$);`);
  const org = ent("ORG", (n) => `#${n}= IFCORGANIZATION($,'Cratere S.A.S. — ObraHub',$,$,$);`);
  const pando = ent("PANDO", (n) => `#${n}= IFCPERSONANDORGANIZATION(#${person},#${org},$);`);
  const app = ent("APP", (n) => `#${n}= IFCAPPLICATION(#${org},'1.0','ObraHub Diseño IA','ObraHub-IA');`);
  const owner = ent("OWNER", (n) => `#${n}= IFCOWNERHISTORY(#${pando},#${app},$,.ADDED.,$,#${pando},#${app},${epoch});`);

  const lengthUnit = ent("LU", (n) => `#${n}= IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);`);
  const areaUnit = ent("AU", (n) => `#${n}= IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.);`);
  const volUnit = ent("VU", (n) => `#${n}= IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.);`);
  // MASA: los IFCQUANTITYWEIGHT (acero kg) exigen su unidad declarada — sin
  // ella el archivo no es SI-completo (lo exige el QA ifcopenshell). OJO: el
  // enum IfcSIUnitName NO tiene KILOGRAM — kilogramo = prefijo .KILO. + GRAM.
  const massUnit = ent("MU", (n) => `#${n}= IFCSIUNIT(*,.MASSUNIT.,.KILO.,.GRAM.);`);
  const units = ent("UNITS", (n) => `#${n}= IFCUNITASSIGNMENT((#${lengthUnit},#${areaUnit},#${volUnit},#${massUnit}));`);

  const worldCS = ent("WCS", (n) => `#${n}= IFCAXIS2PLACEMENT3D(#${pt3(0, 0, 0)},#${dir3(0, 0, 1)},#${dir3(1, 0, 0)});`);
  // Contexto: (…, precisión, WorldCS, TrueNorth?) — TrueNorth OPCIONAL en
  // dirección; aquí NUNCA van las unidades (iban en el slot de TrueNorth:
  // error de schema detectado por ifcopenshell).
  const ctx = ent("CTX", (n) => `#${n}= IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#${worldCS},$);`);

  const proj = ent("PROJ", (n) => `#${n}= IFCPROJECT('${guid("P0")}',#${owner},'${plan.name.replace(/'/g, "")}',$,$,$,$,(#${ctx}),#${units});`);
  const sitePlace = ent("SITEPL", (n) => `#${n}= IFCLOCALPLACEMENT($,#${axisZ});`);
  const site = ent("SITE", (n) => `#${n}= IFCSITE('${guid("S0")}',#${owner},'Terreno',$,$,#${sitePlace},$,$,.ELEMENT.,$,$,0.,$,$);`);
  const bldgPlace = ent("BLDGPL", (n) => `#${n}= IFCLOCALPLACEMENT(#${sitePlace},#${axisZ});`);
  const bldg = ent("BLDG", (n) => `#${n}= IFCBUILDING('${guid("B0")}',#${owner},'${plan.name.replace(/'/g, "")}',$,$,#${bldgPlace},$,$,.ELEMENT.,$,$,$);`);

  // Relaciones espaciales: AGGREGATES SOLO para el árbol espacial
  // (Project → Site → Building → Storeys → Spaces); los PRODUCTOS van por
  // CONTAINEDINSPATIALSTRUCTURE (patrón buildingSMART).
  const relContains = (parent: number, children: number[], tag: string) =>
    ent(`REL:${tag}`, (n) => `#${n}= IFCRELAGGREGATES('${guid(tag)}',#${owner},$,$,#${parent},(${children.map((c) => `#${c}`).join(",")}));`);
  const relContained = (storey: number, children: number[], tag: string) =>
    ent(`RCS:${tag}`, (n) => `#${n}= IFCRELCONTAINEDINSPATIALSTRUCTURE('${guid(tag)}',#${owner},$,$,(${children.map((c) => `#${c}`).join(",")}),#${storey});`);

  // ── Materiales (IfcMaterial + LayerSets) ─────────────────────────────────
  const material = (name: string) => ent(`MAT:${name}`, (n) => `#${n}= IFCMATERIAL('${esc(name)}',$,$);`);
  const layerSet = (label: string, layers: Array<{ name: string; thickness: number }>) => {
    // La capa se instancia POR LAYERSET y POR OCURRENCIA: un IFCMATERIALLAYER
    // sólo puede vivir en UN layerset una vez (inverso ToMaterialLayerSet
    // [0:1] — 'Pañete 1:4' dos veces en el mismo set era violación).
    const seenInSet = new Map<string, number>();
    const ids = layers.map((l) => {
      const k = `${l.name}:${l.thickness}`;
      const i = (seenInSet.get(k) ?? 0) + 1;
      seenInSet.set(k, i);
      return layer(`${label}#${i}`, l.name, l.thickness);
    });
    return ent(`MLS:${label}`, (n) => `#${n}= IFCMATERIALLAYERSET((#${ids.join(",#")}), '${esc(label)}');`);
  };
  const layer = (occurrKey: string, name: string, t: number) => ent(`LY:${occurrKey}:${name}:${t}`, (n) => `#${n}= IFCMATERIALLAYER(#${material(name)},${f(t)},$,'${esc(name)}',$,$,$);`);

  // ── COLOR DE MATERIAL (IFCSURFACESTYLE por sólido) ─────────────────────
  // El IFC descargado muestra LADRILLO/CONCRETO/ACERO/VIDRIO/LOSETA/TIERRA/
  // MADERA en CUALQUIER visor (BIMvision, usBIM, Revit, ifc.js): cada
  // IFCEXTRUDEDAREASOLID lleva su IFCSTYLEDITEM. Paleta = materials3d (la
  // MISMA del 3D vivo — archivo y pantalla nunca divergen). Transparencia
  // IFC = 1−opacity (vidrio 0.32 → 0.68).
  const styleAssign = (matName: string): number => {
    const m = mat3d(matName);
    // REAL de STEP: SIEMPRE con punto decimal ("0.00", no "0") — el
    // validador EXPRESS de ifcopenshell rechaza enteros donde va REAL.
    const r2 = (((m.hex >> 16) & 255) / 255).toFixed(2);
    const g2 = (((m.hex >> 8) & 255) / 255).toFixed(2);
    const b2 = ((m.hex & 255) / 255).toFixed(2);
    const tr = (m.opacity != null ? 1 - m.opacity : 0).toFixed(2);
    const col = ent(`COL:${matName}`, (n) => `#${n}= IFCCOLOURRGB($,${r2},${g2},${b2});`);
    const shade = ent(`SSHADE:${matName}`, (n) => `#${n}= IFCSURFACESTYLESHADING(#${col},${tr});`);
    const sty = ent(`SSTY:${matName}`, (n) => `#${n}= IFCSURFACESTYLE('${esc(matName)}',.BOTH.,(#${shade}));`);
    return ent(`SPSA:${matName}`, (n) => `#${n}= IFCPRESENTATIONSTYLEASSIGNMENT((#${sty}));`);
  };
  // Un IFCSTYLEDITEM por SÓLIDO (inverso StyledByItem [0:1] del schema):
  // cajas idénticas comparten el IFCEXTRUDEDAREASOLID (ent() dedupe) — el
  // primer material en declararlo lo pinta, el segundo NO repite estilo.
  const styledSolids = new Set<number>();
  const styled = (solid: number, matName: string) => {
    if (styledSolids.has(solid)) return;
    styledSolids.add(solid);
    ent(`STI:${solid}:${matName}`, (n) => `#${n}= IFCSTYLEDITEM(#${solid},(#${styleAssign(matName)}),$);`);
  };

  /** Pset 5D/6D: carbono y clasificación por elemento. Números como
   *  IFCREAL (legibles por máquina — no IFCLABEL), textos como IFCLABEL.
   *  Fuentes de los factores: EPD LATAM versionado en la KB del pasaporte
   *  (lib/passport/prices); acero estimado a 100 kg/m³ de concreto (práctica
   *  estructural CO para 3000 PSI con cuantía media). */
  const propSingle = (name: string, value: number | string, tag: string) =>
    typeof value === "number"
      ? ent(`PSV:${tag}`, (n) => `#${n}= IFCPROPERTYSINGLEVALUE('${esc(name)}',$,IFCREAL(${f(value)}),$);`)
      : ent(`PSV:${tag}`, (n) => `#${n}= IFCPROPERTYSINGLEVALUE('${esc(name)}',$,IFCLABEL('${esc(String(value))}'),$);`);
  const pset = (product: number, setName: string, props: Array<[string, number | string]>, tag: string) => {
    const propsN = props.map(([k, v]) => propSingle(k, v, tag + ":" + k));
    const ps = ent(`PS:${tag}`, (n) => `#${n}= IFCPROPERTYSET('${guid(tag)}',#${owner},'${esc(setName)}',$,(#${propsN.join(",#")}));`);
    ent(`RDP:${tag}`, (n) => `#${n}= IFCRELDEFINESBYPROPERTIES('${guid("RD" + tag)}',#${owner},$,$,(#${product}),#${ps});`);
  };

  /** Cantidades TIPADAS (Qto): IFCQUANTITYLENGTH/AREA/VOLUME/WEIGHT en
   *  unidades SI del modelo — lo que un lector BIM espera para 5D. */
  type QKind = "L" | "A" | "V" | "W";
  const qto = (product: number, items: Array<[QKind, string, number]>, tag: string) => {
    if (items.length === 0) return;
    const qs = items.map(([kind, nm, v]) => {
      const val = f(v);
      const entName = kind === "L" ? "IFCQUANTITYLENGTH" : kind === "A" ? "IFCQUANTITYAREA" : kind === "V" ? "IFCQUANTITYVOLUME" : "IFCQUANTITYWEIGHT";
      return ent(`QT:${tag}:${nm}`, (n) => `#${n}= ${entName}('${esc(nm)}',$,$,${val},$);`);
    });
    const eq = ent(`EQT:${tag}`, (n) => `#${n}= IFCELEMENTQUANTITY('${guid(tag)}',#${owner},'Qto_ObraHubBaseQuantities',$,'OBRAHUB',(#${qs.join(",#")}));`);
    ent(`RQT:${tag}`, (n) => `#${n}= IFCRELDEFINESBYPROPERTIES('${guid("RQ" + tag)}',#${owner},$,$,(#${product}),#${eq});`);
  };
  const CO2_CONCRETO = 305, CO2_ACERO = 1.9; // kgCO2e — EPD LATAM (KB passport)

  const extSet = layerSet(asm.ext.label, asm.ext.layers);
  const intSet = layerSet(asm.int.label, asm.int.layers);
  // Material DOMINANTE a la vista por cara (Título E) — alimenta el color
  // del IFC (styled) y del visor vivo.
  const wallMatExtName = wallMatOf(system, "ext");
  const wallMatIntName = wallMatOf(system, "int");
  const relAssoc = (product: number, matOrSet: number, tag: string, isSet = false) =>
    ent(`RA:${tag}:${product}:${matOrSet}`, (n) =>
      isSet
        ? `#${n}= IFCRELASSOCIATESMATERIAL('${guid(tag)}',#${owner},$,$,(#${product}),#${matOrSet});`
        : `#${n}= IFCRELASSOCIATESMATERIAL('${guid(tag)}',#${owner},$,$,(#${product}),#${matOrSet});`);

  // ── Sólidos: caja extruida en (x,y,z) con base w×d y altura h ────────────
  // along="y": el RefDirection del sólido gira el perfil 90° (X local → Y
  // mundo). Así el muro este/oeste queda orientado de verdad — cualquier
  // visor (web-ifc, BIMvision, Revit) lo dibuja en su sitio.
  const solidBox = (x: number, y: number, z: number, w: number, d: number, h: number, along: "x" | "y", tilt = 0) => {
    // Perfil SIEMPRE con la longitud sobre X local (la rotación la pone el placement).
    const prof = ent(`RPX:${w},${d}`, (n) => `#${n}= IFCRECTANGLEPROFILEDEF(.AREA.,$,#${axis2(0, 0)},${f(along === "x" ? w : d)},${f(along === "x" ? d : w)});`);
    const ref = along === "x" ? dir3(1, 0, 0) : dir3(0, 1, 0);
    // INCLINACIÓN (faldones/pares de cercha): el eje Z local se inclina tilt
    // rad sobre X — el perfil queda tendido en el plano de la pendiente y la
    // extrusión (h) es el espesor PERPENDICULAR. tilt>0 sube hacia +Y.
    const t = Math.round(tilt * 1000) / 1000;
    const pl = t
      ? ent(`SPT:${x},${y},${z},${t}`, (n) => `#${n}= IFCAXIS2PLACEMENT3D(#${pt3(x, y, z)},#${dir3(0, -Math.sin(t), Math.cos(t))},#${ref});`)
      : ent(`SP:${x},${y},${z},${along}`, (n) => `#${n}= IFCAXIS2PLACEMENT3D(#${pt3(x, y, z)},#${dir3(0, 0, 1)},#${ref});`);
    return ent(`SOL:${x},${y},${z},${w},${d},${h},${along},${t}`, (n) => `#${n}= IFCEXTRUDEDAREASOLID(#${prof},#${pl},#${dir3(0, 0, 1)},${f(h)});`);
  };

  // ── LIBRERÍA ESTRUCTURAL 3D (nivel Revit/CivilCAD) ────────────────────
  // Perfiles reales por sistema: I (Título F), L (riostras), CÍRCULO HUECO
  // (guadua G.12), círculo (pernos/refuerzo). Extrusión con dirección
  // libre (miembros verticales, horizontales y DIAGONALES).
  const profileI = (tag: string, D: number, B: number, tw: number, tf: number) =>
    ent(`PI:${tag}`, (n) => `#${n}= IFCISHAPEPROFILEDEF(.AREA.,'I ${tag}',#${axis2(0, 0)},${f(D)},${f(B)},${f(tw)},${f(tf)},$,$,$);`);
  const profileL = (tag: string, d: number, t: number) =>
    ent(`PLG:${tag}`, (n) => `#${n}= IFCLSHAPEPROFILEDEF(.AREA.,'L ${tag}',#${axis2(0, 0)},${f(d)},${f(d)},${f(t)},$,$,$,$);`);
  const profileCH = (tag: string, D: number, t: number) =>
    ent(`PCH:${tag}`, (n) => `#${n}= IFCCIRCLEHOLLOWPROFILEDEF(.AREA.,'Guadua ${tag}',#${axis2(0, 0)},${f(D)},${f(t)},$);`);
  const profileC = (tag: string, D: number) =>
    ent(`PC:${tag}`, (n) => `#${n}= IFCCIRCLEPROFILEDEF(.AREA.,'Circ ${tag}',#${axis2(0, 0)},${f(D)},$);`);
  /** Miembro por extrusión de perfil en dirección libre (z | x | y). */
  const member = (prof: number, x: number, y: number, z: number, dir: "z" | "x" | "y", len: number, tag: string) => {
    const ax = dir === "z" ? dir3(0, 0, 1) : dir === "x" ? dir3(1, 0, 0) : dir3(0, 1, 0);
    const rf = dir === "z" ? dir3(1, 0, 0) : dir3(0, 0, 1);
    const pl = ent(`MPL:${tag}`, (n) => `#${n}= IFCAXIS2PLACEMENT3D(#${pt3(x, y, z)},#${ax},#${rf});`);
    return ent(`MSOL:${tag}`, (n) => `#${n}= IFCEXTRUDEDAREASOLID(#${prof},#${pl},#${dir3(0, 0, 1)},${f(len)});`);
  };
  /** Miembro DIAGONAL entre dos puntos (riostras): eje = p2−p1. */
  const memberDiag = (prof: number, x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, tag: string) => {
    const dx = x2 - x1, dy = y2 - y1, dz = z2 - z1;
    const L = Math.hypot(dx, dy, dz) || 1;
    const ax = ent(`DAX:${tag}`, (n) => `#${n}= IFCDIRECTION((${f(dx / L)},${f(dy / L)},${f(dz / L)}));`);
    const rf = Math.abs(dz / L) > 0.99 ? dir3(1, 0, 0) : dir3(0, 0, 1);
    const pl = ent(`DPL:${tag}`, (n) => `#${n}= IFCAXIS2PLACEMENT3D(#${pt3(x1, y1, z1)},#${ax},#${rf});`);
    return ent(`DSOL:${tag}`, (n) => `#${n}= IFCEXTRUDEDAREASOLID(#${prof},#${pl},#${dir3(0, 0, 1)},${f(L)});`);
  };
  const axis2 = (x: number, y: number) => ent(`A2:${x},${y}`, (n) => `#${n}= IFCAXIS2PLACEMENT2D(#${pt2(x, y)},#${dir2(1, 0)});`);

  const shapeRep = (solid: number, tag: string) => {
    const sr = ent(`SHR:${tag}`, (n) => `#${n}= IFCSHAPEREPRESENTATION(#${ctx},'Body','SweptSolid',(#${solid}));`);
    return ent(`PRD:${tag}`, (n) => `#${n}= IFCPRODUCTDEFINITIONSHAPE($,$,(#${sr}));`);
  };

  // ── Productos por nivel ───────────────────────────────────────────────────
  const allProducts: number[] = [];
  const storeys: number[] = [];

  for (let lvl = 0; lvl < levels; lvl++) {
    const z0 = lvl * fft;
    const storeyPlace = ent(`STPL:${lvl}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${bldgPlace},#${place3(0, 0, z0)});`);
    const storey = ent(`STY:${lvl}`, (n) => `#${n}= IFCBUILDINGSTOREY('${guid(`L${lvl}`)}',#${owner},'Nivel ${lvl + 1} (+${f(z0)})',$,$,#${storeyPlace},$,$,.ELEMENT.,${f(z0)});`);
    storeys.push(storey);
    const products: number[] = [];

    // Vanos como APERTURAS BIM formales: registro para que puertas/ventanas
    // se hospeden (RelFillsElement) en su opening correspondiente.
    const openingRegistry: Array<{ kind: "door" | "window"; at: number; along: "x" | "y"; w: number; sill: number; op: number; openingPl: number }> = [];

    const wall = (x: number, y: number, w: number, d: number, along: "x" | "y", setName: number, name: string, zBot = 0, h = fft): { prod: number; pl: number } => {
      // Z nivel-local (el storey ya suma z0): zBot/h reales del SEGMENTO
      // (antes todo muro nacía en z=0 a altura completa — los antepechos y
      // dinteles quedaban como muros duplicados de piso a techo).
      const solid = solidBox(x, y, zBot, w, d, h, along);
      // COLOR por sistema Título E: exterior = ladrillo (E.3) o tierra/
      // bahareque (E.4); divisiones = ladrillo/esterilla de madera.
      styled(solid, setName === extSet ? wallMatExtName : wallMatIntName);
      const prd = shapeRep(solid, `W${x},${y},${z0},${zBot},${h},${w},${d},${along}`);
      const pl = ent(`WPL:${x},${y},${z0},${zBot}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${storeyPlace},#${axisZ});`);
      const prod = id();
      lines.push(`#${prod}= IFCWALLSTANDARDCASE('${guid(name)}',#${owner},'${esc(name)}',$,$,#${pl},#${prd},$,.STANDARD.);`);
      relAssoc(prod, setName, `WA${name}`, true);
      pset(prod, "Pset_ObraHub_5D6D", [["Fase", "Obra gris"], ["Codigo", "A-MUROS"], ["Fuente_CO2", "EPD LATAM · KB passport"]], `P5W:${name}`);
      qto(prod, [["A", "Área neta muro", Math.max(w, d) * h], ["V", "Volumen muro", Math.max(w, d) * h * Math.min(w, d)]], `Q5W:${name}`);
      products.push(prod);
      return { prod, pl };
    };

    // Muro con VANOS REALES: segmentos entre vanos + antepecho bajo ventana +
    // dintel sobre vano, cada uno con SU zBot/h verdadero, más el
    // IFCOPENINGELEMENT formal del vano (RelVoidsElement) donde se hospedan
    // puertas/ventanas (RelFillsElement). at = coordenada ABSOLUTA de plano
    // del centro del vano (misma convención en exterior e interior).
    const wallWithOpenings = (
      cx: number, cy: number, len: number, th: number, along: "x" | "y",
      setName: number, name: string,
      openings: Array<{ at: number; w: number; sill: number; head: number; kind?: "door" | "window" }>,
    ) => {
      const s0 = (along === "x" ? cx : cy) - len / 2;
      const os = openings
        .filter((o) => o.at - o.w / 2 > s0 + 0.02 && o.at + o.w / 2 < s0 + len - 0.02)
        .sort((a, b) => a.at - b.at);
      let segN = 0;
      let hostSeg: { prod: number; pl: number } | null = null;
      const seg = (a: number, b: number, zBot: number, h: number, tag: string) => {
        const L = b - a;
        if (L < 0.03 || h < 0.03) return null;
        const mid = a + L / 2;
        const x = along === "x" ? mid : cx;
        const y = along === "x" ? cy : mid;
        const r = wall(x, y, along === "x" ? L : th, along === "x" ? th : L, along, setName, `${name} ${tag}${segN}`, zBot, h);
        segN++;
        return r;
      };
      let cursor = s0;
      for (const o of os) {
        const pre = seg(cursor, o.at - o.w / 2, 0, fft, "tramo");
        const ante = o.sill > 0.02 ? seg(o.at - o.w / 2, o.at + o.w / 2, 0, o.sill, "antepecho") : null;
        // Sin dinteles/dientes de mampostería colgados: los vanos suben hasta la
        // cara inferior de la viga de amarre superior (fft - 0.25 m, NSR-10 E.4.4).
        const wallTop = fft - 0.25;
        const dinte = o.head < wallTop - 0.02 ? seg(o.at - o.w / 2, o.at + o.w / 2, o.head, wallTop - o.head, "dintel") : null;
        cursor = o.at + o.w / 2;
        hostSeg = dinte ?? ante ?? pre ?? hostSeg;
        const host = hostSeg;
        if (host) {
          const ox = along === "x" ? o.at : cx;
          const oy = along === "x" ? cy : o.at;
          const hgt = o.head - o.sill;
          const osolid = solidBox(ox, oy, o.sill, along === "x" ? o.w : th + 0.02, along === "x" ? th + 0.02 : o.w, hgt, along);
          const oprd = shapeRep(osolid, `OP${ox},${oy},${o.sill},${z0}`);
          const opl = ent(`OPPL:${ox},${oy},${o.sill},${z0}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${host.pl},#${axisZ});`);
          const op = id();
          lines.push(`#${op}= IFCOPENINGELEMENT('${guid(`OP${name}${o.at}`)}',#${owner},'Vano ${f(o.w)}m en ${esc(name)}',$,$,#${opl},#${oprd},$,.OPENING.);`);
          ent(`RV:${name}:${o.at}`, (n) => `#${n}= IFCRELVOIDSELEMENT('${guid(`RV${name}${o.at}`)}',#${owner},$,$,#${host.prod},#${op});`);
          openingRegistry.push({ kind: o.kind ?? "window", at: o.at, along, w: o.w, sill: o.sill, op, openingPl: opl });
        }
      }
      seg(cursor, s0 + len, 0, fft, "tramo");
      if (segN === 0) wall(cx, cy, along === "x" ? len : th, along === "x" ? th : len, along, setName, name);
    };

    // Muros exteriores (anillo) e interiores (bordes compartidos dedup).
    const te = extThickness(asm);

    // ── VANOS NORMALIZADOS (fuente única del fix "puertas/ventanas por
    // fuera"): el snap se calcula UNA vez y lo consumen openings, fills y
    // productos — el muro se corta donde de verdad va la hoja. Puertas: al
    // MURO COMPARTIDO from→to o a la envolvente; ventanas: al muro de la
    // cara declarada de su espacio, con clamp a lo largo y sill sano.
    const snapDoor = (d: { x: number; y: number; width: number; axis?: string }): { x: number; y: number; axis: "x" | "y" } => {
      type Seg = { axis: "x" | "y"; c: number; a: number; b: number; d2: number };
      const segs: Seg[] = [];
      const add = (axis: "x" | "y", c: number, a: number, b: number) => {
        if (b - a < d.width + 0.24) return;
        const q = axis === "x" ? d.y : d.x;
        const t = Math.min(Math.max(q, a), b);
        // Distancia al segmento: PERPENDICULAR (la coordenada fija del muro) +
        // longitudinal al tramo clamped. Antes se cruzaban (muro "x" usaba
        // d.x-c) y las puertas saltaban al muro equivocado (y=4 → y=0).
        const d2 = axis === "x" ? (d.y - c) ** 2 + (d.x - t) ** 2 : (d.x - c) ** 2 + (d.y - t) ** 2;
        segs.push({ axis, c, a, b, d2 });
      };
      for (const r of plan.rooms.filter((r) => r.level === lvl)) {
        add("x", r.y, r.x, r.x + r.width); add("x", r.y + r.depth, r.x, r.x + r.width);
        add("y", r.x, r.y, r.y + r.depth); add("y", r.x + r.width, r.y, r.y + r.depth);
      }
      add("x", 0, 0, W); add("x", D, 0, W); add("y", 0, 0, D); add("y", W, 0, D);
      const pref = d.axis === "y" ? "y" : "x";
      segs.sort((p, q2) => (p.axis === pref ? -0.02 : 0) - (q2.axis === pref ? -0.02 : 0) || p.d2 - q2.d2);
      const best = segs[0];
      if (!best) return { x: d.x, y: d.y, axis: pref };
      const pos = Math.min(Math.max(best.axis === "x" ? d.x : d.y, best.a + d.width / 2 + 0.12), best.b - d.width / 2 - 0.12);
      return best.axis === "x" ? { x: pos, y: best.c, axis: "x" } : { x: best.c, y: pos, axis: "y" };
    };
    const doorsN = plan.doors.map((d) => {
      if (d.level !== lvl) return d;
      const sd = snapDoor(d);
      return { ...d, x: sd.x, y: sd.y, axis: sd.axis as typeof d.axis };
    });
    const winN = plan.windows.map((w) => {
      if (w.level !== lvl) return w;
      const room = plan.rooms.find((r) => r.level === lvl && keyOf(r.name) === keyOf(w.room));
      if (!room) return w;
      const along = w.wall === "norte" || w.wall === "sur" ? ("x" as const) : ("y" as const);
      let x2: number, y2: number;
      if (along === "x") {
        y2 = w.wall === "norte" ? room.y + room.depth : room.y;
        x2 = Math.min(Math.max(w.x, room.x + w.width / 2 + 0.12), room.x + room.width - w.width / 2 - 0.12);
      } else {
        x2 = w.wall === "este" ? room.x + room.width : room.x;
        y2 = Math.min(Math.max(room.y + room.depth / 2, room.y + w.width / 2 + 0.12), room.y + room.depth - w.width / 2 - 0.12);
      }
      return { ...w, x: along === "x" ? x2 : y2, sill: Math.min(Math.max(w.sill, 0.15), Math.max(0.3, fft - w.height - 0.25)) };
    });
    // Vanos por muro exterior: puertas (sill 0, head 2.10) + ventanas (sill/head
    // del JSON), solo si el espacio toca la envolvente (como en fachadas).
    const extOpenings = (side: "sur" | "norte" | "oeste" | "este") => {
      const ops: Array<{ at: number; w: number; sill: number; head: number; kind: "door" | "window" }> = [];
      for (const d of doorsN.filter((x) => x.level === lvl)) {
        let doorSide: "sur" | "norte" | "oeste" | "este" | null = null;
        if (d.y < 0.35) doorSide = "sur";
        else if (d.y > D - 0.35) doorSide = "norte";
        else if (d.x < 0.35) doorSide = "oeste";
        else if (d.x > W - 0.35) doorSide = "este";
        if (doorSide !== side) continue;
        ops.push({ at: side === "oeste" || side === "este" ? d.y : d.x, w: d.width, sill: 0, head: fft - 0.25, kind: "door" });
      }
      for (const w of winN.filter((x) => x.level === lvl)) {
        if (w.wall !== side) continue;
        const room = plan.rooms.find((r) => r.level === lvl && keyOf(r.name) === keyOf(w.room));
        if (!room) continue;
        const edgePos = side === "norte" ? room.y + room.depth : side === "sur" ? room.y : side === "este" ? room.x + room.width : room.x;
        const buildingEdge = side === "norte" ? D : side === "sur" ? 0 : side === "este" ? W : 0;
        if (Math.abs(edgePos - buildingEdge) > 0.35) continue;
        ops.push({ at: w.x, w: w.width, sill: w.sill, head: fft - 0.25, kind: "window" });
      }
      // Volumetría real: abrir muros exteriores en terrazas, porches y patios abiertos
      // (deja columnas a la vista y porche real en vez de encerrar todo en una caja ciega).
      for (const r of plan.rooms.filter((rm) => rm.level === lvl)) {
        const isOpen = r.type === "patio" || /terraza|porche|jard[ií]n/i.test(r.name);
        if (!isOpen) continue;
        const touches =
          (side === "sur" && r.y < 0.25) ||
          (side === "norte" && r.y + r.depth > D - 0.25) ||
          (side === "oeste" && r.x < 0.25) ||
          (side === "este" && r.x + r.width > W - 0.25);
        if (!touches) continue;
        const span = side === "sur" || side === "norte" ? r.width : r.depth;
        const center = side === "sur" || side === "norte" ? r.x + r.width / 2 : r.y + r.depth / 2;
        if (span > 0.8) {
          ops.push({ at: center, w: Math.max(0.5, span - 0.30), sill: 0, head: fft - 0.25, kind: "window" });
        }
      }
      return ops;
    };

    // Exterior: 4 bandas centradas en el eje medio del muro — CON VANOS.
    wallWithOpenings(W / 2, te / 2, W, te, "x", extSet, `Muro exterior sur N${lvl + 1}`, extOpenings("sur"));
    wallWithOpenings(W / 2, D - te / 2, W, te, "x", extSet, `Muro exterior norte N${lvl + 1}`, extOpenings("norte"));
    wallWithOpenings(te / 2, D / 2, D, te, "y", extSet, `Muro exterior oeste N${lvl + 1}`, extOpenings("oeste"));
    wallWithOpenings(W - te / 2, D / 2, D, te, "y", extSet, `Muro exterior este N${lvl + 1}`, extOpenings("este"));

    // Interiores: aristas compartidas — cortadas en las puertas que las cruzan.
    const edges = interiorEdges(plan.rooms.filter((r) => r.level === lvl), W, D, te);
    const ti = intThickness(asm);
    for (const e of edges) {
      const name = `División N${lvl + 1} ${e.along === "x" ? `y=${f(e.cy)}` : `x=${f(e.cx)}`}`;
      // at = coordenada ABSOLUTA de plano a lo largo del eje del muro —
      // la MISMA convención de wallWithOpenings (antes se restaba s0 y el
      // bounds-check del vano leía un offset como absoluto: puertas corridas
      // o descartadas en muros con inicio > 0).
      const ops2 = doorsN
        // Consistencia axis↔arista: muro "x" se corta con puertas axis "x".
        .filter((d) => d.level === lvl && (e.along === "x") === (d.axis !== "y") && (e.along === "x" ? Math.abs(d.y - e.cy) < 0.15 : Math.abs(d.x - e.cx) < 0.15))
        .map((d) => ({ at: e.along === "x" ? d.x : d.y, w: d.width, sill: 0, head: fft - 0.25, kind: "door" as const }));
      if (ops2.length === 0) {
        wall(e.cx, e.cy, e.along === "x" ? e.len : ti, e.along === "x" ? ti : e.len, e.along === "x" ? "x" : "y", intSet, name);
      } else {
        wallWithOpenings(e.cx, e.cy, e.len, ti, e.along === "x" ? "x" : "y", intSet, name, ops2);
      }
    }

  /** Parte estructural genérica: clase IFC + material + estilo, en un storey. */
    let partN = 0;
    const part = (solid: number, entity: string, name: string, matName: string, tail: string) => {
      styled(solid, matName);
      const prd = shapeRep(solid, `SPR:${name}`);
      const pl = ent(`SPPL:${name}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${storeyPlace},#${axisZ});`);
      const p = id();
      lines.push(`#${p}= ${entity}('${guid(`SP${partN++}:${name}`)}',#${owner},'${esc(name)}',$,$,#${pl},#${prd},${tail});`);
      relAssoc(p, material(matName), `SPM:${name}`);
      products.push(p);
      return p;
    };
    const placa = (x: number, y: number, z: number, w: number, d: number, h: number, name: string, matName = MATERIALS.acero) =>
      part(solidBox(x, y, z, w, d, h, "x"), "IFCPLATE", name, matName, "$,.SHEET.");
    const perno = (x: number, y: number, z: number, dir: "z" | "x" | "y", len: number, name: string, r = 0.008) =>
      part(member(profileC(`PB${r}`, r * 2), x, y, z, dir, len, `PB:${name}`), "IFCMECHANICALFASTENER", name, MATERIALS.acero, `$,$,${f(r * 2)},${f(len)},${/Anclaje/.test(name) ? ".ANCHORBOLT." : ".BOLT."}`);
    const rebar = (x: number, y: number, z: number, dir: "z" | "x" | "y", len: number, name: string, r = 0.008) =>
      part(member(profileC(`RB${r}`, r * 2), x, y, z, dir, len, `RB:${name}`), "IFCREINFORCINGBAR", name, MATERIALS.acero, // IFCREINFORCINGBAR (IFC4): Tag, SteelGrade, NominalDiameter, CrossSectionArea, BarLength, PredefinedType, BarSurface
      `$,$,${f(r * 2)},$,${f(len)},.MAIN.,$`);

  const DB = 0.0048, DS = 0.0032, DT = 0.0064; // radio: Ø3/8" barra, Ø1/4" fleje, Ø1/2" pedestal
  const LAP = 0.45; // traslapo ≥ 40·db (NSR-10 C.7.4): 0,38 m para Ø3/8"
  const C4 = [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const; // esquinas (signos)

  /** Barra recta entre dos puntos cualesquiera: ganchos y tramos inclinados. */
  const bar3 = (x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, name: string, r = DB) => {
    const L = Math.hypot(x2 - x1, y2 - y1, z2 - z1);
    part(memberDiag(profileC(`RB${r}`, r * 2), x1, y1, z1, x2, y2, z2, `R3:${name}`), "IFCREINFORCINGBAR", name, MATERIALS.acero, `$,$,${f(r * 2)},$,${f(L)},.MAIN.,$`);
  };
  /** Alambre recocido #18 entre dos barras traslapadas. */
  const tie = (x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, name: string) =>
    bar3(x1, y1, z1, x2, y2, z2, `Alambre #18 amarre ${name}`, 0.0011);
  type Map3 = (u: number, v: number, w: number) => [number, number, number];
  /**
   * Estribo CERRADO con dos ganchos a 135°: 4 lados + 2 ganchos diagonales en
   * una esquina (NSR-10 C.7.5). u,v = plano del fleje; w = a lo largo de la
   * barra que encierra. hu/hv son medidos al EJE del fleje.
   */
  const stirrup = (map: Map3, hu: number, hv: number, name: string, w = 0, r = DS) => {
    const c: Array<[number, number]> = [[-hu, -hv], [hu, -hv], [hu, hv], [-hu, hv]];
    for (let i = 0; i < 4; i++) bar3(...map(c[i][0], c[i][1], w), ...map(c[(i + 1) % 4][0], c[(i + 1) % 4][1], w), `${name} L${i + 1}`, r);
    const g = 0.09; // gancho 135°: entra en diagonal hacia el núcleo
    bar3(...map(-hu, -hv, w), ...map(-hu + g * 0.7, -hv + g * 0.7, w), `${name} G1`, r);
    bar3(...map(-hu + 4 * r, -hv, w), ...map(-hu + 4 * r + g * 0.7, -hv + g * 0.7, w), `${name} G2`, r);
  };



    // Columnas en intersecciones de la retícula + vigas sobre ejes.
    const axes = plan.structure?.axes ?? [];
    const vs = axes.filter((a) => a.orientation === "vertical").map((a) => a.at);
    const hs = axes.filter((a) => a.orientation === "horizontal").map((a) => a.at);
    const colDim = system === "acero_liviano" ? CONCRETE.columnLigero : CONCRETE.column;
    // Esqueleto por sistema (Título E): la mampostería CONFINADA lleva
    // columnas/vigas de CONCRETO (E.3), el bahareque encamisado va sobre
    // MADERA (E.4 bahareque va sobre madera) — antes "mamposteria_confinada" caía en madera.
    const colMatName =
      system === "acero_liviano" ? MATERIALS.acero
      : system === "guadua" || system === "bahareque_encamisado" ? MATERIALS.guaduaMat
      : system === "madera" || system === "tierra" ? MATERIALS.maderaMat
      : MATERIALS.concreto; // concreto · mixto · mamposteria_confinada (E.3: confinamiento RC)
    const colMat = material(colMatName);

    const columnAt = (x: number, y: number) => {
      const solid = solidBox(x, y, 0, colDim.w, colDim.d, fft, "x");
      styled(solid, colMatName); // esqueleto de confinamiento a la vista
      const prd = shapeRep(solid, `C${x},${y},${z0}`);
      const pl = ent(`CPL:${x},${y},${z0}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${storeyPlace},#${axisZ});`);
      const prod = id();
      lines.push(`#${prod}= IFCCOLUMN('${guid(`C${x},${y},${lvl}`)}',#${owner},'Columna eje (${f(x)},${f(y)}) N${lvl + 1} — ${colMatName}',$,$,#${pl},#${prd},$,.COLUMN.);`);
      relAssoc(prod, colMat, `CM${x},${y},${lvl}`);
      const colVol = colDim.w * colDim.d * fft;
      pset(prod, "Pset_ObraHub_5D6D", [["Fase", "Estructura"], ["Codigo", "S-COLUMNA"], ["CO2e_kg", Math.round(colVol * (CO2_CONCRETO + 100 * CO2_ACERO))], ["Fuente_CO2", "EPD LATAM · acero 100 kg/m3"]], `P5C:${x},${y},${lvl}`);
      qto(prod, [["L", "Altura", fft], ["V", "Concreto m3", colVol], ["W", "Acero kg", colVol * 100]], `Q5C:${x},${y},${lvl}`);
      products.push(prod);
      return prod;
    };

    // Pórtico I (F) y timber/guadua tienen su PROPIA librería — el esqueleto
    // en caja es de los sistemas RC.
    const steelFrame = system === "acero_estructural";
    const timberFrame = system === "madera" || system === "guadua";
    // SSOT: mismos nodos que dibuja el 2D y que cuenta el takeoff.
    const geo = structureOf(plan);
    const colXs = geo.xs;
    const colYs = geo.ys;
    const nodes: Array<[number, number]> = geo.nodes.map((n) => [n.x, n.y]);
    if (!steelFrame && !timberFrame) for (const [x, y] of nodes) columnAt(x, y);

    // ══ TÍTULO F · ACERO ESTRUCTURAL: pórticos I + RIOSTRAS + PLETINAS +
    // ══ PERNOS + placas base con anclajes (uniones articuladas — F.4).
    if (steelFrame) {
      const Icol = profileI("COL", 0.16, 0.16, 0.008, 0.012);
      const Ivig = profileI("VIG", 0.20, 0.10, 0.006, 0.009);
      const Lrio = profileL("RIO", 0.05, 0.005);
      for (const [x, y] of nodes) {
        part(member(Icol, x, y, 0, "z", fft, `SC:${x},${y}`), "IFCCOLUMN", `Columna I A36 (${f(x)},${f(y)}) N${lvl + 1} — Título F`, MATERIALS.acero, "$,.COLUMN.");
        placa(x, y, 0, 0.22, 0.22, 0.012, `Placa base (${f(x)},${f(y)}) e=12`);
        perno(x - 0.05, y, -0.28, "z", 0.42, `Anclaje A325 Ø5/8 base (${f(x)},${f(y)})-A`, 0.008);
        perno(x + 0.05, y, -0.28, "z", 0.42, `Anclaje A325 Ø5/8 base (${f(x)},${f(y)})-B`, 0.008);
      }
      const vx = nodes.map(([x]) => x).filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b);
      const hy = nodes.map(([, y]) => y).filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b);
      for (const y of hy) part(member(Ivig, vx[0], y, fft - 0.20, "x", vx[vx.length - 1] - vx[0], `SVx:${y}`), "IFCBEAM", `Viga I A36 eje y=${f(y)} N${lvl + 1} — Título F`, MATERIALS.acero, "$,.BEAM.");
      for (const x of vx) part(member(Ivig, x, hy[0], fft - 0.20, "y", hy[hy.length - 1] - hy[0], `SVy:${x}`), "IFCBEAM", `Viga I A36 eje x=${f(x)} N${lvl + 1} — Título F`, MATERIALS.acero, "$,.BEAM.");
      // Riostras en vanos perimetrales (alternadas) con pletina + 2 pernos
      // en cada extremo: la unión articulada de la norma.
      const riostra = (x1: number, y1: number, x2: number, y2: number, tag: string) => {
        part(memberDiag(Lrio, x1, y1, 0.20, x2, y2, fft - 0.25, `RD:${tag}`), "IFCMEMBER", `Riostra L 2x2 A36 (${tag}) N${lvl + 1}`, MATERIALS.acero, "$,.BRACE.");
        for (const [px, py, pz] of [[x1, y1, 0.35], [x2, y2, fft - 0.45]] as Array<[number, number, number]>) {
          const vertical = x1 === x2; // vano en plano YZ → pletina normal a X
          placa(px, vertical ? px : px, py, vertical ? 0.008 : 0.26, vertical ? 0.26 : 0.008, 0.26, `Pletina 260x260 e=8 (${f(px)},${f(py)}) ${tag}`);
          perno(px, py, pz - 0.06, "z", 0.06, `Perno A325 Ø5/8 pletina (${f(px)},${f(py)}) ${tag}a`, 0.008);
          perno(px, py, pz + 0.06, "z", 0.06, `Perno A325 Ø5/8 pletina (${f(px)},${f(py)}) ${tag}b`, 0.008);
        }
      };
      for (let i = 0; i + 1 < vx.length; i++) {
        if (i % 2 === 0) { riostra(vx[i], hy[0], vx[i + 1], hy[0], `S${i}`); riostra(vx[i], hy[hy.length - 1], vx[i + 1], hy[hy.length - 1], `N${i}`); }
        else { riostra(vx[i + 1], hy[0], vx[i], hy[0], `S${i}`); riostra(vx[i], hy[hy.length - 1], vx[i + 1], hy[hy.length - 1], `N${i}`); }
      }
      for (let j = 0; j + 1 < hy.length; j++) {
        if (j % 2 === 0) { riostra(vx[0], hy[j], vx[0], hy[j + 1], `O${j}`); riostra(vx[vx.length - 1], hy[j], vx[vx.length - 1], hy[j + 1], `E${j}`); }
        else { riostra(vx[0], hy[j + 1], vx[0], hy[j], `O${j}`); riostra(vx[vx.length - 1], hy[j + 1], vx[vx.length - 1], hy[j], `E${j}`); }
      }
    }

    // ══ TIMBER / GUADUA: pórticos como F pero en madera aserrada o guadua
    // ══ hueca (G.12), con pletinas y pernos en cada nudo.
    if (timberFrame) {
      const guadua = system === "guadua";
      const post = guadua ? profileCH("POST", 0.10, 0.018) : null;
      for (const [x, y] of nodes) {
        if (guadua) part(member(post!, x, y, 0, "z", fft, `TP:${x},${y}`), "IFCCOLUMN", `Poste guadua Ø10cm (${f(x)},${f(y)}) N${lvl + 1} — G.12`, MATERIALS.guaduaMat, "$,.COLUMN.");
        else part(solidBox(x, y, 0, 0.15, 0.15, fft, "x"), "IFCCOLUMN", `Columna madera 15x15 (${f(x)},${f(y)}) N${lvl + 1}`, MATERIALS.maderaMat, "$,.COLUMN.");
        placa(x, y, fft - 0.24, 0.12, 0.12, 0.006, `Pletina nudo (${f(x)},${f(y)}) N${lvl + 1}`, MATERIALS.acero);
        perno(x, y - 0.04, fft - 0.20, "x", 0.10, `Perno nudo (${f(x)},${f(y)}) N${lvl + 1}a`, 0.006);
        perno(x, y + 0.04, fft - 0.20, "x", 0.10, `Perno nudo (${f(x)},${f(y)}) N${lvl + 1}b`, 0.006);
      }
      const vx = nodes.map(([x]) => x).filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b);
      const hy = nodes.map(([, y]) => y).filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b);
      const viga = (x: number, y: number, dir: "x" | "y", len: number, off: number, tag: string) => {
        if (guadua) part(member(profileCH(`VG${off}`, 0.10, 0.018), dir === "x" ? x : x + off, dir === "x" ? y + off : y, fft - 0.12, dir, len, `TV:${tag}`), "IFCBEAM", `Viga doble guadua Ø10 (${tag}) N${lvl + 1}`, MATERIALS.guaduaMat, "$,.BEAM.");
        else part(solidBox(dir === "x" ? x : x + off, dir === "x" ? y + off : y, fft - 0.20, dir === "x" ? len : 0.15, dir === "x" ? 0.15 : len, 0.20, dir === "x" ? "x" : "y"), "IFCBEAM", `Viga madera 15x20 (${tag}) N${lvl + 1}`, MATERIALS.maderaMat, "$,.BEAM.");
      };
      for (const y of hy) { const L = vx[vx.length - 1] - vx[0]; viga(vx[0], y, "x", L, -0.055, `x${y}A`); viga(vx[0], y, "x", L, 0.055, `x${y}B`); }
      for (const x of vx) { const L = hy[hy.length - 1] - hy[0]; viga(x, hy[0], "y", L, -0.055, `y${x}A`); viga(x, hy[0], "y", L, 0.055, `y${x}B`); }
      // Riostras de madera redonda / guadua en el perímetro.
      const rioMat = guadua ? MATERIALS.guaduaMat : MATERIALS.maderaMat;
      const rioProf = guadua ? profileCH("RIOT", 0.08, 0.015) : profileC("RIOM", 0.08);
      for (let i = 0; i + 1 < vx.length; i += 2) {
        part(memberDiag(rioProf, vx[i], hy[0], 0.15, vx[i + 1], hy[0], fft - 0.25, `TRDS${i}`), "IFCMEMBER", `Riostra ${guadua ? "guadua" : "madera Ø8"} (S${i}) N${lvl + 1}`, rioMat, "$,.BRACE.");
        part(memberDiag(rioProf, vx[i], hy[hy.length - 1], 0.15, vx[i + 1], hy[hy.length - 1], fft - 0.25, `TRDN${i}`), "IFCMEMBER", `Riostra ${guadua ? "guadua" : "madera Ø8"} (N${i}) N${lvl + 1}`, rioMat, "$,.BRACE.");
      }
    }

    // ══ PAQUETE COMPLETO DE ACERO — mampostería confinada E.3 "en masa" ══
    // TODO lo que un ingeniero especifica en los planos S-04/S-05:
    // columnas (barras + flejes), cadenas (barras + flejes), dinteles,
    // y malla de zapatas. Cada pieza es una IFCREINFORCINGBAR individual.
    if (system === "mamposteria_confinada" || system === "concreto") {
      const colW = 0.30, colD = 0.30; // sección de columna de confinamiento
      const COVER = 0.04; // recubrimiento NSR-10 C.7
      const stX = colW / 2 - COVER - DS, stY = colD / 2 - COVER - DS; // EJE del fleje de columna
      const barX = stX - DS - DB, barY = stY - DS - DB; // la barra queda DENTRO del fleje, pegada a él
      for (const [x, y] of nodes) {
        const tag = `(${f(x)},${f(y)})`;
        // ── A. COLUMNAS: 4Ø3/8" VERTICALES + FLEJES CERRADOS Ø1/4"@0.10/@0.15 ──
        for (const [sx, sy] of C4) {
          const sgn = `${sx > 0 ? "E" : "O"}${sy > 0 ? "N" : "S"}`;
          const top = fft - 0.05;
          // Con fundaciones la varilla arranca tras el traslapo con las Ø1/2" del
          // pedestal (que suben 0,60 m); sin ellas arranca en la placa con gancho.
          const zStart = lvl === 0 && FOUND ? 0.60 - 40 * 2 * DT : 0;
          rebar(x + sx * barX, y + sy * barY, zStart, "z", top - zStart, `Ø3/8" Vert Col ${tag} N${lvl + 1}${sgn}`, DB);
          // Gancho superior 90°: entra 15 cm dentro de la cadena de amarre
          bar3(x + sx * barX, y + sy * barY, top, x + sx * barX - sx * 0.15, y + sy * barY, top, `Gancho 90° Ø3/8" Col ${tag} N${lvl + 1}${sgn} sup`);
          if (zStart === 0) bar3(x + sx * barX, y + sy * barY, 0, x + sx * barX - sx * 0.30, y + sy * barY, 0, `Gancho 90° Ø3/8" Col ${tag} N${lvl + 1}${sgn} anclaje placa`);
          // Tramo de traslapo: la varilla del piso de abajo sigue subiendo 45 cm
          // corrida un diámetro hacia adentro, amarrada con alambre #18
          if (lvl > 0) {
            const ix = x + sx * (barX - 2 * DB), iy = y + sy * (barY - 2 * DB);
            const lapZ0 = -0.05; // la varilla del nivel inferior termina en fft − 0,05
            rebar(ix, iy, lapZ0, "z", LAP - lapZ0, `Traslapo Ø3/8" Col ${tag} N${lvl + 1}${sgn}`, DB);
            for (const tz of [lapZ0 + 0.05, 0.2, LAP - 0.05]) tie(x + sx * barX, y + sy * barY, tz, ix, iy, tz, `traslapo col ${tag} N${lvl + 1}${sgn} z=${f(tz)}`);
          }
        }
        const mapXY: Map3 = (u, v, w) => [x + u, y + v, w];
        for (let z = 0.07; z < fft - 0.20; ) {
          const spacing = z < 0.60 || z > fft - 0.85 ? 0.10 : 0.15; // confinamiento en extremos (NSR-10 E.3.3)
          stirrup(mapXY, stX, stY, `Fleje Ø1/4" Col ${tag} N${lvl + 1} z=${f(z)}`, z);
          z += spacing;
        }
      }

      // ── B. CADENA DE AMARRE (viga superior): 4Ø3/8" + TRASLAPOS 6m + FLEJES ──
      // Largo comercial de varilla en Colombia = 6.00 m.
      const COMMERCIAL_BAR_LEN = 6.0;
      const emitSplicedBar = (
        x0: number, y0: number, z0: number,
        axis: "x" | "y", totalLen: number, label: string, radius: number,
        offSign = 1, // hacia dónde se corre cada tramo traslapado (hacia adentro de la viga)
      ) => {
        if (totalLen <= COMMERCIAL_BAR_LEN) {
          rebar(x0, y0, z0, axis, totalLen, label, radius);
          return;
        }
        const step = COMMERCIAL_BAR_LEN - LAP;
        let pos = 0;
        let segIdx = 0;
        while (pos < totalLen - 0.05) {
          const segLen = Math.min(COMMERCIAL_BAR_LEN, totalLen - pos);
          const off = (segIdx % 2) * 2 * radius * offSign; // tramo paralelo PEGADO al anterior (se amarran) en la zona de traslapo
          const sx = axis === "x" ? x0 + pos : x0 + off;
          const sy = axis === "y" ? y0 + pos : y0 + off;
          rebar(sx, sy, z0, axis, segLen, `${label} [T${segIdx + 1} ${f(segLen)}m]`, radius);
          // 3 amarres de alambre recocido #18 en cada zona de traslapo
          if (segIdx > 0) {
            for (const [ti, frac] of [0.1, 0.5, 0.9].entries()) {
              const tPos = pos + LAP * frac;
              const tx = axis === "x" ? x0 + tPos : x0;
              const ty = axis === "y" ? y0 + tPos : y0;
              tie(tx, ty, z0, tx + (axis === "y" ? -2 * radius * offSign : 0), ty + (axis === "x" ? -2 * radius * offSign : 0), z0, `traslapo ${label} T${segIdx + 1} a${ti + 1}`);
            }
          }
          if (pos + segLen >= totalLen - 0.01) break;
          pos += step;
          segIdx++;
        }
      };

      const cadZ = fft - 0.125; // centro vertical de la cadena
      const cadW = 0.20, cadH = 0.25; // sección de la cadena
      // Barra pegada por DENTRO del fleje (antes ambas iban en el mismo eje)
      const cOff = cadW / 2 - COVER - DS - DB, cZ = cadH / 2 - COVER - DS - DB;
      const stW = cOff + DS + DB, stH = cZ + DS + DB; // semiejes del fleje de viga
      const perim = chainPerimeter(W, D, te);
      for (let pi = 0; pi < perim.length; pi++) {
        const p = perim[pi];
        const len = p.horiz ? p.x2 - p.x1 : p.y2 - p.y1;
        // 4 barras longitudinales con corte comercial 6.00 m + traslapos + alambre #18.
        // Las cuatro ATRAVIESAN las esquinas (hasta el eje de la barra lejana de la
        // cadena perpendicular): en cada esquina las barras se cruzan y se tocan.
        const ext = cOff; // las cuatro cadenas ATRAVIESAN la esquina hasta el eje de la barra lejana
        for (const [dTrans, dVert] of [[-cOff, -cZ], [cOff, -cZ], [-cOff, cZ], [cOff, cZ]] as Array<[number, number]>) {
          const side = `${dTrans > 0 ? (p.horiz ? "N" : "E") : (p.horiz ? "S" : "O")}${dVert > 0 ? "Sup" : "Inf"}`;
          if (p.horiz) {
            emitSplicedBar(p.x1 - ext, p.y1 + dTrans, cadZ + dVert, "x", len + 2 * ext, `Ø3/8" Cadena ${pi === 0 ? "Sur" : "Norte"} N${lvl + 1}${side}`, DB, -Math.sign(dTrans));
          } else {
            emitSplicedBar(p.x1 + dTrans, p.y1 - ext, cadZ + dVert, "y", len + 2 * ext, `Ø3/8" Cadena ${pi === 2 ? "Oeste" : "Este"} N${lvl + 1}${side}`, DB, -Math.sign(dTrans));
          }
        }
        // Flejes cerrados con ganchos @0.10m en extremos (0,60 m) y @0.20m al centro (NSR-10 E.4.4.4)
        for (let d = 0.06; d < len + (p.horiz ? cOff : 0) - 0.04; ) {
          const sp = d < 0.60 || d > len - 0.60 ? 0.10 : 0.20;
          const fx = p.horiz ? p.x1 : p.x1 + 0;
          const fy = p.horiz ? p.y1 : p.y1;
          const map: Map3 = p.horiz ? (u, v, w) => [fx + d + w, fy + u, cadZ + v] : (u, v, w) => [fx + u, fy + d + w, cadZ + v];
          stirrup(map, stW, stH, `Fleje Cad ${pi} N${lvl + 1} d=${f(d)}`);
          d += sp;
        }
      }

      // Vigas interiores: 4Ø3/8" con traslapo 6m + flejes. Las SUPERIORES pasan
      // hasta la barra lejana de la cadena; las INFERIORES terminan antes y suben
      // con gancho 90° (anclaje en el nudo).
      const innerYs = colYs.filter((y) => y > te + 0.1 && y < D - te - 0.1);
      const innerXs = colXs.filter((x) => x > te + 0.1 && x < W - te - 0.1);
      const HOOK = 0.17; // sube desde la barra inferior hasta cerca del tope de la viga
      for (const iy of innerYs) {
        for (const [dTrans, dVert] of [[-cOff, -cZ], [cOff, -cZ], [-cOff, cZ], [cOff, cZ]] as Array<[number, number]>) {
          const side = `${dTrans > 0 ? "N" : "S"}${dVert > 0 ? "Sup" : "Inf"}`;
          const a = te / 2 + (dVert > 0 ? -cOff : cOff), b = W - te / 2 - (dVert > 0 ? -cOff : cOff);
          emitSplicedBar(a, iy + dTrans, cadZ + dVert, "x", b - a, `Ø3/8" Viga int y=${f(iy)} N${lvl + 1}${side}`, DB, -Math.sign(dTrans));
          if (dVert < 0) for (const hx of [a, b]) bar3(hx, iy + dTrans, cadZ - cZ, hx, iy + dTrans, cadZ - cZ + HOOK, `Gancho 90° Viga int y=${f(iy)} N${lvl + 1}${side} x=${f(hx)}`);
        }
        for (let d = 0.08; d < W - te - 0.08; ) {
          const sp = d < 0.60 || d > W - te - 0.60 ? 0.10 : 0.20;
          stirrup((u, v, w) => [te + d + w, iy + u, cadZ + v], stW, stH, `Fleje VigIntY y=${f(iy)} N${lvl + 1} d=${f(d)}`);
          d += sp;
        }
      }
      for (const ix of innerXs) {
        for (const [dTrans, dVert] of [[-cOff, -cZ], [cOff, -cZ], [-cOff, cZ], [cOff, cZ]] as Array<[number, number]>) {
          const side = `${dTrans > 0 ? "E" : "O"}${dVert > 0 ? "Sup" : "Inf"}`;
          const a = te / 2 + (dVert > 0 ? -cOff : cOff), b = D - te / 2 - (dVert > 0 ? -cOff : cOff);
          emitSplicedBar(ix + dTrans, a, cadZ + dVert, "y", b - a, `Ø3/8" Viga int x=${f(ix)} N${lvl + 1}${side}`, DB, -Math.sign(dTrans));
          if (dVert < 0) for (const hy of [a, b]) bar3(ix + dTrans, hy, cadZ - cZ, ix + dTrans, hy, cadZ - cZ + HOOK, `Gancho 90° Viga int x=${f(ix)} N${lvl + 1}${side} y=${f(hy)}`);
        }
        for (let d = 0.08; d < D - te - 0.08; ) {
          const sp = d < 0.60 || d > D - te - 0.60 ? 0.10 : 0.20;
          stirrup((u, v, w) => [ix + u, te + d + w, cadZ + v], stW, stH, `Fleje VigIntX x=${f(ix)} N${lvl + 1} d=${f(d)}`);
          d += sp;
        }
      }

      // ── C. ZAPATAS: malla Ø3/8" @0.20 con ganchos + pedestal Ø1/2" (sólo nivel 0
      //    y con fundaciones — includeFoundations: false las excluye) ──
      if (lvl === 0 && FOUND) {
        const zapT = CONCRETE.footing.thickness; // 0.30
        const meshCover = 0.05;
        const meshLen = CONCRETE.footing.pad - 2 * meshCover;
        const zX = -1.50 + meshCover + DB; // capa inferior: la varilla apoya en el recubrimiento
        const zY = zX + 2 * DB; // capa superior: apoya ENCIMA de la inferior (se tocan)
        const pSt = colW / 2 - COVER - DS, pBar = pSt - DS - DT; // fleje y barras Ø1/2" del pedestal
        for (const [x, y] of nodes) {
          const tag = `(${f(x)},${f(y)})`;
          // Barras en X
          for (let off = -meshLen / 2; off <= meshLen / 2 + 0.01; off += 0.20) {
            rebar(x - meshLen / 2, y + off, zX, "x", meshLen, `Malla Zap Ø3/8" X ${tag} y=${f(off)}`, DB);
            for (const hx of [x - meshLen / 2, x + meshLen / 2]) bar3(hx, y + off, zX, hx, y + off, zX + 0.15, `Gancho 90° Malla Zap X ${tag} y=${f(off)} x=${f(hx)}`);
          }
          // Barras en Y
          for (let off = -meshLen / 2; off <= meshLen / 2 + 0.01; off += 0.20) {
            rebar(x + off, y - meshLen / 2, zY, "y", meshLen, `Malla Zap Ø3/8" Y ${tag} x=${f(off)}`, DB);
            for (const hy of [y - meshLen / 2, y + meshLen / 2]) bar3(x + off, hy, zY, x + off, hy, zY + 0.15, `Gancho 90° Malla Zap Y ${tag} x=${f(off)} y=${f(hy)}`);
          }
          // 4Ø1/2" del pedestal: apoyan SOBRE la parrilla, alineadas con la columna
          // (mismo eje de la varilla Ø3/8") y suben 0,60 m sobre NPT para traslapar
          for (const [sx, sy] of C4) {
            rebar(x + sx * pBar, y + sy * pBar, zY, "z", 0.60 - zY, `Ø1/2" Pedestal ${tag}${sx > 0 ? "E" : "O"}${sy > 0 ? "N" : "S"}`, DT);
          }
          // Flejes cerrados Ø1/4" @0.15m en todo el pedestal (amarre continuo zapata→columna)
          for (let pz = -1.50 + zapT + 0.08; pz < 0.56; pz += 0.15) {
            stirrup((u, v, w) => [x + u, y + v, pz], pSt, pSt, `Fleje Ped ${tag} z=${f(pz)}`);
          }
        }
      }

      // ── D. DINTELES sobre vanos: 2Ø3/8" abajo + 2Ø3/8" arriba + flejes cerrados ──
      // Vano de 2,10 m (head fijo del modelo). Barras inferiores con
      // gancho 90° hacia abajo en ambos extremos (anclaje en el muro/confinamiento).
      for (const d of doorsN.filter((o) => o.level === lvl)) {
        const alongY = d.axis === "y";
        const dl = d.width + 0.30; // longitud del dintel (vano + 15 cm a cada lado)
        // Puertas de acceso: el plano da la ARISTA del muro (0 o W/D); la
        // barra vive en el EJE MEDIO del muro (te/2 · W-te/2) — guardián de contención.
        const mid = (v: number, size: number) => (v < te ? te / 2 : v > size - te ? size - te / 2 : v);
        const mx = mid(d.x, W), my = mid(d.y, D);
        const zc = 2.10 + 0.02 + 0.10; // centro del dintel: vano de 2,10 m + 20 cm de altura
        const ht = Math.min(stW, te / 2 - 0.03); // semieje transversal del fleje (cabe en el muro)
        const hb = ht - DS - DB; // barra pegada por dentro del fleje
        const s0 = alongY ? Math.max(te / 2, d.y - dl / 2) : Math.max(te / 2, d.x - dl / 2);
        const s1 = alongY ? Math.min(D - te / 2, s0 + dl) : Math.min(W - te / 2, s0 + dl);
        if (s1 - s0 <= 0.1) continue;
        const at = (s: number, t: number, z: number): [number, number, number] => (alongY ? [mx + t, s, z] : [s, my + t, z]);
        for (const [t, dz, nm] of [[-hb, -0.052, "inf"], [hb, -0.052, "inf"], [-hb, 0.052, "sup"], [hb, 0.052, "sup"]] as Array<[number, number, string]>) {
          const [x1, y1] = at(s0, t, zc + dz), [x2, y2] = at(s1, t, zc + dz);
          const len = Math.hypot(x2 - x1, y2 - y1);
          rebar(x1, y1, zc + dz, alongY ? "y" : "x", len, `Ø3/8" Dintel ${nm} (${f(d.x)},${f(d.y)}) t=${f(t)}`, DB);
          // gancho de extremo: la inferior baja 25 cm, la superior baja 12 cm
          const drop = nm === "inf" ? -0.25 : -0.12;
          for (const [hi, [hx, hy]] of [[x1, y1], [x2, y2]].entries()) bar3(hx, hy, zc + dz, hx, hy, zc + dz + drop, `Gancho 90° Dintel ${nm} (${f(d.x)},${f(d.y)}) t=${f(t)} ${hi === 0 ? "ini" : "fin"}`);
        }
        for (let s = s0 + 0.05; s < s1 - 0.02; s += 0.10) {
          stirrup((u, v, w) => at(s + w, u, zc + v), ht, 0.06, `Fleje Dintel (${f(d.x)},${f(d.y)}) s=${f(s)}`);
        }
      }
    }

    // ── E. MORTERO DE ASIENTO bajo zapatas + impermeabilización contrapiso ──
    if (lvl === 0 && system === "mamposteria_confinada" && FOUND) {
      // Mortero de nivelación e=3cm bajo cada zapata
      const morteroMat = "Mortero de nivelación 1:4 e=3cm";
      for (const [x, y] of nodes) {
        const s = solidBox(x, y, -1.53, CONCRETE.footing.pad + 0.10, CONCRETE.footing.pad + 0.10, 0.03, "x");
        styled(s, morteroMat);
        const prd = shapeRep(s, `MAS${x},${y}`);
        const pl = ent(`MASPL:${x},${y}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${storeyPlace},#${axisZ});`);
        const pp = id();
        lines.push(`#${pp}= IFCCOVERING('${guid(`MAS${x},${y}`)}',#${owner},'Mortero de nivelación zapata (${f(x)},${f(y)}) e=3cm',$,$,#${pl},#${prd},$,.FOUNDATION.);`);
        relAssoc(pp, material(morteroMat), `MASM${x},${y}`);
        products.push(pp);
      }
      // Impermeabilización de la placa de contrapiso (película e=1.5mm)
      const impermMat = "Impermeabilización asfáltica e=1.5mm";
      const imp = solidBox(W / 2, D / 2, -0.10, W - 2 * te, D - 2 * te, 0.0015, "x");
      styled(imp, impermMat);
      const impPrd = shapeRep(imp, `IMP${z0}`);
      const impPl = ent(`IMPPL:${z0}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${storeyPlace},#${axisZ});`);
      const impP = id();
      lines.push(`#${impP}= IFCCOVERING('${guid(`IMP${lvl}`)}',#${owner},'Impermeabilización contrapiso e=1.5mm',$,$,#${impPl},#${impPrd},$,.MEMBRANE.);`);
      relAssoc(impP, material(impermMat), `IMPM${lvl}`);
      products.push(impP);
    }

    // ══ MAMPOSTERÍA CONFINADA "EN MASA" — DAL + PAÑETE como piezas IFC ══
    // NSR-10 E.3.2: refuerzo horizontal (DAL Ø1/4") cada 2 cursos; E.3
    // exige pañete de mortero en ambas caras como parte del sistema.
    if (system === "mamposteria_confinada") {
      const DAL_H = 0.40; // cada 2 cursos de ladrillo (~40 cm)
      const dalMatName = MATERIALS.acero;
      // DAL en muros exteriores (eje X y Y del perímetro)
      const extWallsXY: Array<{ x1: number; y1: number; x2: number; y2: number }> = [
        { x1: te, y1: te / 2, x2: W - te, y2: te / 2 },
        { x1: te, y1: D - te / 2, x2: W - te, y2: D - te / 2 },
        { x1: te / 2, y1: te, x2: te / 2, y2: D - te },
        { x1: W - te / 2, y1: te, x2: W - te / 2, y2: D - te },
      ];
      let dalN = 0;
      for (const w of extWallsXY) {
        const horiz = Math.abs(w.y1 - w.y2) < 0.01; // muro corre en X
        const len = horiz ? w.x2 - w.x1 : w.y2 - w.y1;
        for (let z = DAL_H; z < fft - 0.15; z += DAL_H) {
          const dal = horiz
            ? member(profileC(`DAL${dalN}`, 0.0064), w.x1, w.y1, z, "x", len, `DALx:${dalN}`)
            : member(profileC(`DAL${dalN}`, 0.0064), w.x1, w.y1, z, "y", len, `DALy:${dalN}`);
          // IfcReinforcingBar (IFC4, 10 atributos): …,$,SteelGrade,NominalDiameter,$,BarLength,PredefinedType,$
          // Antes faltaba SteelGrade y el diámetro caía en su lugar → 24 errores de schema.
          part(dal, "IFCREINFORCINGBAR", `DAL Ø1/4" N${lvl + 1} @${DAL_H}m — NSR-10 E.3.2`, dalMatName, `$,$,${f(0.0127)},$,${f(len)},.MAIN.,$`); // IFC4: SteelGrade, NominalDiameter, CrossSectionArea, BarLength, PredefinedType, BarSurface
          dalN++;
        }
      }
      // PAÑETE exterior e interior como IfcCovering (mortero de acabado):
      // láminas delgadas sobre ambas caras de cada muro exterior.
      const paneteMat = "Pañete 1:4 e=1.5cm";
      const paneteExtMat = "Pañete exterior 1:3 e=2.0cm";
      // 4 muros × 2 caras = 8 paneles de pañete (exterior + interior)
      const panes: Array<{ x: number; y: number; w: number; d: number; ext: boolean }> = [
        { x: W / 2, y: te / 2 + 0.075, w: W - 2 * te, d: 0.02, ext: true },   // sur-ext
        { x: W / 2, y: te / 2 - 0.075, w: W - 2 * te, d: 0.015, ext: false }, // sur-int
        { x: W / 2, y: D - te / 2 - 0.075, w: W - 2 * te, d: 0.02, ext: true },
        { x: W / 2, y: D - te / 2 + 0.075, w: W - 2 * te, d: 0.015, ext: false },
        { x: te / 2 - 0.075, y: D / 2, w: 0.02, d: D - 2 * te, ext: true },   // oeste-ext
        { x: te / 2 + 0.075, y: D / 2, w: 0.015, d: D - 2 * te, ext: false },
        { x: W - te / 2 + 0.075, y: D / 2, w: 0.02, d: D - 2 * te, ext: true },
        { x: W - te / 2 - 0.075, y: D / 2, w: 0.015, d: D - 2 * te, ext: false },
      ];
      for (let pi = 0; pi < panes.length; pi++) {
        const p = panes[pi];
        const solid = solidBox(p.x, p.y, 0, p.w, p.d, fft, p.w > p.d ? "x" : "y");
        styled(solid, p.ext ? paneteExtMat : paneteMat);
        const prd = shapeRep(solid, `PAN${pi},${z0}`);
        const pl = ent(`PANPL:${pi},${z0}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${storeyPlace},#${axisZ});`);
        const pp = id();
        lines.push(`#${pp}= IFCCOVERING('${guid(`PAN${pi},${lvl}`)}',#${owner},'${esc(p.ext ? "Pañete exterior 1:3" : "Pañete interior 1:4")} N${lvl + 1} — mampostería en masa',$,$,#${pl},#${prd},$,${p.ext ? ".CLADDING." : ".INSULATION."});`);
        relAssoc(pp, material(p.ext ? paneteExtMat : paneteMat), `PANM${pi},${lvl}`);
        products.push(pp);
      }
    }

    // ══ BAHAREQUE E.4 · DIAFRAGMA de guadua en los MUROS: montantes @0.45,
    // ══ soleras dobles (abajo/arriba) y riostras — la pared ES estructura.
    if (system === "bahareque_encamisado") {
      const CHg = profileCH("MONT", 0.10, 0.018);
      const CHs = profileCH("SOL", 0.10, 0.018);
      const muros: Array<{ along: "x" | "y"; a: number; b: number; c: number }> = [
        { along: "x", a: te, b: W - te, c: te / 2 }, { along: "x", a: te, b: W - te, c: D - te / 2 },
        { along: "y", a: te, b: D - te, c: te / 2 }, { along: "y", a: te, b: D - te, c: W - te / 2 },
      ];
      let mN = 0;
      for (const m of muros) {
        for (let p = m.a + 0.10; p < m.b - 0.05; p += 0.45) {
          const [mx, my] = m.along === "x" ? [p, m.c] : [m.c, p];
          part(member(CHg, mx, my, 0, "z", fft, `GM:${mN}`), "IFCCOLUMN", `Montante guadua Ø10 (${f(mx)},${f(my)}) N${lvl + 1} — E.4`, MATERIALS.guaduaMat, "$,.COLUMN.");
          mN++;
        }
        const cx = m.along === "x" ? (m.a + m.b) / 2 : m.c;
        const cy = m.along === "x" ? m.c : (m.a + m.b) / 2;
        const len = m.b - m.a;
        part(member(CHs, cx, cy, 0.04, m.along, len, `GSa:${mN}`), "IFCBEAM", `Solera inferior guadua (${m.along === "x" ? "y=" + f(cy) : "x=" + f(cx)}) N${lvl + 1}`, MATERIALS.guaduaMat, "$,.BEAM.");
        part(member(CHs, cx, cy, fft - 0.12, m.along, len, `GSb:${mN}`), "IFCBEAM", `Solera superior guadua (${m.along === "x" ? "y=" + f(cy) : "x=" + f(cx)}) N${lvl + 1}`, MATERIALS.guaduaMat, "$,.BEAM.");
        for (let p = m.a + 0.10; p + 1.8 < m.b - 0.05; p += 1.8) {
          const [x1, y1] = m.along === "x" ? [p, m.c] : [m.c, p];
          const [x2, y2] = m.along === "x" ? [p + 1.8, m.c] : [m.c, p + 1.8];
          part(memberDiag(CHs, x1, y1, 0.12, x2, y2, fft - 0.20, `GR:${mN}:${p}`), "IFCMEMBER", `Riostra guadua diafragma (${f(x1)},${f(y1)}) N${lvl + 1} — E.4`, MATERIALS.guaduaMat, "$,.BRACE.");
        }
      }
    }


    // Vigas: a lo largo de cada eje horizontal/vertical (intra nivel superior).
    // Vigas: material POR SISTEMA (madera/guadua no llevan concreto — igual
    // que columnas; antes todo viga nacía concreto aunque el sistema fuera
    // madera: contradicción 5D señalada por el review).
    const beamMat = colMat;
    const hayVigasRC = !steelFrame && !timberFrame;
    for (const y of hayVigasRC ? colYs : []) {
      const solid = solidBox(W / 2, y, fft - CONCRETE.beam.d, W - 2 * te, CONCRETE.beam.w, CONCRETE.beam.d, "x");
      styled(solid, colMatName);
      const prd = shapeRep(solid, `BMx${y},${z0}`);
      const pl = ent(`BMPLx:${y},${z0}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${storeyPlace},#${axisZ});`);
      const prod = id();
      lines.push(`#${prod}= IFCBEAM('${guid(`BMx${y},${lvl}`)}',#${owner},'Viga eje y=${f(y)} N${lvl + 1} — ${colMatName}',$,$,#${pl},#${prd},$,.BEAM.);`);
      relAssoc(prod, beamMat, `BMx${y},${lvl}`);

      // Volumen = (longitud LIBRE) × sección — primero el producto, luego el
      // redondeo (antes el paréntesis mal puesto daba volúmenes absurdos).
      const bv = (W - 2 * te) * CONCRETE.beam.w * CONCRETE.beam.d;
      pset(prod, "Pset_ObraHub_5D6D", [["Fase", "Estructura"], ["Codigo", "S-VIGA"], ["CO2e_kg", Math.round(bv * (CO2_CONCRETO + 100 * CO2_ACERO))], ["Fuente_CO2", "EPD LATAM · acero 100 kg/m3"]], `P5BMx:${z0}`);
      qto(prod, [["L", "Longitud", W - 2 * te], ["V", "Concreto m3", bv], ["W", "Acero kg", bv * 100]], `Q5BMx:${z0}`);
      products.push(prod);
    }
    for (const x of hayVigasRC ? colXs : []) {
      const solid = solidBox(x, D / 2, fft - CONCRETE.beam.d, CONCRETE.beam.w, D - 2 * te, CONCRETE.beam.d, "y");
      styled(solid, colMatName);
      const prd = shapeRep(solid, `BMy${x},${z0}`);
      const pl = ent(`BMPLy:${x},${z0}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${storeyPlace},#${axisZ});`);
      const prod = id();
      lines.push(`#${prod}= IFCBEAM('${guid(`BMy${x},${lvl}`)}',#${owner},'Viga eje x=${f(x)} N${lvl + 1} — ${colMatName}',$,$,#${pl},#${prd},$,.BEAM.);`);
      relAssoc(prod, beamMat, `BMy${x},${lvl}`);

      const bv = (D - 2 * te) * CONCRETE.beam.w * CONCRETE.beam.d;
      pset(prod, "Pset_ObraHub_5D6D", [["Fase", "Estructura"], ["Codigo", "S-VIGA"], ["CO2e_kg", Math.round(bv * (CO2_CONCRETO + 100 * CO2_ACERO))], ["Fuente_CO2", "EPD LATAM · acero 100 kg/m3"]], `P5BMy:${z0}`);
      qto(prod, [["L", "Longitud", D - 2 * te], ["V", "Concreto m3", bv], ["W", "Acero kg", bv * 100]], `Q5BMy:${z0}`);
      products.push(prod);
    }

    // ── CUBIERTA del nivel superior: los TÍTULO E van a DOS AGUAS
    // CERCHADAS (E.3/E.6: cubierta liviana sobre cadenas — NORMA para
    // mampostería confinada; antes dibujábamos losa plana, error). Sobre
    // el último nivel: 2 faldones inclinados 30% + cerchas (@1.20) +
    // cumbrera; entrepisos intermedios siguen en losa.
    const CERCHADA = new Set(["mamposteria_confinada", "bahareque_encamisado", "madera", "guadua", "tierra", "acero_liviano"]);
    const esCubierta = lvl === levels - 1 && CERCHADA.has(system) && plan.roofType !== "terraza_plana";
    if (esCubierta) {
      const alero = 0.45; // alero generoso tropical (protección solar/lluvia + expresión arquitectónica)
      const pitch = 0.30; // 30% — teja de barro (E.6.3)
      const run = D / 2 + alero;
      const rise = Math.round(run * pitch * 100) / 100;
      const theta = Math.atan(pitch);
      const slopeLen = Math.round(Math.hypot(run, rise) * 100) / 100;
      const roofMatName = roofMatOf(system);
      const cerchaMatName = system === "bahareque_encamisado" || system === "guadua" ? MATERIALS.guaduaMat : MATERIALS.acero;
      const pushRoof = (solid: number, matName: string, prod: number, name: string) => {
        styled(solid, matName);
        relAssoc(prod, material(matName), `RM:${name}`);
      };
      // Faldones (teja) — cumbrera PARALELA a X (la larga).
      for (const lado of ["sur", "norte"] as const) {
        const up = lado === "sur" ? 1 : -1; // sur sube hacia +Y, norte hacia -Y
        const cy = lado === "sur" ? D / 4 - alero / 2 : (3 * D) / 4 + alero / 2;
        const cz = fft + rise / 2;
        const solid = solidBox(W / 2, cy, cz, W + 2 * alero, slopeLen, 0.06, "x", theta * up);
        const prd = shapeRep(solid, `RF${lado}${z0}`);
        const pl = ent(`RFPL:${lado},${z0}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${storeyPlace},#${axisZ});`);
        const prod = id();
        lines.push(`#${prod}= IFCSLAB('${guid(`RF${lado}${lvl}`)}',#${owner},'Cubierta teja dos aguas — faldón ${lado} 30%',$,$,#${pl},#${prd},$,.ROOF.);`);
        pushRoof(solid, roofMatName, prod, `faldon${lado}`);
        pset(prod, "Pset_ObraHub_5D6D", [["Fase", "Cubierta"], ["Codigo", "A-CUBT"], ["Pendiente", "30%"], ["Alero", "0.48 m"]], `P5RF:${lado}${lvl}`);
        qto(prod, [["A", "Área faldón", (W + 2 * alero) * slopeLen]], `Q5RF:${lado}${lvl}`);
        products.push(prod);
      }
      // Cumbrera + cerchas (tirante + 2 pares @1.20 m — madera aserrada o
      // guadua según sistema): la estructura visible de la cubierta.
      const cumb = solidBox(W / 2, D / 2, fft + rise, W + 2 * alero, 0.14, 0.20, "x");
      const cumbPrd = shapeRep(cumb, `CB${z0}`);
      const cumbPl = ent(`CBPL:${z0}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${storeyPlace},#${axisZ});`);
      const cumbP = id();
      lines.push(`#${cumbP}= IFCBEAM('${guid(`CB${lvl}`)}',#${owner},'Cumbrera — ${cerchaMatName}',$,$,#${cumbPl},#${cumbPrd},$,.BEAM.);`);
      pushRoof(cumb, cerchaMatName, cumbP, "cumbrera");
      // Marquesina / Voladizo arquitectónico sobre el acceso Sur (protección lluvia/sol + jerarquía de fachada)
      const frontDoor = plan.doors.find((d) => d.level === 0 && (d.from === "exterior" || d.to === "exterior") && d.y <= 0.3);
      const marqX = Math.max(1.4, Math.min(W - 1.4, frontDoor ? frontDoor.x : W / 2));
      const marqW = Math.min(Math.max(2.4, (frontDoor?.width ?? 1.0) + 1.4), W * 0.6);
      const marqSolid = solidBox(marqX, -0.24, fft - 0.14, marqW, 0.48, 0.12, "x");
      const marqPrd = shapeRep(marqSolid, `MQ${z0}`);
      const marqPl = ent(`MQPL:${z0}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${storeyPlace},#${axisZ});`);
      const marqP = id();
      lines.push(`#${marqP}= IFCPLATE('${guid(`MQ${lvl}`)}',#${owner},'Voladizo / Marquesina de acceso (${f(marqW)}×0.48 m)',$,$,#${marqPl},#${marqPrd},$,.SHEET.);`);
      pushRoof(marqSolid, "Concreto arquitectónico 21 MPa", marqP, "marquesina");
      // Lucernario / Tragaluz cenital acristalado ubicado EXACTAMENTE sobre Circulación / Hall / Patio de luz
      const skyRoom = plan.rooms.find(
        (r) => r.level === lvl && /circulaci|hall|patio\s*de\s*luz|vestibulo|pasillo/i.test(`${r.name} ${r.type}`),
      );
      const skyCx = skyRoom ? skyRoom.x + skyRoom.width / 2 : W / 2;
      const skyCy = skyRoom ? skyRoom.y + skyRoom.depth / 2 : D / 2 - 0.6;
      const skyW = skyRoom ? Math.min(2.6, Math.max(1.2, skyRoom.width * 0.72)) : Math.min(2.2, W * 0.34);
      const skyL = skyRoom ? Math.min(2.0, Math.max(1.0, skyRoom.depth * 0.65)) : Math.min(1.3, D * 0.24);
      const skySlopeSign = skyCy <= D / 2 ? -1 : 1;
      const skyZ = fft + rise - Math.abs(skyCy - D / 2) * 0.30 + 0.04;
      const skySolid = solidBox(skyCx, skyCy, skyZ, skyW, skyL, 0.08, "x", theta * skySlopeSign);
      styled(skySolid, MATERIALS.vidrio);
      const skyPrd = shapeRep(skySolid, `SK${z0}`);
      const skyPl = ent(`SKPL:${z0}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${storeyPlace},#${axisZ});`);
      const skyP = id();
      lines.push(`#${skyP}= IFCPLATE('${guid(`SK${lvl}`)}',#${owner},'Tragaluz / Lucernario sobre ${esc(skyRoom?.name ?? "Circulación")} (${f(skyW)}×${f(skyL)} m)',$,$,#${skyPl},#${skyPrd},$,.CURTAIN_PANEL.);`);
      pushRoof(skySolid, "Vidrio templado 6 mm (Tragaluz)", skyP, "lucernario");
      // Balcón voladizo arquitectónico REAL (1.00 m) con vigas en voladizo + acero negativo (NSR-10 E.4.4) + baranda vidrio 3 lados
      // Solo si hay puerta al exterior en ese muro (balconySpot): balcón sin acceso no se dibuja
      const balSpot = balconySpot(plan);
      if (balSpot) {
        const balW = Math.min(3.2, W * 0.45);
        const balX = Math.min(W - balW / 2 - 0.1, Math.max(balW / 2 + 0.1, balSpot.x));
        const balD = 1.0;
        const balSlab = solidBox(balX, -balD / 2, 0.0, balW, balD, 0.14, "x");
        styled(balSlab, MATERIALS.concreto);
        const balPrd = shapeRep(balSlab, `BAL${z0}`);
        const balPl = ent(`BALPL:${z0}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${storeyPlace},#${axisZ});`);
        const balP = id();
        lines.push(`#${balP}= IFCSLAB('${guid(`BAL${lvl}`)}',#${owner},'Losa balcón voladizo P2 (${f(balW)}×${f(balD)} m · NSR-10 E.4.4)',$,$,#${balPl},#${balPrd},$,.FLOOR.);`);
        products.push(balP);
        // 2 vigas en voladizo (0.20×0.25 m) empotradas en la viga de amarre + acero negativo superior 2Ø1/2" con anclaje 1.50 m
        for (const side of [-1, 1]) {
          const bx = balX + side * (balW / 2 - 0.12);
          const cb = solidBox(bx, -balD / 2, -0.11, 0.20, balD, 0.25, "x");
          styled(cb, MATERIALS.concreto);
          const cbId = id();
          lines.push(`#${cbId}= IFCBEAM('${guid(`BV${side}${lvl}`)}',#${owner},'Viga voladizo balcón 20×25 cm (NSR-10 E.4.4)',$,$,#${balPl},#${shapeRep(cb, `BV${side}${z0}`)},$,.BEAM.);`);
          products.push(cbId);
          // Acero negativo superior (2Ø1/2") extendido 1.50 m hacia el interior de la losa + estribos Ø1/4"@0.10
          for (const dx of [-0.05, 0.05]) {
            // Varilla cilíndrica real (antes era una caja cuadrada de 16 mm que los
            // visores leían como un cubo) + ganchos 90° en ambos extremos
            const name = `Acero negativo voladizo Ø1/2" x=${f(dx)} N${lvl + 1} (NSR-10)`;
            bar3(bx + dx, 0.25, 0.098, bx + dx, 0.25 + balD + 1.50, 0.098, name, DT);
            bar3(bx + dx, 0.25, 0.098, bx + dx, 0.25, -0.10, `Gancho 90° ${name} voladizo`, DT);
            bar3(bx + dx, 0.25 + balD + 1.50, 0.098, bx + dx, 0.25 + balD + 1.50, -0.16, `Gancho 90° ${name} anclaje`, DT);
          }
        }
        // Baranda de vidrio templado en 3 lados (frente + retornos izq/der, h=1.05 m)
        const railFront = solidBox(balX, -balD + 0.04, 0.14, balW, 0.04, 1.05, "x");
        styled(railFront, MATERIALS.vidrio);
        const rfId = id();
        lines.push(`#${rfId}= IFCPLATE('${guid(`BARF${lvl}`)}',#${owner},'Baranda balcón vidrio templado h=1.05m',$,$,#${balPl},#${shapeRep(railFront, `BARF${z0}`)},$,.CURTAIN_PANEL.);`);
        products.push(rfId);
        for (const side of [-1, 1]) {
          const rx = balX + side * (balW / 2 - 0.02);
          const railSide = solidBox(rx, -balD / 2, 0.14, 0.04, balD, 1.05, "x");
          styled(railSide, MATERIALS.vidrio);
          const rsId = id();
          lines.push(`#${rsId}= IFCPLATE('${guid(`BARS${side}${lvl}`)}',#${owner},'Baranda lateral balcón vidrio templado h=1.05m',$,$,#${balPl},#${shapeRep(railSide, `BARS${side}${z0}`)},$,.CURTAIN_PANEL.);`);
          products.push(rsId);
        }
      }
      // Tímpanos del ático (cerramiento en ladrillo en extremos oeste y este):
      // UN muro de PERFIL TRIANGULAR real — base horizontal sobre la viga de
      // amarre y dos lados a la pendiente exacta del faldón. Antes eran 5
      // bandejas horizontales y la cumbrera quedaba en escalera de ladrillo.
      // Los lados superiores van por la cara INFERIOR de la teja y meten 1 cm
      // en ella: si solo siguen la línea de pendiente quedaba una franja
      // abierta entre ladrillo y teja (21 cm en la cumbrera, 8 en los aleros).
      // El perfil es un pentágono: base del ancho de la casa, dos lados
      // verticales cortos en el plano del muro y la punta a la cumbrera.
      const gableBase = D;
      const slabDrop = 0.03 / Math.cos(theta); // la teja baja media placa bajo su línea de pendiente
      const gableApex = rise - slabDrop + 0.01;
      const gableShoulder = gableApex - (gableBase / 2) * pitch; // altura donde el faldón cruza el muro
      const gableRise = gableApex - gableShoulder; // altura del triángulo sobre los hombros
      const gableProfile = (() => {
        const hb = gableBase / 2;
        const pts = [pt3(-hb, 0, 0), pt3(hb, 0, 0), pt3(hb, gableShoulder, 0), pt3(0, gableApex, 0), pt3(-hb, gableShoulder, 0)];
        const loop = ent("PROF:TIMPANO:LOOP", (m) => `#${m}= IFCPOLYLINE((${[...pts, pts[0]].map((id) => `#${id}`).join(",")}));`);
        return ent("PROF:TIMPANO", (n) => `#${n}= IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,'Tímpano',#${loop});`);
      })();
      for (const [sideLabel, gx] of [["Oeste", te / 2], ["Este", W - te / 2]] as Array<[string, number]>) {
        // El perfil vive en el plano XY LOCAL y se extruye por Z local. Para
        // que quede DE PIE en el plano Y-Z mundo: Z local = +X mundo
        // (extrusión = espesor), X local = +Y mundo (base del triángulo a lo
        // largo de Y), y Z = X × Y local queda en +Z mundo (la cúspide sube).
        const gPl3 = ent(`TIMPPL3:${sideLabel},${z0}`, (n) => `#${n}= IFCAXIS2PLACEMENT3D(#${pt3(gx - te / 2, D / 2, fft)},#${dir3(1, 0, 0)},#${dir3(0, 1, 0)});`);
        const gs = ent(`TIMPSOL:${sideLabel},${z0}`, (n) => `#${n}= IFCEXTRUDEDAREASOLID(#${gableProfile},#${gPl3},#${dir3(0, 0, 1)},${f(te)});`);
        styled(gs, wallMatExtName);
        const gPrd = shapeRep(gs, `TIMP${sideLabel},${z0}`);
        const gPl = ent(`TIMPPL:${sideLabel},${z0}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${storeyPlace},#${axisZ});`);
        const gP = id();
        const gableArea = gableBase * gableShoulder + (gableBase * gableRise) / 2;
        lines.push(`#${gP}= IFCWALLSTANDARDCASE('${guid(`TM${sideLabel}${lvl}`)}',#${owner},'Tímpano ático ${sideLabel} N${lvl + 1} — ladrillo cortado a pendiente ${Math.round(pitch * 100)}%',$,$,#${gPl},#${gPrd},$,.STANDARD.);`);
        relAssoc(gP, extSet, `TMM${sideLabel}${lvl}`, true);
        qto(gP, [["A", "Área tímpano", Math.round(gableArea * 100) / 100], ["V", "Volumen mampostería", Math.round(gableArea * te * 1000) / 1000]], `QTM${sideLabel}${lvl}`);
        products.push(gP);
      }
      products.push(cumbP);
      const nCerchas = Math.max(2, Math.floor((W - 0.6) / 1.2) + 1);
      for (let k = 0; k < nCerchas; k++) {
        const xc = 0.3 + (k * (W - 0.6)) / (nCerchas - 1);
        // Tirante asentado DIRECTO sobre la viga de amarre (z = fft, CERO flotando)
        const tir = solidBox(xc, D / 2, fft, 0.10, D + 2 * alero, 0.14, "y");
        const tirPl = ent(`TIPL:${k},${z0}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${storeyPlace},#${axisZ});`);
        const tirP = id();
        lines.push(`#${tirP}= IFCBEAM('${guid(`TI${k},${lvl}`)}',#${owner},'Cercha ${cerchaMatName} — tirante @1.20 (apoyado en viga)',$,$,#${tirPl},#${shapeRep(tir, `TI${k},${z0}`)},$,.BEAM.);`);
        pushRoof(tir, cerchaMatName, tirP, `tirante${k}`);
        products.push(tirP);
        // Pares sur/norte conectados al tirante y cumbrera
        for (const lado of ["sur", "norte"] as const) {
          const up = lado === "sur" ? 1 : -1;
          const cy = lado === "sur" ? D / 4 - alero / 2 : (3 * D) / 4 + alero / 2;
          const par = solidBox(xc, cy, fft + rise / 2 + 0.02, 0.10, slopeLen, 0.14, "x", theta * up);
          const parP = id();
          const parPl = ent(`PAPL:${k},${lado},${z0}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${storeyPlace},#${axisZ});`);
          lines.push(`#${parP}= IFCBEAM('${guid(`PA${k}${lado}${lvl}`)}',#${owner},'Cercha ${cerchaMatName} — par ${lado}',$,$,#${parPl},#${shapeRep(par, `PA${k}${lado}${z0}`)},$,.BEAM.);`);
          pushRoof(par, cerchaMatName, parP, `par${k}${lado}`);
          products.push(parP);
        }
      }
      // Canaletas de aguas lluvias en ambos aleros (Sur y Norte) + 2 bajantes verticales Ø3"
      const gutZ = fft - alero * pitch - 0.02;
      for (const lado of ["sur", "norte"] as const) {
        const gy = lado === "sur" ? -alero + 0.04 : D + alero - 0.04;
        const gutSolid = solidBox(W / 2, gy, gutZ, W + 2 * alero, 0.12, 0.10, "x");
        const gutPl = ent(`GTPL:${lado},${z0}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${storeyPlace},#${axisZ});`);
        const gutP = id();
        lines.push(`#${gutP}= IFCPLATE('${guid(`GT${lado}${lvl}`)}',#${owner},'Canaleta aguas lluvias alero ${lado} (${f(W + 2 * alero)} m)',$,$,#${gutPl},#${shapeRep(gutSolid, `GT${lado}${z0}`)},$,.SHEET.);`);
        pushRoof(gutSolid, "Acero estructural A36", gutP, `canaleta${lado}`);
        // Bajante vertical aguas lluvias Ø3" en esquina hasta el piso
        const bx = lado === "sur" ? 0.12 : W - 0.12;
        const bajH = Math.max(2.0, gutZ);
        const bajSolid = solidBox(bx, gy, 0, 0.09, 0.09, bajH, "x");
        const bajP = id();
        lines.push(`#${bajP}= IFCPLATE('${guid(`BJ${lado}${lvl}`)}',#${owner},'Bajante aguas lluvias Ø3" ${lado}',$,$,#${gutPl},#${shapeRep(bajSolid, `BJ${lado}${z0}`)},$,.SHEET.);`);
        pushRoof(bajSolid, "Acero estructural A36", bajP, `bajante${lado}`);
      }
    }
    // Losa de pisotecho (encima del nivel) — entrepiso o sistemas no cerchados.
    const slabT = system === "acero_liviano" ? CONCRETE.slabLigera.thickness : CONCRETE.slab.thickness;
    if (esCubierta) {
      // sin losa plana en la corona: la cubierta cerchada la reemplaza
    } else {
    const isFlatTerrace = lvl === levels - 1 && plan.roofType === "terraza_plana";
    const vol = isFlatTerrace ? 0.45 : 0; // voladizo modernista de 0.45 m en terraza plana
    const slabSolid = solidBox(W / 2, D / 2, fft, W + 2 * vol, D + 2 * vol, slabT, "x");
    // La losa del ÚLTIMO nivel en terraza plana lleva concreto arquitectónico impermeabilizado.
    styled(slabSolid, isFlatTerrace ? MATERIALS.concreto : lvl === levels - 1 ? roofMatOf(system) : slabT === 0.1 ? "Losa ligera steel deck" : MATERIALS.losa);
    const slabPrd = shapeRep(slabSolid, `SL${z0}`);
    const slabPl = ent(`SLPL:${z0}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${storeyPlace},#${axisZ});`);
    // 🌧️ Drenaje de la losa del último nivel: una losa plana sin desagüe se
    // encharca y filtra. Sumidero + bajante Ø4" hasta la red pluvial por cada
    // área de drenaje, y rella de rebalse en el antepecho — la MISMA geometría
    // que dibuja la lámina A-05 (lib/design/roof-drain.ts). La pendiente del 2 %
    // va en el cafiso bajo la impermeabilización: la losa estructural queda plana.
    if (lvl === levels - 1) {
      const matPluv = material("Tubería PVC sanitario");
      const matReb = material("Acero estructural A36");
      flatRoofDrainage(W, D).forEach((dr, k) => {
        // sumidero: rejilla a ras de la losa
        const sum = solidBox(dr.x, dr.y, fft + slabT - 0.03, 0.26, 0.26, 0.07, "x");
        styled(sum, "Metal electrodoméstico");
        const sumP = id();
        lines.push(`#${sumP}= IFCPIPEFITTING('${guid(`RDS${k}${lvl}`)}',#${owner},'Sumidero de cubierta Ø4" — pendiente 2% hacia aquí',$,$,#${slabPl},#${shapeRep(sum, `RDS${k}${z0}`)},$,.USERDEFINED.,'SUMIDERO');`);
        relAssoc(sumP, matPluv, `RDSM${k}${lvl}`);
        products.push(sumP);
        // bajante pluvial Ø4": baja pegada al muro desde la losa hasta la red en el suelo
        const drop = fft + slabT + z0 + 0.40;
        const baj = solidBox(dr.bajante.x, dr.bajante.y, -z0 - 0.40, 0.10, 0.10, drop, "x");
        styled(baj, "Tubería PVC sanitario");
        const bajP = id();
        lines.push(`#${bajP}= IFCPIPESEGMENT('${guid(`RDB${k}${lvl}`)}',#${owner},'Bajante aguas lluvias Ø4" — a red pluvial en el suelo',$,$,#${slabPl},#${shapeRep(baj, `RDB${k}${z0}`)},$,.USERDEFINED.,'PVC');`);
        relAssoc(bajP, matPluv, `RDBM${k}${lvl}`);
        products.push(bajP);
        if (isFlatTerrace) {
          // rella de rebalse 20×10 atravesando el antepecho, sobre el sumidero
          const ry = dr.rella.side === "sur" ? -vol + 0.08 : D + vol - 0.08;
          const rel = solidBox(dr.x, ry, fft + slabT + 0.08, 0.20, 0.20, 0.10, "x");
          styled(rel, "Acero estructural A36");
          const relP = id();
          lines.push(`#${relP}= IFCPIPEFITTING('${guid(`RDR${k}${lvl}`)}',#${owner},'Rella de rebalse 20×10 cm — rebalse si el sumidero se tapa',$,$,#${slabPl},#${shapeRep(rel, `RDR${k}${z0}`)},$,.USERDEFINED.,'RELLA');`);
          relAssoc(relP, matReb, `RDRM${k}${lvl}`);
          products.push(relP);
        }
      });
    }
    if (isFlatTerrace) {
      // Baranda modernista en vidrio templado (h=1.00m) en fachada frontal + antepechos perimetrales en terraza plana
      const tRail = solidBox(W / 2, -vol + 0.05, fft + slabT, W + 2 * vol - 0.1, 0.04, 1.0, "x");
      styled(tRail, MATERIALS.vidrio);
      const tRailPrd = shapeRep(tRail, `TRL${z0}`);
      const tRailP = id();
      lines.push(`#${tRailP}= IFCPLATE('${guid(`TRL${lvl}`)}',#${owner},'Baranda terraza plana vidrio templado h=1.00m',$,$,#${slabPl},#${tRailPrd},$,.CURTAIN_PANEL.);`);
      products.push(tRailP);
      // Antepechos laterales y posterior (h=0.95m) cerrando la terraza transitable con seguridad
      for (const [tag, px, py, pw, pd] of [
        ["N", W / 2, D + vol - 0.08, W + 2 * vol, 0.15],
        ["W", -vol + 0.08, D / 2, 0.15, D + 2 * vol],
        ["E", W + vol - 0.08, D / 2, 0.15, D + 2 * vol],
      ] as Array<[string, number, number, number, number]>) {
        const par = solidBox(px, py, fft + slabT, pw, pd, 0.95, "x");
        styled(par, MATERIALS.concreto);
        const parP = id();
        lines.push(`#${parP}= IFCWALLSTANDARDCASE('${guid(`PAR${tag}${lvl}`)}',#${owner},'Antepecho terraza plana ${tag} h=0.95m',$,$,#${slabPl},#${shapeRep(par, `PAR${tag}${z0}`)},$,.STANDARD.);`);
        products.push(parP);
      }
      // Balcón voladizo P2 REAL (1.00 m) con vigas en voladizo + acero negativo + baranda vidrio 3 lados
      // Solo si hay puerta al exterior en ese muro (balconySpot): balcón sin acceso no se dibuja
      const balSpot = balconySpot(plan);
      if (balSpot) {
        const balW = Math.min(3.2, W * 0.45);
        const balX = Math.min(W - balW / 2 - 0.1, Math.max(balW / 2 + 0.1, balSpot.x));
        const balD = 1.0;
        const balS = solidBox(balX, -balD / 2, 0.0, balW, balD, 0.14, "x");
        styled(balS, MATERIALS.concreto);
        const balP = id();
        lines.push(`#${balP}= IFCSLAB('${guid(`BALF${lvl}`)}',#${owner},'Losa balcón voladizo P2 (${f(balW)}×${f(balD)} m · NSR-10 E.4.4)',$,$,#${slabPl},#${shapeRep(balS, `BALF${z0}`)},$,.FLOOR.);`);
        products.push(balP);
        for (const side of [-1, 1]) {
          const bx = balX + side * (balW / 2 - 0.12);
          const cb = solidBox(bx, -balD / 2, -0.11, 0.20, balD, 0.25, "x");
          styled(cb, MATERIALS.concreto);
          const cbId = id();
          lines.push(`#${cbId}= IFCBEAM('${guid(`BVF${side}${lvl}`)}',#${owner},'Viga voladizo balcón 20×25 cm (NSR-10 E.4.4)',$,$,#${slabPl},#${shapeRep(cb, `BVF${side}${z0}`)},$,.BEAM.);`);
          products.push(cbId);
          for (const dx of [-0.05, 0.05]) {
            const bar = solidBox(bx + dx, 0.25, 0.09, 0.016, balD + 1.50, 0.016, "x");
            styled(bar, MATERIALS.acero);
            const barId = id();
            lines.push(`#${barId}= IFCREINFORCINGBAR('${guid(`BRF${side}${dx}${lvl}`)}',#${owner},'Acero negativo voladizo Ø1/2" L=${f(balD + 1.5)}m (NSR-10)',$,$,#${slabPl},#${shapeRep(bar, `BRF${side}${dx}${z0}`)},'$',0.0128,$,${f(balD + 1.5)},.MAIN.,$);`);
            products.push(barId);
          }
        }
        const balG = solidBox(balX, -balD + 0.04, 0.14, balW, 0.04, 1.05, "x");
        styled(balG, MATERIALS.vidrio);
        const balGP = id();
        lines.push(`#${balGP}= IFCPLATE('${guid(`BARF${lvl}`)}',#${owner},'Baranda balcón vidrio templado h=1.05m',$,$,#${slabPl},#${shapeRep(balG, `BARF${z0}`)},$,.CURTAIN_PANEL.);`);
        products.push(balGP);
        for (const side of [-1, 1]) {
          const rx = balX + side * (balW / 2 - 0.02);
          const rs = solidBox(rx, -balD / 2, 0.14, 0.04, balD, 1.05, "x");
          styled(rs, MATERIALS.vidrio);
          const rsId = id();
          lines.push(`#${rsId}= IFCPLATE('${guid(`BARFS${side}${lvl}`)}',#${owner},'Baranda lateral balcón vidrio templado h=1.05m',$,$,#${slabPl},#${shapeRep(rs, `BARFS${side}${z0}`)},$,.CURTAIN_PANEL.);`);
          products.push(rsId);
        }
      }
    }
    const slab = id();
    lines.push(`#${slab}= IFCSLAB('${guid(`SL${lvl}`)}',#${owner},'Losa N${lvl + 1} — ${slabT === 0.1 ? "ligera e=10cm" : "concreto e=12cm"}',$,$,#${slabPl},#${slabPrd},$,.FLOOR.);`);
    relAssoc(slab, material(slabT === 0.1 ? "Losa ligera steel deck" : MATERIALS.losa), `SLM${lvl}`);
    const slabVol = W * D * slabT;
    pset(slab, "Pset_ObraHub_5D6D", [["Fase", "Estructura"], ["Codigo", "S-LOSA"], ["CO2e_kg", Math.round(slabVol * CO2_CONCRETO + slabVol * 100 * CO2_ACERO)], ["Fuente_CO2", "EPD LATAM · acero 100 kg/m3"]], `P5SL:${lvl}`);
    qto(slab, [["A", "Área losa", W * D], ["V", "Concreto m3", slabVol], ["W", "Acero kg", slabVol * 100]], `Q5SL:${lvl}`);
    products.push(slab);
    // 🔩 MALLA de la losa: electrosoldada Ø4 mm @0.15 m en DOS capas (recubrimiento
    // 2 cm) en maciza e=12 cm; una capa en la losa ligera e=10 cm. Las barras de
    // un sentido pasan por el extremo de las del otro: ahí van soldadas (nada suelto). Antes la losa
    // llegaba sin acero y en Armadura no se veía nada de entrepiso ni cubierta.
    {
      const sm = 0.15, smR = 0.002, inset = 0.05, cover = 0.02;
      const capas = slabT >= 0.12 ? [fft + cover, fft + slabT - cover - smR * 2] : [fft + cover];
      const tag = isFlatTerrace ? "cubierta" : "losa";
      // la retícula: nX filas y nY columnas; cada barra termina en la última transversal
      const nX = Math.floor((D - 2 * inset) / sm + 1e-6), nY = Math.floor((W - 2 * inset) / sm + 1e-6);
      capas.forEach((z, k) => {
        const capa = capas.length > 1 ? (k === 0 ? " inferior" : " superior") : " inferior";
        for (let k = 0; k <= nX; k++) rebar(inset, inset + k * sm, z, "x", nY * sm, `Malla ${tag}${capa} Ø4mm@0.15 X y=${f(inset + k * sm)} N${lvl + 1}`, smR);
        for (let k = 0; k <= nY; k++) rebar(inset + k * sm, inset, z, "y", nX * sm, `Malla ${tag}${capa} Ø4mm@0.15 Y x=${f(inset + k * sm)} N${lvl + 1}`, smR);
      });
    }
    }

    // ── ESCALERAS EN CONCRETO + DESCANSO + ARMADURA (NSR-10 K.3.8.3) ───────
    // Solo en niveles inferiores (lvl < levels - 1): Tramo 1 → Descanso
    // intermedio en fft/2 (IFCSLAB .LANDING.) → Tramo 2, con acero completo.
    for (const sr of lvl < levels - 1 ? plan.rooms.filter((r) => r.level === lvl && r.type === "escalera") : []) {
      const alongY = sr.depth >= sr.width;
      const runLen = Math.max(1.2, (alongY ? sr.depth : sr.width) - 0.12);
      const stairW = Math.max(0.9, (alongY ? sr.width : sr.depth) - 0.12);
      const nSteps = Math.max(10, Math.min(18, Math.round(fft / 0.175)));
      const half = Math.floor(nSteps / 2);
      const riser = fft / nSteps;
      const landingLen = Math.max(0.75, Math.min(1.05, runLen * 0.28));
      const tread = (runLen - landingLen) / nSteps;
      const waist = 0.15;
      const x0 = sr.x + 0.06, y0 = sr.y + 0.06;

      // Tramo 1 (0 .. half-1)
      for (let i = 0; i < half; i++) {
        const zBot = Math.max(0, i * riser - waist);
        const zTop = (i + 1) * riser;
        const pos = (i + 0.5) * tread;
        const sx = alongY ? x0 + stairW / 2 : x0 + pos;
        const sy = alongY ? y0 + pos : y0 + stairW / 2;
        const sw = alongY ? stairW : tread;
        const sd = alongY ? tread : stairW;
        part(solidBox(sx, sy, zBot, sw, sd, zTop - zBot, "x"), "IFCSTAIRFLIGHT", `Escalera T1 N${lvl + 1} peldaño ${i + 1}/${nSteps}`, MATERIALS.concreto, `$,1,1,${f(riser)},${f(tread)},.STRAIGHT.`);
      }
      // Descanso intermedio (NSR-10 K.3.8.3) en z = half * riser
      const midZ = half * riser;
      const landStart = half * tread;
      const lx = alongY ? x0 + stairW / 2 : x0 + landStart + landingLen / 2;
      const ly = alongY ? y0 + landStart + landingLen / 2 : y0 + stairW / 2;
      const lw = alongY ? stairW : landingLen;
      const ld = alongY ? landingLen : stairW;
      part(solidBox(lx, ly, midZ - waist, lw, ld, waist, "x"), "IFCSLAB", `Descanso escalera N${lvl + 1} z=${f(midZ)}`, MATERIALS.concreto, "$,.LANDING.");

      // Tramo 2 (half .. nSteps-1)
      for (let i = half; i < nSteps; i++) {
        const zBot = Math.max(0, i * riser - waist);
        const zTop = (i + 1) * riser;
        const pos = landingLen + (i + 0.5) * tread;
        const sx = alongY ? x0 + stairW / 2 : x0 + pos;
        const sy = alongY ? y0 + pos : y0 + stairW / 2;
        const sw = alongY ? stairW : tread;
        const sd = alongY ? tread : stairW;
        part(solidBox(sx, sy, zBot, sw, sd, zTop - zBot, "x"), "IFCSTAIRFLIGHT", `Escalera T2 N${lvl + 1} peldaño ${i + 1}/${nSteps}`, MATERIALS.concreto, `$,1,1,${f(riser)},${f(tread)},.STRAIGHT.`);
      }

      // Armadura escalera: 4Ø1/2" longitudinales en Tramo 1, Descanso y Tramo 2 + Ø3/8" transversales
      const cover = 0.05;
      const nLong = 4;
      for (let k = 0; k < nLong; k++) {
        const frac = k / (nLong - 1);
        const off = cover + frac * (stairW - 2 * cover);
        const pt = (alongPos: number): [number, number] => (alongY ? [x0 + off, y0 + alongPos] : [x0 + alongPos, y0 + off]);
        const [a1x, a1y] = pt(cover);
        const [a2x, a2y] = pt(landStart);
        const [b1x, b1y] = pt(landStart + landingLen);
        const [b2x, b2y] = pt(runLen - cover);
        part(memberDiag(profileC(`STB1${lvl}`, 0.0127), a1x, a1y, 0.06, a2x, a2y, midZ - 0.06, `STBL1:${lvl}:${sr.name}:${k}`), "IFCREINFORCINGBAR", `Ø1/2" Escalera T1 ${k + 1} N${lvl + 1}`, MATERIALS.acero, `$,$,${f(0.0127)},$,${f(Math.hypot(landStart, midZ))},.MAIN.,$`);
        rebar(a2x, a2y, midZ - 0.06, alongY ? "y" : "x", landingLen, `Ø1/2" Descanso long ${k + 1} N${lvl + 1}`, 0.0064);
        part(memberDiag(profileC(`STB2${lvl}`, 0.0127), b1x, b1y, midZ - 0.06, b2x, b2y, fft - 0.08, `STBL2:${lvl}:${sr.name}:${k}`), "IFCREINFORCINGBAR", `Ø1/2" Escalera T2 ${k + 1} N${lvl + 1}`, MATERIALS.acero, `$,$,${f(0.0127)},$,${f(Math.hypot(runLen - landStart - landingLen, fft - midZ))},.MAIN.,$`);
      }
      // Acero transversal en descanso
      for (let d = 0.15; d < landingLen - 0.1; d += 0.20) {
        if (alongY) rebar(x0 + cover, y0 + landStart + d, midZ - 0.05, "x", stairW - 2 * cover, `Ø3/8" Descanso transv ${f(d)} N${lvl + 1}`, 0.0048);
        else rebar(x0 + landStart + d, y0 + cover, midZ - 0.05, "y", stairW - 2 * cover, `Ø3/8" Descanso transv ${f(d)} N${lvl + 1}`, 0.0048);
      }
    }

    // Placa de piso nivel 0.
    if (lvl === 0 && FOUND) {
      const fs = solidBox(W / 2, D / 2, -0.1, W, D, 0.1, "x");
      styled(fs, MATERIALS.concreto);
      const fp = shapeRep(fs, "FS0");
      const fpl = ent("FSPL0", (n) => `#${n}= IFCLOCALPLACEMENT(#${storeyPlace},#${axisZ});`);
      const contrapiso = id();
      lines.push(`#${contrapiso}= IFCSLAB('${guid("FS")}',#${owner},'Placa de contrapiso e=10cm',$,$,#${fpl},#${fp},$,.FLOOR.);`);
      relAssoc(contrapiso, material(MATERIALS.concreto), "FSM");
      products.push(contrapiso);
      // Malla electrosoldada del contrapiso (Ø4 mm @0.15 m, al centro de la placa): control de fisuración sobre el piso de preparación.
      {
        const cm = 0.15, cin = 0.05;
        const nX = Math.floor((W - 2 * cin) / cm + 1e-6), nY = Math.floor((D - 2 * cin) / cm + 1e-6);
        for (let k = 0; k <= nY; k++) rebar(cin, cin + k * cm, -0.05, "x", nX * cm, `Malla contrapiso Ø4mm@0.15 X y=${f(cin + k * cm)}`, 0.002);
        for (let k = 0; k <= nX; k++) rebar(cin + k * cm, cin, -0.05, "y", nY * cm, `Malla contrapiso Ø4mm@0.15 Y x=${f(cin + k * cm)}`, 0.002);
      }

      // Cimentación: UNA zapata + pedestal bajo CADA columna del SSOT (16/16).
      for (const [x, y] of nodes) {
          // CIMENTACIÓN con su EXCAVACIÓN a la vista (NSR-10 E.3.3 — la
          // profundidad de desplante mínima 1.50 m y el PEDAZO de terreno
          // removido se MODELAN: Df clara, zapata sobre suelo firme y
          // pedestal hasta el NPT. Antes la zapata flotaba sin contexto.
          const DF = 1.50; // m — desplante mínimo (E.3.3; hasta suelo firme)
          const s2 = solidBox(x, y, -DF, CONCRETE.footing.pad, CONCRETE.footing.pad, CONCRETE.footing.thickness, "x");
          styled(s2, MATERIALS.concreto);
          const p2 = shapeRep(s2, `FT${x},${y}`);
          const pl2 = ent(`FTPL:${x},${y}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${storeyPlace},#${axisZ});`);
          const ft = id();
          lines.push(`#${ft}= IFCFOOTING('${guid(`FT${x},${y}`)}',#${owner},'Zapata aislada (${f(x)},${f(y)}) 1.10×1.10×0.30 — desplante Df=1.50 (NSR-10 E.3.3)',$,$,#${pl2},#${p2},$,.PAD_FOOTING.);`);
          relAssoc(ft, material(MATERIALS.concreto), `FTM${x},${y}`);
          products.push(ft);
          // Pedestal 0.30: de la zapata al NPT (la transición que se ve).
          const ped = solidBox(x, y, -DF + CONCRETE.footing.thickness, 0.30, 0.30, DF - CONCRETE.footing.thickness, "x");
          styled(ped, MATERIALS.concreto);
          const pedP = id();
          lines.push(`#${pedP}= IFCCOLUMN('${guid(`PD${x},${y}`)}',#${owner},'Pedestal (${f(x)},${f(y)}) 0.30×0.30 — zapata a NPT',$,$,#${pl2},#${shapeRep(ped, `PD${x},${y}`)},$,.COLUMN.);`);
          relAssoc(pedP, material(MATERIALS.concreto), `PDM${x},${y}`);
          products.push(pedP);
          // EXCAVACIÓN: el volumen de tierra removido (zapata + 0.30 de
          // trabajo por lado, Df completa) — semitransparente, se LEE.
          // IFCELEMENT es abstracto en IFC4 → IFCBUILDINGELEMENTPROXY.
          const ex = solidBox(x, y, -DF, CONCRETE.footing.pad + 0.60, CONCRETE.footing.pad + 0.60, DF, "x");
          styled(ex, "Excavación en tierra (Df 1.50)");
          const exP = id();
          lines.push(`#${exP}= IFCBUILDINGELEMENTPROXY('${guid(`EX${x},${y}`)}',#${owner},'Excavación Z(${f(x)},${f(y)}) 1.70×1.70 Df=1.50 — NSR-10 E.3.3 (mín. hasta suelo firme)',$,$,#${pl2},#${shapeRep(ex, `EX${x},${y}`)},$,.USERDEFINED.);`);
          relAssoc(exP, material("Excavación en tierra (Df 1.50)"), `EXM${x},${y}`);
          products.push(exP);
      }

      // ══ VIGAS DE CIMENTACIÓN + SOBRECIMIENTO — NSR-10 E.2.2.1 / E.2.2.4 ════
      // Antes las zapatas quedaban SUELTAS (sin anillo de amarre inferior).
      // Anillo cerrado bajo los muros perimetrales + tramos interiores entre
      // columnas, apoyado sobre los pedestales. Valores de la Tabla E.2.2-1:
      //   1 piso  : 250×200 mm · 4 No.3 · estribos No.2 @200
      //   2 pisos : 250×300 mm · 4 No.4 · estribos No.2 @200
      // E.2.2.4: fondo de viga a ≥ 500 mm bajo NPT; sobrecimiento sobresale ≥ 80 mm.
      if (lvl === 0) {
        const fdn = levels >= 2 ? FDN_BEAM_MIN[2] : FDN_BEAM_MIN[1];
        const bw = fdn.width, bh = fdn.height;
        const beamBottom = -0.50;                       // E.2.2.4 (mínimo legal)
        const beamTop = beamBottom + bh;
        const sobTop = 0.08;                            // sobrecimiento: sobresale 80 mm
        const barD = fdn.longDia === 4 ? 0.0064 : 0.0048; // Ø1/2" (No.4) o Ø3/8" (No.3)
        const stD = 0.0032;                              // Ø1/4" (No.2)
        const cv = 0.05;                                 // recubrimiento
        const fdnMat = material(MATERIALS.concreto);
        // tramos del anillo: perímetro exterior + ejes de columnas interiores
        const segs: Array<{ x1: number; y1: number; x2: number; y2: number; horiz: boolean; len: number }> = [];
        const addSeg = (x1: number, y1: number, x2: number, y2: number) => {
          const len = Math.hypot(x2 - x1, y2 - y1);
          if (len > 0.3) segs.push({ x1, y1, x2, y2, horiz: Math.abs(y2 - y1) < 0.01, len });
        };
        const xs = [...new Set(nodes.map(([x]) => x))].sort((a, b) => a - b);
        const ys = [...new Set(nodes.map(([, y]) => y))].sort((a, b) => a - b);
        // perímetro (anillo cerrado)
        for (let i = 1; i < xs.length; i++) { addSeg(xs[i - 1], ys[0], xs[i], ys[0]); addSeg(xs[i - 1], ys[ys.length - 1], xs[i], ys[ys.length - 1]); }
        for (let i = 1; i < ys.length; i++) { addSeg(xs[0], ys[i - 1], xs[0], ys[i]); addSeg(xs[xs.length - 1], ys[i - 1], xs[xs.length - 1], ys[i]); }
        // ejes interiores entre columnas
        for (const xi of xs.slice(1, -1)) for (let i = 1; i < ys.length; i++) addSeg(xi, ys[i - 1], xi, ys[i]);
        for (const yi of ys.slice(1, -1)) for (let i = 1; i < xs.length; i++) addSeg(xs[i - 1], yi, xs[i], yi);
        segs.forEach((sg, si) => {
          const cx = (sg.x1 + sg.x2) / 2, cy = (sg.y1 + sg.y2) / 2;
          const w = sg.horiz ? sg.len : bw, d = sg.horiz ? bw : sg.len;
          // VIGA de cimentación
          const bs = solidBox(cx, cy, beamBottom, w, d, bh, sg.horiz ? "x" : "y");
          styled(bs, MATERIALS.concreto);
          const bPrd = shapeRep(bs, `FDB${si}`);
          const bPl = ent(`FDBPL${si}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${storeyPlace},#${axisZ});`);
          const bp = id();
          lines.push(`#${bp}= IFCBEAM('${guid(`FDB${si}`)}',#${owner},'${esc(`Viga de cimentación ${sg.horiz ? "eje X" : "eje Y"} ${si + 1}/${segs.length} — ${Math.round(bw * 1000)}×${Math.round(bh * 1000)} mm · 4 No.${fdn.longDia} · estribos No.2 @200 (NSR-10 E.2.2.1)`)}',$,$,#${bPl},#${bPrd},$,.BEAM.);`);
          relAssoc(bp, fdnMat, `FDBM${si}`);
          qto(bp, [["L", "Longitud", sg.len], ["V", "Concreto m3", sg.len * bw * bh]], `QFDB${si}`);
          products.push(bp);
          // SOBRECIMIENTO (concreto) sobre la viga hasta +80 mm sobre NPT
          const sw = sg.horiz ? sg.len : Math.min(bw, 0.15), sd = sg.horiz ? Math.min(bw, 0.15) : sg.len;
          const ss = solidBox(cx, cy, beamTop, sw, sd, sobTop - beamTop, sg.horiz ? "x" : "y");
          styled(ss, MATERIALS.concreto);
          const sPrd = shapeRep(ss, `SBC${si}`);
          const sPl = ent(`SBCPL${si}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${storeyPlace},#${axisZ});`);
          const sp = id();
          lines.push(`#${sp}= IFCWALL('${guid(`SBC${si}`)}',#${owner},'${esc(`Sobrecimiento ${si + 1}/${segs.length} — concreto sobre viga de cimentación, sobresale 80 mm (NSR-10 E.2.2.4)`)}',$,$,#${sPl},#${sPrd},$,.SOLIDWALL.);`);
          relAssoc(sp, fdnMat, `SBCM${si}`);
          products.push(sp);
          // ARMADURA: 4 No.3/No.4 (sup+inf) + estribos No.2 @200 mm en toda la longitud
          // Barra pegada por DENTRO del fleje (antes iban en el mismo eje)
          const off = bw / 2 - cv - stD - barD;
          const zLo = beamBottom + cv + stD + barD, zHi = beamTop - cv - stD - barD;
          // Las barras ATRAVIESAN los nudos (hasta el eje de la barra lejana de la
          // viga perpendicular): en cada columna se cruzan y se tocan.
          const along = (z: number, o: number, name: string) =>
            sg.horiz ? rebar(sg.x1 - off, cy + o, z, "x", sg.len + 2 * off, name, barD) : rebar(cx + o, sg.y1 - off, z, "y", sg.len + 2 * off, name, barD);
          for (const [z, tag] of [[zLo, "Inf"], [zHi, "Sup"]] as Array<[number, string]>) {
            along(z, -off, `Ø${fdn.longDia === 4 ? "1/2" : "3/8"}" Viga cimentación ${tag} A ${si + 1} (NSR-10 E.2.2.1)`);
            along(z, off, `Ø${fdn.longDia === 4 ? "1/2" : "3/8"}" Viga cimentación ${tag} B ${si + 1} (NSR-10 E.2.2.1)`);
          }
          // Estribos CERRADOS con ganchos a 135° cada 200 mm (No.2)
          const zMid = (zLo + zHi) / 2, hu = bw / 2 - cv - stD, hv = (zHi - zLo) / 2 + stD + barD;
          for (let st = 0.08; st < sg.len - 0.04; st += fdn.stirrupSpacing) {
            const map: Map3 = sg.horiz ? (u, v, w) => [sg.x1 + st + w, cy + u, zMid + v] : (u, v, w) => [cx + u, sg.y1 + st + w, zMid + v];
            stirrup(map, hu, hv, `Fleje No.2 Viga cimentación ${si + 1} s=${f(st)}`, 0, stD);
          }
        });
      }
    }

    // Puertas (hoja de madera en el vano) y ventanas (vidrio). Se hospedan
    // en su IFCOPENINGELEMENT cuando existe (RelFillsElement — patrón
    // buildingSMART); el ancho viene del PLAN (no hardcodeado).
    const fillOpening = (kind: "door" | "window", along: "x" | "y", at: number, w: number, sill: number, el: number, tag: string) => {
      const hit = openingRegistry.find((o) => o.kind === kind && o.along === along && Math.abs(o.at - at) < 0.05 && Math.abs(o.w - w) < 0.02 && Math.abs(o.sill - sill) < 0.02);
      if (!hit) return;
      ent(`RF:${tag}`, (n) => `#${n}= IFCRELFILLSELEMENT('${guid(`RF${tag}`)}',#${owner},$,$,#${hit.op},#${el});`);
    };
    // Puertas YA snapeadas (doorsN): hoja y opening comparten coordenadas.
    for (const d of doorsN.filter((x) => x.level === lvl)) {
      const alongD = d.axis === "y";
      // Altura total piso→cara inferior de viga de amarre (hoja 2.10m + montante fijo superior sin dintel)
      const doorH = Math.max(2.1, fft - 0.25);
      const montanteH = Math.max(0, doorH - 2.1);
      const s3 = solidBox(d.x, d.y, 0, alongD ? 0.06 : Math.max(d.width - 0.04, 0.3), alongD ? Math.max(d.width - 0.04, 0.3) : 0.06, doorH, "x");
      styled(s3, MATERIALS.hojaPuerta);
      const pr3 = shapeRep(s3, `DR${d.x},${d.y},${z0}`);
      const host3 = openingRegistry.find((o) => o.kind === "door" && o.along === (alongD ? "y" : "x") && Math.abs(o.at - (alongD ? d.y : d.x)) < 0.05 && Math.abs(o.w - d.width) < 0.02);
      const pl3 = ent(`DRPL:${d.x},${d.y},${z0}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${host3 ? host3.openingPl : storeyPlace},#${axisZ});`);
      const dr = id();
      const doorDesc = montanteH > 0.05 ? `hoja 2.10m + montante ${f(montanteH)}m hasta viga` : `h=${f(doorH)}m`;
      lines.push(`#${dr}= IFCDOOR('${guid(`DR${d.x},${d.y},${lvl}`)}',#${owner},'Puerta ${esc(d.from)}→${esc(d.to)} ${f(d.width)}×${f(doorH)}m (${doorDesc})',$,$,#${pl3},#${pr3},$,${f(doorH)},${f(d.width)},.DOOR.,.SINGLE_SWING_LEFT.,$);`);
      relAssoc(dr, material(MATERIALS.hojaPuerta), `DRM${d.x},${d.y},${lvl}`);
      qto(dr, [["L", "Ancho", d.width], ["L", "Alto total (con montante)", doorH], ["A", "Área vano", d.width * doorH]], `Q5DR:${d.x},${d.y},${lvl}`);
      fillOpening("door", alongD ? "y" : "x", alongD ? d.y : d.x, d.width, 0, dr, `DR${d.x},${d.y},${z0}`);
      products.push(dr);
    }
    // Ventanas YA normalizadas (winN): muro por cara + clamp a lo largo.
    // winN guarda en w.x la coordenada a lo largo del muro y en sill el
    // antepecho sano — hoja y opening comparten coordenadas.
    for (const w of winN.filter((x) => x.level === lvl)) {
      const room = plan.rooms.find((r) => r.level === lvl && keyOf(r.name) === keyOf(w.room));
      if (!room) continue;
      const along = w.wall === "norte" || w.wall === "sur" ? "x" : "y";
      const y2 = along === "x" ? (w.wall === "norte" ? room.y + room.depth : room.y) : w.x;
      const x2 = along === "x" ? w.x : (w.wall === "este" ? room.x + room.width : room.x);
      const s4 = solidBox(x2, y2, w.sill, along === "x" ? w.width : 0.06, along === "x" ? 0.06 : w.width, w.height, along);
      styled(s4, MATERIALS.vidrio);
      const pr4 = shapeRep(s4, `WN${x2},${y2},${z0}`);
      const host4 = openingRegistry.find((o) => o.kind === "window" && o.along === along && Math.abs(o.at - w.x) < 0.05 && Math.abs(o.sill - w.sill) < 0.02);
      const pl4 = ent(`WNPL:${x2},${y2},${z0}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${host4 ? host4.openingPl : storeyPlace},#${axisZ});`);
      const wn = id();
      lines.push(`#${wn}= IFCWINDOW('${guid(`WN${x2},${y2},${lvl}`)}',#${owner},'Ventana ${esc(w.room)} ${esc(w.wall)} ${f(w.width)}m vidrio 6mm',$,$,#${pl4},#${pr4},$,${f(w.height)},${f(w.width)},.WINDOW.,.SINGLE_PANEL.,$);`);
      relAssoc(wn, material(MATERIALS.vidrio), `WNM${x2},${y2},${lvl}`);
      qto(wn, [["L", "Ancho", w.width], ["L", "Alto", w.height], ["A", "Área vano", w.width * w.height]], `Q5WN:${x2},${y2},${lvl}`);
      fillOpening("window", along, w.x, w.width, w.sill, wn, `WN${x2},${y2},${z0}`);
      products.push(wn);
    }

    // Instalaciones — CLASES IFC de distribución reales (no proxies
    // genéricos): seleccionables en el visor con su nombre y tipadas para
    // coordinación MEP (RETIE/RAS).
    const MEP_CLASS: Record<string, { entity: string; pre: string }> = {
      tablero: { entity: "IFCELECTRICDISTRIBUTIONBOARD", pre: ".DISTRIBUTIONBOARD." },
      iluminacion: { entity: "IFCLIGHTFIXTURE", pre: ".POINTSOURCE." },
      sanitario: { entity: "IFCSANITARYTERMINAL", pre: ".TOILETPAN." },
      lavamanos: { entity: "IFCSANITARYTERMINAL", pre: ".WASHHANDBASIN." },
      ducha: { entity: "IFCSANITARYTERMINAL", pre: ".SHOWER." },
      lavaplatos: { entity: "IFCSANITARYTERMINAL", pre: "$" },
      lavadero: { entity: "IFCSANITARYTERMINAL", pre: "$" },
      calentador: { entity: "IFCFLOWSTORAGEDEVICE", pre: ".HEATER." },
    };
    const mep = (x: number, y: number, z: number, w: number, d: number, h: number, name: string, mat: number, tag: string, kind: string, along: "x" | "y" = "x") => {
      const s5 = solidBox(x, y, z, w, d, h, along);
      // Look MEP a la vista: sanitarios = porcelana, equipos = metal, y los
      // puntos de red VIVOS (ámbar RETIE / azul RAS) con emisión suave.
      const MEP_LOOK: Record<string, string> = {
        sanitario: "Porcelana sanitaria", lavamanos: "Porcelana sanitaria",
        ducha: "Porcelana sanitaria", lavaplatos: "Porcelana sanitaria",
        lavadero: "Metal electrodoméstico", calentador: "Metal electrodoméstico",
      };
      styled(s5, MEP_LOOK[kind] ?? (name.includes("ELÉCTRICO") ? "MEP eléctrico" : "MEP hidrosanitario"));
      const pr5 = shapeRep(s5, tag);
      const pl5 = ent(`PXPL:${tag}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${storeyPlace},#${axisZ});`);
      const px = id();
      const cls = MEP_CLASS[kind] ?? { entity: "IFCDISTRIBUTIONELEMENT", pre: "" };
      // IFCDISTRIBUTIONELEMENT no tiene PredefinedType (8 atributos) — los
      // terminales sí; se emite sólo si la clase lo define.
      lines.push(`#${px}= ${cls.entity}('${guid(tag)}',#${owner},'${esc(name)}',$,$,#${pl5},#${pr5},$${cls.pre ? `,${cls.pre}` : ""});`);
      relAssoc(px, mat, `PXM${tag}`);
      products.push(px);
    };

    const copMat = material(MATERIALS.cobre);
    const pvcMat = material(MATERIALS.griferia);
    for (const p of plan.electrical?.points ?? []) {
      if (p.level !== lvl) continue;
      const b = MEP_BLOCKS[p.kind] ?? MEP_BLOCKS.tomacorriente;
      mep(p.x, p.y, b.z < 0 ? fft + b.z : b.z, b.w, b.d, b.h, `[ELÉCTRICO] ${b.kind} — ${p.room} (RETIE)`, copMat, `EL${p.x},${p.y},${lvl},${p.kind}`, p.kind);
    }
    for (const p of plan.hydro?.points ?? []) {
      if (p.level !== lvl) continue;
      const b = MEP_BLOCKS[p.kind] ?? MEP_BLOCKS.punto_hidraulico;
      mep(p.x, p.y, b.z, b.w, b.d, b.h, `[HIDROSANITARIO] ${b.kind} — ${p.room} (RAS)`, pvcMat, `HY${p.x},${p.y},${lvl},${p.kind}`, p.kind);
    }

    // ── 🚰 RED HIDROSANITARIA (RAS): tuberías, acoples y registro ──────────
    // Antes había aparatos sueltos sin NINGÚN tubo. La red viene del motor
    // determinístico (lib/design/plumbing.ts) y aquí sólo se emite a IFC con
    // clases MEP reales: IFCPIPESEGMENT (tubo) · IFCPIPEFITTING (acople) ·
    // IFCPIPEFITTING .USERDEFINED 'REGISTRO' (caja de inspección RAS Título J).
    // Las redes traen z ABSOLUTO desde el NPT, pero los productos se cuelgan
    // de la colocación del piso (que ya sube z0): sin restarle z0, en las
    // casas de dos pisos quedaban por encima del techo.
    const rel = (p: [number, number, number]): [number, number, number] => [p[0], p[1], p[2] - z0];
    const net = buildPlumbingNetwork(plan, lvl);
    if (net.stats.pipes > 0) {
      const matPresion = material("Tubería PVC presión");
      const matSanitario = material("Tubería PVC sanitario");
      const matAcp = material("Acople PVC");
      const pipeProfile = (dia: number) => profileC(`TUB${Math.round(dia * 1000)}`, dia);
      const emitPipe = (q: Pipe) => {
        const [x1, y1, z1] = rel(q.from), [x2, y2, z2] = rel(q.to);
        const solid = memberDiag(pipeProfile(q.dia), x1, y1, z1, x2, y2, z2, `TUB:${q.id}:${lvl}`);
        styled(solid, q.kind === "alimentacion" ? "Tubería PVC presión" : "Tubería PVC sanitario");
        const prd = shapeRep(solid, `TUBR:${q.id}:${lvl}`);
        const pl = ent(`TUBPL:${q.id}:${lvl}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${storeyPlace},#${axisZ});`);
        const prod = id();
        const label =
          q.kind === "alimentacion" ? "Alimentación agua potable"
          : q.kind === "desague" ? "Desagüe sanitario"
          : "Ventilación sanitaria";
        lines.push(`#${prod}= IFCPIPESEGMENT('${guid(`TUB${q.id}${lvl}`)}',#${owner},'${esc(`${label} Ø${Math.round(q.dia * 1000)}mm ${q.fixture ? `— ${q.fixture}` : ""}`)}',$,$,#${pl},#${prd},$,.USERDEFINED.,'PVC');`);
        relAssoc(prod, q.kind === "alimentacion" ? matPresion : matSanitario, `TUBM${q.id}${lvl}`);
        qto(prod, [["L", "Longitud", Math.hypot(x2 - x1, y2 - y1, z2 - z1)]], `QTUB${q.id}${lvl}`);
        products.push(prod);
      };
      const emitFitting = (ft: Fitting) => {
        const [x, y, z] = rel(ft.at);
        const s = Math.max(ft.dia * 1.6, 0.03);
        const solid = ft.kind === "registro"
          ? solidBox(x, y, z - 0.20, 0.70, 0.70, 0.60, "x")   // caja de inspección Ø0.70 (RAS Título J)
          : ft.kind === "vaa"
            ? solidBox(x, y, z - 0.08, 0.10, 0.10, 0.16, "x")   // válvula de admisión de aire, bajo techo
            : solidBox(x, y, z - s / 2, s, s, s, "x");          // cuerpo del acople
        styled(solid, ft.kind === "registro" ? MATERIALS.concreto : "Acople PVC");
        const prd = shapeRep(solid, `FIT:${ft.id}:${lvl}`);
        const pl = ent(`FITPL:${ft.id}:${lvl}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${storeyPlace},#${axisZ});`);
        const prod = id();
        const nm: Record<string, string> = { codo90: "Codo 90°", tee: "Tee", collar: "Collar de derivación", sifon: "Sifón", registro: "Registro de inspección", acometida: "Acometida domiciliaria", vaa: "Válvula de admisión de aire (VAA)" };
        lines.push(`#${prod}= IFCPIPEFITTING('${guid(`FIT${ft.id}${lvl}`)}',#${owner},'${esc(`${nm[ft.kind]} Ø${Math.round(ft.dia * 1000)}mm ${ft.source === "RAS" ? "(RAS)" : ""}`)}',$,$,#${pl},#${prd},$,.USERDEFINED.,'${ft.kind.toUpperCase()}');`);
        relAssoc(prod, ft.kind === "registro" ? material(MATERIALS.concreto) : matAcp, `FITM${ft.id}${lvl}`);
        products.push(prod);
      };
      for (const q of net.pipes) emitPipe(q);
      for (const ft of net.fittings) emitFitting(ft);
    }

    // ── ⚡ RED ELÉCTRICA (RETIE): cables, conduit, tacos, tablero ───────────
    // Antes había dispositivos sueltos sin NINGÚN cable. La red viene del
    // motor determinístico (lib/design/electrical.ts). Entidades IFC4
    // verificadas contra el schema (no inventadas):
    //   IfcCableSegment .CORESEGMENT  (conductor) · IfcPipeSegment (conduit)
    //   IfcElectricDistributionBoard .CONSUMERUNIT (tablero)
    //   IfcProtectiveDevice .CIRCUITBREAKER / .EARTHLEAKAGECIRCUITBREAKER
    //   IfcJunctionBox (caja) · IfcFastener (taco)
    const enet = buildElectricalNetwork(plan, lvl);
    if (enet.stats.circuits > 0) {
      const matCond = material("Cable THHN cobre");
      const matCond2 = material("Tubería conduit PVC");
      const matTaco = material("Taco plástico");
      const matTablero = material("Tablero eléctrico metálico");
      const segment = (x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, dia: number, tag: string) =>
        memberDiag(profileC(`EL${Math.round(dia * 1000)}`, dia), x1, y1, z1, x2, y2, z2, tag);
      const emitSeg = (solid: number, name: string, entity: "IFCCABLESEGMENT" | "IFCPIPESEGMENT", pre: string, mat: number, objectType: string, tag: string, color: string) => {
        styled(solid, color);
        const prd = shapeRep(solid, `ELR:${tag}`);
        const pl = ent(`ELPL:${tag}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${storeyPlace},#${axisZ});`);
        const prod = id();
        lines.push(`#${prod}= ${entity}('${guid(`EL${tag}`)}',#${owner},'${esc(name)}',$,$,#${pl},#${prd},${objectType ? `'${objectType}'` : "$"},${pre});`);
        relAssoc(prod, mat, `ELM${tag}`);
        products.push(prod);
      };
      // 1) Tablero de distribución (centro de carga) con interruptor general bipolar
      const [px, py, pz] = rel(enet.panel.at);
      const board = solidBox(px, py, pz, 0.45, 0.12, 0.60, "x");
      styled(board, "Tablero eléctrico");
      const bPrd = shapeRep(board, `ELBD:${lvl}`);
      const bPl = ent(`ELBDPL:${lvl}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${storeyPlace},#${axisZ});`);
      const bP = id();
      lines.push(`#${bP}= IFCELECTRICDISTRIBUTIONBOARD('${guid(`ELBD${lvl}`)}',#${owner},'${esc(`Tablero de distribución — ${enet.panel.circuits} circuitos · interruptor general bipolar · diferencial ${enet.panel.diffMa} mA`)}',$,$,#${bPl},#${bPrd},$,.CONSUMERUNIT.);`);
      relAssoc(bP, matTablero, `ELBDM${lvl}`);
      products.push(bP);
      // 2) Breakers por circuito + diferencial (IfcProtectiveDevice) dentro del tablero
      enet.circuits.forEach((c, i) => {
        const bz = pz + 0.22 - i * 0.05;
        const bs = solidBox(px, py - 0.07, bz, 0.025, 0.05, 0.035, "x");
        styled(bs, "Tablero eléctrico");
        const bsP = shapeRep(bs, `ELBR:${c.id}:${lvl}`);
        const bsPl = ent(`ELBRPL:${c.id}:${lvl}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${storeyPlace},#${axisZ});`);
        const bp = id();
        lines.push(`#${bp}= IFCPROTECTIVEDEVICE('${guid(`ELBR${c.id}${lvl}`)}',#${owner},'${esc(`Breaker ${c.breakerA}A — ${c.id} (${c.kind})`)}',$,$,#${bsPl},#${bsP},$,.CIRCUITBREAKER.);`);
        relAssoc(bp, matTablero, `ELBRM${c.id}${lvl}`);
        products.push(bp);
      });
      const rcd = solidBox(px, py - 0.07, pz + 0.26, 0.05, 0.05, 0.035, "x");
      styled(rcd, "Tablero eléctrico");
      const rcdP = shapeRep(rcd, `ELRCD:${lvl}`);
      const rcdPl = ent(`ELRCDPL:${lvl}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${storeyPlace},#${axisZ});`);
      const rp = id();
      lines.push(`#${rp}= IFCPROTECTIVEDEVICE('${guid(`ELRCD${lvl}`)}',#${owner},'${esc(`Interruptor diferencial ${enet.panel.diffMa} mA — protección total (RETIE)`)}',$,$,#${rcdPl},#${rcdP},$,.EARTHLEAKAGECIRCUITBREAKER.);`);
      relAssoc(rp, matTablero, `ELRCDM${lvl}`);
      products.push(rp);
      // 3) Conduit (canalización empotrada por techo) — IfcPipeSegment ObjectType CONDUIT
      for (const cd of enet.conduits) {
        const [x1, y1, z1] = rel(cd.from), [x2, y2, z2] = rel(cd.to);
        emitSeg(segment(x1, y1, z1, x2, y2, z2, cd.dia, `ECD:${cd.id}:${lvl}`), `Conduit Ø${Math.round(cd.dia * 1000)}mm — ${cd.circuit}`, "IFCPIPESEGMENT", ".USERDEFINED.", matCond2, "CONDUIT", `ECD:${cd.id}:${lvl}`, "Tubería conduit PVC");
      }
      // 4) Conductores: fase + neutro + tierra (IfcCableSegment) por tramo
      for (const cb of enet.cables) {
        const [x1, y1, z1] = rel(cb.from), [x2, y2, z2] = rel(cb.to);
        const dia = AWG_MM[cb.awg] ?? 0.002;
        emitSeg(segment(x1, y1, z1, x2, y2, z2, dia / 1000, `ECB:${cb.id}:${lvl}`), `${cb.conductor} AWG ${cb.awg} — ${cb.circuit}`, "IFCCABLESEGMENT", ".CORESEGMENT.", matCond, cb.conductor.toUpperCase(), `ECB:${cb.id}:${lvl}`, cb.color);
      }
      // 5) Tacos y cajas (IfcFastener / IfcJunctionBox)
      for (const mt of enet.mounts) {
        const [x, y, z] = rel(mt.at);
        if (mt.kind === "caja") {
          const s = solidBox(x, y, z, 0.10, 0.10, 0.06, "x");
          styled(s, "Tubo MEP hidráulico");
          const prd = shapeRep(s, `ELJB:${mt.id}:${lvl}`);
          const pl = ent(`ELJBPL:${mt.id}:${lvl}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${storeyPlace},#${axisZ});`);
          const jb = id();
          lines.push(`#${jb}= IFCJUNCTIONBOX('${guid(`ELJB${mt.id}${lvl}`)}',#${owner},'${esc(`Caja eléctrica — ${mt.device}`)}',$,$,#${pl},#${prd},$,.USERDEFINED.);`);
          relAssoc(jb, matTaco, `ELJBM${mt.id}${lvl}`);
          products.push(jb);
        } else {
          const s = solidBox(x, y, z, 0.06, 0.06, 0.03, "x");
          styled(s, "Taco plástico");
          const prd = shapeRep(s, `ELTK:${mt.id}:${lvl}`);
          const pl = ent(`ELTKPL:${mt.id}:${lvl}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${storeyPlace},#${axisZ});`);
          const tk = id();
          lines.push(`#${tk}= IFCFASTENER('${guid(`ELTK${mt.id}${lvl}`)}',#${owner},'${esc(`Taco / fijación — ${mt.device}`)}',$,$,#${pl},#${prd},$);`);
          relAssoc(tk, matTaco, `ELTKM${mt.id}${lvl}`);
          products.push(tk);
        }
      }
    }

    // Mobiliario BIM (mismo anclaje que el 2D — la planta amueblada y el
    // modelo cuentan la misma historia; dimensiones Neufert/Panero).
    const maderaMat = material(MATERIALS.maderaMat);
    for (const r of plan.rooms.filter((r) => r.level === lvl)) {
      for (const fu of furniture3D(r, plan.doors.filter((d) => d.level === lvl), r.name.toLowerCase().includes("principal"))) {
        const s6 = solidBox(fu.x, fu.y, 0, fu.w, fu.d, fu.h, "x");
        styled(s6, furnitureMatOf(fu.name));
        const pr6 = shapeRep(s6, `FU${fu.x},${fu.y},${lvl}`);
        const pl6 = ent(`FUPL:${fu.x},${fu.y},${lvl}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${storeyPlace},#${axisZ});`);
        const fu6 = id();
        lines.push(`#${fu6}= IFCFURNISHINGELEMENT('${guid(`FU${fu.x},${fu.y},${lvl}`)}',#${owner},'${esc(fu.name)} (Neufert)',$,$,#${pl6},#${pr6},$);`);
        relAssoc(fu6, maderaMat, `FUM${fu.x},${fu.y},${lvl}`);
        products.push(fu6);
      }
    }

    // ESPACIOS BIM (IFCSPACE por cuarto): la unidad de programación —
    // cuadraturas, cronogramas y coordinación MEP se leen por espacio.
    const spaces: number[] = [];
    for (const r of plan.rooms.filter((r) => r.level === lvl)) {
      const s7 = solidBox(r.x + r.width / 2, r.y + r.depth / 2, 0, r.width, r.depth, fft, "x");
      const p7 = shapeRep(s7, `SPR${r.x},${r.y},${lvl}`);
      const spl = ent(`SPPL:${r.x},${r.y},${lvl}`, (n) => `#${n}= IFCLOCALPLACEMENT(#${storeyPlace},#${axisZ});`);
      const sp = id();
      lines.push(`#${sp}= IFCSPACE('${guid(`SP${r.x},${r.y},${lvl}`)}',#${owner},'${esc(r.name)} — ${esc(r.type)}',$,$,#${spl},#${p7},$,.ELEMENT.,.INTERNAL.,$);`);
      pset(sp, "Pset_ObraHub_5D6D", [["Fase", "Programación"], ["Tipo", r.type]], `P5SP:${r.x},${r.y},${lvl}`);
      qto(sp, [["A", "Área espacio", r.width * r.depth], ["V", "Volumen espacio", r.width * r.depth * fft]], `Q5SP:${r.x},${r.y},${lvl}`);
      spaces.push(sp);
    }

    allProducts.push(...products);
    // Productos CONTENIDOS en el storey (patrón espacial buildingSMART);
    // los espacios se AGREGAN al storey (decomposición espacial).
    relContained(storey, products, `ST${lvl}`);
    if (spaces.length) relContains(storey, spaces, `SP${lvl}`);
  }

  relContains(proj, [site], "PRS");
  relContains(site, [bldg], "SIB");
  relContains(bldg, storeys, "BLST");

  lines.push("ENDSEC;", "END-ISO-10303-21;");
  return lines.join("\n");
}

// ── helpers ──────────────────────────────────────────────────────────────────
/** REAL de STEP: SIEMPRE con punto decimal ("0." es válido, "0" NO — el
 * validador ifcopenshell rechaza enteros donde el schema pide IfcReal;
 * era el defecto más repetido del export: coordenadas, cotas, magnitudes). */
const f = (n: number) => {
  const r = Math.round(n * 1000) / 1000;
  return Number.isInteger(r) ? `${r}.0` : r.toString();
};
const esc = (s: string) => s.replace(/'/g, "''").slice(0, 90);
const keyOf = (s: string) => s.toLowerCase().replace(/\s+/g, "");



/** ── GUID buildingSMART (IfcGloballyUniqueId) — ALGORITMO ESTÁNDAR ─────────
 *  Puerto EXACTO de ifcopenshell.guid.compress (referencia buildingSMART):
 *  hex32 → anteponer "0000" (8 bits cero) → 18 bytes → base64 (24 chars) →
 *  descartar los 2 primeros chars (el padding) → alfabeto IFC 0-9A-Za-z_$.
 *  El layout ANTERIOR (nibble + 5 grupos de 24 bits) era biyectivo consigo
 *  mismo pero NO interoperable: comprimía distinto que TODA la herramienta
 *  BIM estándar (hallazgo del QA contra ifcopenshell.guid.compress). */
const B64 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$";
const b64idx = (c: string) => B64.indexOf(c);

/** hex32 (128 bits, nibble0 ∈ 0-3) → IfcGloballyUniqueId (22 chars). */
export function ifcGuidCompress(hex: string): string {
  if (hex.length !== 32 || !/^[0-9a-fA-F]{32}$/.test(hex)) throw new Error("ifcGuidCompress: hex de 32 nibbles requerido");
  if (parseInt(hex[0], 16) > 3) throw new Error("ifcGuidCompress: nibble0 debe ser 0-3 (versión)");
  const h = ("0000" + hex.toLowerCase()).slice(0, 36);
  const bytes: number[] = [];
  for (let i = 0; i < 36; i += 2) bytes.push(parseInt(h.slice(i, i + 2), 16));
  let out = "";
  for (let i = 0; i < 18; i += 3) {
    const a = bytes[i], b = bytes[i + 1], c = bytes[i + 2];
    out += B64[a >> 2] + B64[((a & 3) << 4) | (b >> 4)] + B64[((b & 15) << 2) | (c >> 6)] + B64[c & 63];
  }
  return out.slice(2); // los 2 chars del padding "0000"
}

/** IfcGloballyUniqueId → hex32 (inversa EXACTA del algoritmo estándar). */
export function ifcGuidDecompress(g: string): string {
  if (g.length !== 22) throw new Error("ifcGuidDecompress: 22 chars requerido");
  const full = "00" + g; // reponer el padding base64
  const bytes: number[] = [];
  for (let i = 0; i < 24; i += 4) {
    const v = [0, 1, 2, 3].reduce((acc, j) => acc * 64 + b64idx(full[i + j]), 0);
    bytes.push((v >> 16) & 255, (v >> 8) & 255, v & 255);
  }
  const hex = bytes.map((b) => b.toString(16).padStart(2, "0")).join("");
  if (!hex.startsWith("0000")) throw new Error("ifcGuidDecompress: GUID con bits de version no estándar");
  return hex.slice(4);
}

let guidCounter = 0; // sólo para el reporte de determinismo (los IDs no dependen de él)
let guidScope = "";
const guidSeen = new Set<string>();
function guid(seed: string): string {
  guidCounter++;
  // ID ESTABLE ante ediciones ajenas: el hash es SOLO identidad (scope +
  // semilla del elemento) — SIN contador global. Antes el contador hacía
  // que mover un cuarto desplazara los GlobalIds de TODOS los elementos
  // posteriores (review: emparejar elementos entre revisiones era azar).
  // Colisión real (misma identidad dos veces): sufijo determinista.
  let s = `${guidScope}|${seed}`;
  for (let attempt = 2; ; attempt++) {
    const g = guidHash(s);
    if (!guidSeen.has(g)) {
      guidSeen.add(g);
      return g;
    }
    if (attempt > 64) return g; // seguridad: misma identidad 64 veces (no ocurre)
    s = `${guidScope}|${seed}#${attempt}`;
  }
}
function guidHash(s: string): string {
  let h1 = 0x811c9dc5, h2 = 0x1000193;
  for (let i = 0; i < s.length; i++) {
    h1 = Math.imul(h1 ^ s.charCodeAt(i), 16777619) >>> 0;
    h2 = Math.imul(h2 ^ ((h1 >>> 13) + s.charCodeAt(i)), 2246822519) >>> 0;
  }
  const h3 = Math.imul(h1 ^ h2, 2654435761) >>> 0;
  const h4 = Math.imul(h2 ^ h1, 40503) >>> 0;
  // 32 nibbles EXACTAS: 1 (versión 0-3) + 7 (h1>>>4 = 28 bits) + 8×3.
  const hex = (h1 & 3).toString(16)
    + ((h1 >>> 4).toString(16).padStart(7, "0"))
    + h2.toString(16).padStart(8, "0")
    + h3.toString(16).padStart(8, "0")
    + h4.toString(16).padStart(8, "0");
  return ifcGuidCompress(hex);
}

const extThickness = (asm: { ext: { layers: Array<{ thickness: number }> } }) =>
  asm.ext.layers.reduce((s, l) => s + l.thickness, 0);
const intThickness = (asm: { int: { layers: Array<{ thickness: number }> } }) =>
  Math.max(asm.int.layers.reduce((s, l) => s + l.thickness, 0), 0.07);

/** Aristas interiores compartidas entre espacios, FUSIONADAS por línea: un
 *  muro por pared (antes cada cuarto aportaba SU arista → el mismo muro
 *  nacía 2 veces con tramos distintos y las puertas cortaban/fallaban entre
 *  duplicados: openings sin host ni llenado — hallazgo del QA ifcopenshell).
 *  Tolerancia 0.15 m = banda de muro interior: los cuartos lindan cara-a-
 *  cara con el muro entre medio; el muro vive en el punto MEDIO de la banda. */
function interiorEdges(rooms: Room[], W: number, D: number, te: number): Array<{ cx: number; cy: number; len: number; along: "x" | "y" }> {
  const TOL = 0.15;
  type Span = { a: number; b: number };
  const vLines = new Map<string, { c: number; spans: Span[] }>();
  const hLines = new Map<string, { c: number; spans: Span[] }>();
  const add = (map: Map<string, { c: number; spans: Span[] }>, c: number, s: Span) => {
    const k = c.toFixed(2);
    if (!map.has(k)) map.set(k, { c, spans: [] });
    map.get(k)!.spans.push(s);
  };
  for (const r of rooms) {
    for (const [x, y1, y2] of [[r.x, r.y, r.y + r.depth], [r.x + r.width, r.y, r.y + r.depth]] as const) {
      if (x <= te + 0.01 || x >= W - te - 0.01) continue;
      const other = rooms.find((o) => o !== r && ((Math.abs(o.x + o.width - x) < TOL || Math.abs(o.x - x) < TOL) && overlap(o.y, o.depth, y1, y2 - y1)));
      if (!other) continue;
      add(vLines, (x + nearestFace(other, x)) / 2, { a: Math.min(y1, y2), b: Math.max(y1, y2) });
    }
    for (const [y, x1, x2] of [[r.y, r.x, r.x + r.width], [r.y + r.depth, r.x, r.x + r.width]] as const) {
      if (y <= te + 0.01 || y >= D - te - 0.01) continue;
      const other = rooms.find((o) => o !== r && ((Math.abs(o.y + o.depth - y) < TOL || Math.abs(o.y - y) < TOL) && overlap(o.x, o.width, x1, x2 - x1)));
      if (!other) continue;
      add(hLines, (y + nearestFaceY(other, y)) / 2, { a: Math.min(x1, x2), b: Math.max(x1, x2) });
    }
  }
  // Fusión de tramos solapados/adyacentes de la MISMA línea → un solo muro.
  const merged = (spans: Span[]): Span[] => {
    const sorted = [...spans].sort((p, q) => p.a - q.a);
    const out: Span[] = [];
    for (const s of sorted) {
      const last = out[out.length - 1];
      if (last && s.a <= last.b + 0.05) last.b = Math.max(last.b, s.b);
      else out.push({ ...s });
    }
    return out;
  };
  const out: Array<{ cx: number; cy: number; len: number; along: "x" | "y" }> = [];
  for (const { c, spans } of vLines.values()) {
    for (const s of merged(spans)) out.push({ cx: c, cy: (s.a + s.b) / 2, len: s.b - s.a, along: "y" });
  }
  for (const { c, spans } of hLines.values()) {
    for (const s of merged(spans)) out.push({ cx: (s.a + s.b) / 2, cy: c, len: s.b - s.a, along: "x" });
  }
  return out;
}

/** Cara enfrentada del OTRO cuarto a la arista x (para centrar la banda). */
function nearestFace(o: Room, x: number): number {
  return Math.abs(o.x + o.width - x) < Math.abs(o.x - x) ? o.x + o.width : o.x;
}
function nearestFaceY(o: Room, y: number): number {
  return Math.abs(o.y + o.depth - y) < Math.abs(o.y - y) ? o.y + o.depth : o.y;
}

const overlap = (a: number, la: number, b: number, lb: number) =>
  Math.min(a + la, b + lb) - Math.max(a, b) > 0.05;
