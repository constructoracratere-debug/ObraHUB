/**
 * 🧱 PASAPORTE DE MATERIALES — Módulo 1: TAKEOFF determinístico.
 *
 * Del MISMO FloorPlan que dibuja los planos y escribe el IFC, extrae las
 * cantidades de obra: ladrillo a ladrillo, m³ de concreto por elemento, kg
 * de acero por cuantía NSR, m² de acabados. Sin LLM: números auditables,
 * repetibles byte a byte (misma filosofía del motor DXF).
 *
 * Fuentes: materials.ts (WALL_ASSEMBLIES/CONCRETE), NSR-10 E.3 (cuantía
 * mínima ~100 kg/m³ aprox. para 3000 PSI), ladrillo H-10 pandereta
 * 0.30×0.24×0.10 m con 1.5% mortero de pega por m².
 */
import type { FloorPlan } from "../design/schema";
import { WALL_ASSEMBLIES, CONCRETE, MATERIALS, STEEL, STEEL_KG_M, wallAssemblyOf } from "../design/materials";
import { structureOf } from "../design/geometry";

export type TakeoffLine = {
  category: "estructura" | "mamposteria" | "carpinteria" | "acabados" | "cubiertas";
  material: string;
  unit: "m3" | "m2" | "kg" | "und" | "ml";
  qty: number;
  detail: string;
  /** m² de muro a los que corresponde la cantidad (líneas de ladrillo: el APU oficial se paga por m²) */
  m2?: number;
  /** espesor del muro en cm (líneas de ladrillo) */
  e?: number;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

export function takeoff(plan: FloorPlan): TakeoffLine[] {
  const out: TakeoffLine[] = [];
  // un material se anota UNA vez: "Mortero de pega" aparece en varias capas y muros
  const add = (l: TakeoffLine) => {
    const same = out.find((x) => x.category === l.category && x.material === l.material && x.unit === l.unit);
    if (same) { same.qty = r2(same.qty + l.qty); if (!same.detail.includes(l.detail)) same.detail += ` + ${l.detail}`; }
    else out.push(l);
  };
  const asmKeys = Object.keys(WALL_ASSEMBLIES) as Array<keyof typeof WALL_ASSEMBLIES>;
  // Skill 3 (acero): la fachada sigue el cerramiento elegido (bloquelón o drywall).
  const sysName0 = plan.structure?.system ?? "";
  const enclosure = plan.structure?.enclosure ?? "drywall";
  const steel = sysName0 === "acero_estructural";
  const asm = steel ? wallAssemblyOf("acero_estructural", enclosure) : (sysName0 ? WALL_ASSEMBLIES[sysName0 as keyof typeof WALL_ASSEMBLIES] ?? WALL_ASSEMBLIES[asmKeys[0]] : WALL_ASSEMBLIES[asmKeys[0]]);
  const { width: W, depth: D } = plan.outline;
  const fft = plan.floorToFloor;
  const levels = Math.max(1, plan.levels);

  // ── MAMPOSTERÍA: muros por capas del ensamblaje (exterior + interior) ──
  const te = asm.ext.layers.reduce((s: number, l: { thickness: number }) => s + l.thickness, 0) || 0.15;
  const ti = asm.int.layers.reduce((s: number, l: { thickness: number }) => s + l.thickness, 0) || 0.10;
  // Áreas de muro: perímetro exterior × altura por nivel + particiones.
  const extArea = 2 * (W + D) * fft * levels;
  const roomsL0 = plan.rooms.filter((r) => r.level === 0);
  const interiorEdges = new Set<string>();
  for (const r of plan.rooms) {
    interiorEdges.add(`V:${r.x.toFixed(2)}:${r.y.toFixed(2)}:${(r.y + r.depth).toFixed(2)}`);
    interiorEdges.add(`H:${r.y.toFixed(2)}:${r.x.toFixed(2)}:${(r.x + r.width).toFixed(2)}`);
  }
  const intLen = plan.rooms.reduce((s, r) => s + r.width + r.depth, 0) * 0.5; // bordes compartidos ≈ mitad
  const intArea = intLen * fft * levels;
  for (const [label, area, t] of [["ext", extArea, te], ["int", intArea, ti]] as const) {
    const layers = label === "ext" ? asm.ext.layers : asm.int.layers;
    for (const layer of layers) {
      const vol = area * layer.thickness;
      if (vol <= 0) continue;
      const isLadrillo = /ladrillo|mamposter/i.test(layer.name);
      // Un acabado de milímetros (pintura, estuco, pañete) se mide y se paga por m², NUNCA por m³:
      // medido en volumen su precio caía en el de un mortero y salía 20 veces caro.
      const isAcabado = /pintura|estuco|pa[nñ]ete|repello|sellador|impermeabili/i.test(layer.name);
      // Skill 3: drywall, panel, aislante y bloquelón también se miden (y se pagan) por m².
      const isCerramiento = /dry ?wall|tablero yeso|panel met[aá]lico|aislante|bloquel/i.test(layer.name);
      const material = layer.name.replace(/ e=[0-9.,]+\s*cm/i, "").trim(); // "Pañete interior 1:4 e=1,5cm" = "Pañete interior 1:4"
      add({
        category: "mamposteria",
        material,
        unit: isLadrillo ? "und" : isAcabado || isCerramiento ? "m2" : "m3",
        qty: isLadrillo ? r2(vol / 0.0024) : isAcabado || isCerramiento ? r2(area) : r2(vol), // H-10 macizo 0.30×0.20×0.40 equiv ≈ 2.4 L útil c/pegante
        // el APU oficial del muro es por m²: se guarda la superficie y el espesor
        ...(isLadrillo || /bloquel/i.test(layer.name) ? { m2: r2(area), e: r2(layer.thickness * 100) } : {}),
        detail: `Muro ${label === "ext" ? "exterior" : "interior"}: ${r2(area)} m² × e=${r2(layer.thickness * 100)} cm (${label === "ext" ? asm.ext.label : asm.int.label})`,
      });
    }
  }
  // El pañete genérico SOLO si el ensamblaje del sistema no trae sus propias capas
  // (con ellas se contaba dos veces la misma superficie).
  if (!steel && !out.some((l) => /pa[nñ]ete|repello/i.test(l.material))) {
    add({ category: "mamposteria", material: "Pañete mortero 1:4", unit: "m2", qty: r2(extArea + intArea * 2), detail: "Dos caras, e=2cm (Plazola)" });
  }

  // ── TÍMPANOS DEL ÁTICO: mampostería cortada a pendiente (misma geometría
  // que el IFC: base D−2·te, pendiente 30%, 2 tímpanos). De aquí sale el
  // DESPERDICIO POR CORTE: las hiladas superiores se cortan en obra siguiendo
  // la pendiente y la mitad de cada ladrillo cortado normalmente se pierde.
  // Mismos sistemas con cubierta cerchada a dos aguas que el escritor IFC.
  const sysName = plan.structure?.system ?? "";
  const esCerchada = ["mamposteria_confinada", "bahareque_encamisado", "madera", "guadua", "tierra", "acero_liviano"].includes(sysName);
  if (esCerchada) {
    const pitch = 0.30;
    const gableBase = Math.max(0.4, D - 2 * te);
    const gableRise = (gableBase / 2) * pitch;
    const gableArea = (gableBase * gableRise) / 2; // m² de UN tímpano (triángulo)
    const nGables = 2;
    const brickLayer = asm.ext.layers.find((l) => /ladrillo|mamposter/i.test(l.name));
    const brickT = brickLayer?.thickness ?? te;
    // Hiladas de 0.10 m (H-10): la última hilada de cada escalón se corta.
    const courses = Math.max(1, Math.round(gableRise / 0.10));
    // Ladrillos ENTEROS en el triángulo: área / cara del ladrillo (0.30×0.10)
    const brickFace = 0.30 * 0.10;
    const wholeBricks = (gableArea * nGables) / brickFace;
    // Ladrillos CORTADOS: uno por hilada por cada lado del triángulo, por tímpano
    const cutBricks = courses * 2 * nGables;
    const wasteBricks = Math.round(cutBricks * 0.5); // ~50% del ladrillo cortado se pierde
    const totalBricks = Math.round(wholeBricks + cutBricks);
    if (brickLayer) {
      add({
        category: "mamposteria",
        material: `${brickLayer.name} — tímpanos de ático`,
        unit: "und",
        qty: totalBricks,
        detail: `${nGables} tímpanos ${r2(gableBase)}×${r2(gableRise)} m a pendiente 30%: ${Math.round(wholeBricks)} enteros + ${cutBricks} cortados (${courses} hiladas/lado)`,
        m2: r2(gableArea * nGables * wholeBricks / totalBricks),
        e: r2(brickT * 100),
      });
      add({
        category: "mamposteria",
        material: `${brickLayer.name} — desperdicio por corte de tímpanos`,
        unit: "und",
        qty: wasteBricks,
        detail: `≈50% de los ${cutBricks} ladrillos cortados a pendiente se pierde en obra`,
        // el desperdicio no suma m² de muro: reparte la superficie de los ladrillos cortados
        m2: r2(gableArea * nGables * cutBricks / totalBricks),
        e: r2(brickT * 100),
      });
    }
    const gableVol = gableArea * brickT * nGables;
    add({
      category: "mamposteria",
      material: "Mortero de pega 1:4 — tímpanos de ático",
      unit: "m3",
      qty: r2(gableVol * 0.025 / Math.max(brickT, 0.01)),
      detail: `${r2(gableArea * nGables)} m² de tímpano × 0.025 m³/m²`,
    });
  }

  // ── ESTRUCTURA: concreto por elemento + acero por cuantía ────────────────
  // SSOT (lib/design/geometry): el MISMO conteo y posición que el 2D y el IFC.
  const geo = structureOf(plan);
  const nCol = geo.nodes.length;
  const vs = geo.xs;
  const hs = geo.ys;
  const beamLen = (vs.reduce((s, x) => s + D - 2 * te, 0) + hs.reduce((s, y) => s + W - 2 * te, 0)) * levels;
  const vCol = nCol * CONCRETE.column.w * CONCRETE.column.d * fft * levels;
  const vBeam = beamLen * CONCRETE.beam.w * CONCRETE.beam.d;
  if (steel) {
    // ── SKILL 3 · TÍTULO F: pórtico en perfil I + riostras, losa aligerada sobre deck ──
    const plateKg = Math.round(STEEL.plate ** 2 * 0.012 * STEEL.rho * 100) / 100;
    add({ category: "estructura", material: "Estructura metálica A36 — columnas I 160×160", unit: "kg", qty: r2(geo.nodes.length * (fft * levels * STEEL_KG_M.column + plateKg)), detail: `${geo.nodes.length} columnas × ${r2(fft)} m × ${levels} nivel(es) × ${r2(STEEL_KG_M.column)} kg/m + placas base` });
    let beamLen = 0;
    for (const y of geo.ys) beamLen += (geo.xs[geo.xs.length - 1] - geo.xs[0]) * levels;
    for (const x of geo.xs) beamLen += (geo.ys[geo.ys.length - 1] - geo.ys[0]) * levels;
    beamLen = r2(beamLen);
    add({ category: "estructura", material: "Estructura metálica A36 — vigas I 200×100", unit: "kg", qty: r2(beamLen * STEEL_KG_M.beam), detail: `${beamLen} ml de viga × ${r2(STEEL_KG_M.beam)} kg/m (${levels} nivel(es))` });
    // Riostras en vanos perimetrales alternados (la misma regla que dibuja el IFC)
    let braceLen = 0, nBr = 0;
    const rise = fft - 0.45;
    for (let i = 0; i + 1 < geo.xs.length; i++) { braceLen += 2 * Math.hypot(geo.xs[i + 1] - geo.xs[i], rise); nBr += 2; }
    for (let j = 0; j + 1 < geo.ys.length; j++) { braceLen += 2 * Math.hypot(geo.ys[j + 1] - geo.ys[j], rise); nBr += 2; }
    braceLen = r2(braceLen * levels);
    if (nBr > 0) add({ category: "estructura", material: "Estructura metálica A36 — riostras L 50×50×5", unit: "kg", qty: r2(braceLen * STEEL_KG_M.brace), detail: `${nBr * levels} riostras perimetrales, ${braceLen} ml × ${r2(STEEL_KG_M.brace)} kg/m` });
    const kgTotal = r2(out.filter((l) => /Estructura met[aá]lica/.test(l.material)).reduce((a, l) => a + l.qty, 0));
    add({ category: "estructura", material: "Pintura de estructura metálica (anticorrosiva)", unit: "kg", qty: kgTotal, detail: "Por kg de estructura: limpieza + imprimante + 2 manos" });
    // Cimentación: zapata + pedestal de concreto bajo cada placa base, con su refuerzo
    const ped = CONCRETE.pedestal;
    const vPed = r2(geo.nodes.length * (ped.pad * ped.pad * ped.thickness + 0.30 * 0.30 * ped.height));
    add({ category: "estructura", material: "Concreto 3000 PSI — zapatas", unit: "m3", qty: vPed, detail: `${geo.nodes.length} zapatas ${ped.pad}×${ped.pad}×${ped.thickness} + pedestal 0.30×0.30×${ped.height}` });
    add({ category: "estructura", material: "Acero refuerzo 60000 PSI", unit: "kg", qty: r2(vPed * 100), detail: `${r2(vPed)} m³ × cuantía 100 kg/m³` });
    add({ category: "estructura", material: "Mortero de nivelación 1:4 zapatas e=3cm", unit: "m3", qty: r2(geo.nodes.length * (ped.pad + 0.1) ** 2 * 0.03), detail: `${geo.nodes.length} zapatas × e=3cm` });
    // Piso del primer nivel sobre terreno y losas aligeradas (entrepisos + cubierta plana)
    const planta = W * D;
    add({ category: "estructura", material: "Concreto 3000 PSI — losas", unit: "m3", qty: r2(planta * 0.10), detail: `1 losa e=10cm de piso sobre terreno (${r2(planta)} m²)` });
    const nDeck = plan.roofType === "terraza_plana" ? levels : Math.max(0, levels - 1);
    if (nDeck > 0) {
      add({ category: "estructura", material: "Losa aligerada sobre steel deck e=10cm", unit: "m2", qty: r2(planta * nDeck), detail: `${nDeck} losa(s) aligerada(s): deck metálico + malla + concreto e=10cm` });
      add({ category: "estructura", material: "Malla electrosoldada en losa deck", unit: "kg", qty: r2(planta * nDeck * 3.95), detail: `${r2(planta * nDeck)} m² × 3,95 kg/m²` });
    }
    add({ category: "estructura", material: "Impermeabilización asfáltica contrapiso", unit: "m2", qty: r2(W * D), detail: `Película e=1.5mm bajo placa de piso` });
    const stairRoomsS = plan.rooms.filter((r) => r.type === "escalera");
    if (stairRoomsS.length > 0) {
      const stairVol = r2(stairRoomsS.reduce((a, r) => a + Math.min(r.width, r.depth) * Math.hypot(Math.max(r.width, r.depth), fft) * 0.22, 0));
      add({ category: "estructura", material: "Concreto 3000 PSI — escalera monolítica", unit: "m3", qty: stairVol, detail: `${stairRoomsS.length} tramo(s) de escalera` });
      add({ category: "estructura", material: "Acero refuerzo escalera Ø1/2 y Ø3/8", unit: "kg", qty: r2(stairVol * 110), detail: `Longitudinal diagonal + transversal` });
    }
  } else {
  // Losa maciza: una por entrepiso. Con cubierta de teja sobre cerchas el último
  // nivel NO lleva losa (el techo es la cubierta de madera); con terraza plana sí.
  const nLosas = plan.roofType === "terraza_plana" ? levels : Math.max(0, levels - 1);
  const vSlab = W * D * CONCRETE.slab.thickness * nLosas;
  const vFoot = nCol * CONCRETE.footing.pad * CONCRETE.footing.pad * CONCRETE.footing.thickness;
  for (const [mat, v, det] of [
    ["Concreto 3000 PSI — columnas", vCol, `${nCol} columnas ${CONCRETE.column.w}×${CONCRETE.column.d}×${r2(fft)} m`],
    ["Concreto 3000 PSI — vigas", vBeam, `${r2(beamLen)} ml de viga ${CONCRETE.beam.w}×${CONCRETE.beam.d}`],
    ["Concreto 3000 PSI — losas", vSlab, `${nLosas} losa(s) e=${CONCRETE.slab.thickness * 100}cm`],
    ["Concreto 3000 PSI — zapatas", vFoot, `${nCol} zapatas ${CONCRETE.footing.pad}×${CONCRETE.footing.pad}×${CONCRETE.footing.thickness}`],
  ] as Array<[string, number, string]>) {
    if (v > 0) add({ category: "estructura", material: mat, unit: "m3", qty: r2(v), detail: det });
  }
  const vTotal = vCol + vBeam + vSlab + vFoot;
  const aceroMainKg = r2(vTotal * 100);
  add({ category: "estructura", material: "Acero refuerzo 60000 PSI", unit: "kg", qty: aceroMainKg, detail: `${r2(vTotal)} m³ × cuantía 100 kg/m³ (NSR-10 E.3 aprox.)` });
  // Detalle constructivo Skill 1: morteros, flejes, DAL, alambre recocido, impermeabilización y escalera
  const morteroPegaM3 = r2((extArea + intArea) * 0.025);
  if (morteroPegaM3 > 0) add({ category: "mamposteria", material: "Mortero de pega 1:4", unit: "m3", qty: morteroPegaM3, detail: `0.025 m³/m² de muro (${r2(extArea + intArea)} m²)` });
  const morteroNivM3 = r2(nCol * (CONCRETE.footing.pad + 0.1) * (CONCRETE.footing.pad + 0.1) * 0.03);
  if (morteroNivM3 > 0) add({ category: "estructura", material: "Mortero de nivelación 1:4 zapatas e=3cm", unit: "m3", qty: morteroNivM3, detail: `${nCol} zapatas × e=3cm` });
  const flejesColN = Math.round(nCol * levels * (fft / 0.13));
  const flejesKg = r2(flejesColN * 0.96 * 0.25); // Ø1/4" = 0.25 kg/ml, perímetro ~0.96m
  if (flejesKg > 0) add({ category: "estructura", material: "Flejes (estribos) acero Ø1/4\"", unit: "kg", qty: flejesKg, detail: `${flejesColN} flejes @0.10–0.15m en columnas` });
  const dalMl = r2(2 * (W + D) * levels * Math.floor(fft / 0.40));
  if (dalMl > 0) // el DAL se mide en metros pero se VENDE por kilo (Ø1/4\" = 0,25 kg/ml): se pasa a kg para que no se cobre 4 veces
  add({ category: "estructura", material: "Acero horizontal DAL Ø1/4\" (NSR-10 E.3.2)", unit: "kg", qty: r2(dalMl * 0.25), detail: `${dalMl} ml cada 2 hiladas (@0.40m) en muros perimetrales` });
  const alambreKg = r2((aceroMainKg + flejesKg) * 0.015);
  if (alambreKg > 0) add({ category: "estructura", material: "Alambre negro recocido #18 (amarre)", unit: "kg", qty: alambreKg, detail: `1.5% del peso total de acero de refuerzo` });
  add({ category: "estructura", material: "Impermeabilización asfáltica contrapiso", unit: "m2", qty: r2(W * D), detail: `Película e=1.5mm bajo placa de contrapiso` });
  const stairRooms = plan.rooms.filter((r) => r.type === "escalera");
  if (stairRooms.length > 0) {
    const stairVol = r2(stairRooms.reduce((s, r) => s + Math.min(r.width, r.depth) * Math.hypot(Math.max(r.width, r.depth), fft) * 0.22, 0));
    add({ category: "estructura", material: "Concreto 3000 PSI — escalera monolítica", unit: "m3", qty: stairVol, detail: `${stairRooms.length} tramo(s) de escalera` });
    add({ category: "estructura", material: "Acero refuerzo escalera Ø1/2\" y Ø3/8\"", unit: "kg", qty: r2(stairVol * 110), detail: `Longitudinal diagonal + transversal` });
  }

  }

  // ── CARPINTERÍA: puertas, ventanas ───────────────────────────────────────
  add({ category: "carpinteria", material: "Puerta madera", unit: "und", qty: plan.doors.length, detail: `${plan.doors.length} puertas (hoja ${MATERIALS.hojaPuerta ?? "madera"})` });
  const winArea = plan.windows.reduce((s, w) => s + w.width * w.height, 0);
  add({ category: "carpinteria", material: "Ventana vidrio 6mm + PVC", unit: "m2", qty: r2(winArea), detail: `${plan.windows.length} ventanas` });

  // ── CUBIERTA: techo a dos aguas (pendiente 30 %, alero 0,50 m) o terraza plana ──
  const alero = 0.5;
  if (plan.roofType === "terraza_plana") {
    add({ category: "cubiertas", material: "Impermeabilización terraza plana", unit: "m2", qty: r2(W * D), detail: "Membrana sobre losa de cubierta" });
  } else {
    const roofArea = r2((W + 2 * alero) * (D + 2 * alero) * Math.sqrt(1 + 0.3 * 0.3));
    add({ category: "cubiertas", material: "Teja de barro", unit: "m2", qty: r2(roofArea * 1.05), detail: `${roofArea} m² de techo a 30 % con alero de ${alero} m, +5 % desperdicio` });
    add({ category: "cubiertas", material: "Madera pino tratada para cerchas y latas", unit: "m2", qty: roofArea, detail: "Cerchas cada 1,0 m + latas" });
  }

  // ── ACABADOS: pisos por espacio ──────────────────────────────────────────
  let humeda = 0, seca = 0;
  for (const r of plan.rooms) {
    const a = r.width * r.depth;
    if (/ba[nñ]o|cocina|lavander/i.test(r.name)) humeda += a; else seca += a;
  }
  add({ category: "acabados", material: "Cerámica pisos zonas húmedas", unit: "m2", qty: r2(humeda * 1.08), detail: "+8% desperdicio de corte" });
  add({ category: "acabados", material: "Acabado piso zonas secas", unit: "m2", qty: r2(seca * 1.05), detail: "+5% desperdicio" });

  // ── ACABADOS: base de los pisos y techos (antes no se cobraban: faltaba el
  // alistado bajo el piso y el acabado del techo en toda la casa) ───────────
  const planta = W * D;
  add({ category: "acabados", material: "Alistado piso e=4cm 1:5", unit: "m2", qty: r2(planta * levels), detail: `${levels} nivel(es) × ${r2(planta)} m² (base del piso)` });
  const bajoPlaca = plan.roofType === "terraza_plana" ? planta * levels : planta * Math.max(0, levels - 1);
  add({ category: "acabados", material: "Estuco y vinilo tres manos bajo placa", unit: "m2", qty: r2(bajoPlaca), detail: `${r2(bajoPlaca)} m² de techo (cara inferior de losa)` });
  if (plan.roofType !== "terraza_plana") {
    add({ category: "acabados", material: "Cielorraso drywall 1/2 pulg", unit: "m2", qty: r2(planta), detail: `${r2(planta)} m² bajo cubierta de teja` });
    add({ category: "acabados", material: "Pintura vinílica cielorraso 2 manos", unit: "m2", qty: r2(planta), detail: "Cielorraso del último nivel" });
  }

  return out;
}
