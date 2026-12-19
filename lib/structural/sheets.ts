/**
 * PAQUETE ESTRUCTURAL (S-00…S-05) — lo que curaduría y revisión exigen a
 * unos planos estructurales, derivado 100% determinista de plan.structure
 * (retícula del ingeniero) + materiales/loads (NSR-10):
 *
 *   S-00 MEMORIA GRÁFICA — sistema, cargas D/L, combinaciones Título B,
 *        peso sísmico, materiales y criterios.
 *   S-01 CIMENTACIÓN — zapatas aisladas + vigas corrida + retícula.
 *   S-02 PLANTA ESTRUCTURAL por nivel — columnas, vigas y placa.
 *   S-03 CORTES DE ESTRUCTURA — corte completo por la escalera.
 *   S-04 DETALLES — columna, viga, unión viga-columna y zapata.
 *   S-05 DESPIECES — cuadros de vigas, columnas y zapatas.
 *
 * ESQUEMAS deterministas con secciones de materials.ts CONCRETE — la
 * numeración DEFINITIVA de refuerzo la diseña y firma el ingeniero
 * matriculado (aviso en cada lámina).
 */
import type { FloorPlan } from "../design/schema";
import type { Prim } from "../design/views";
import { deadLoads, liveLoads, seismicWeight, combos, columnCheck } from "./loads";
import { CONCRETE, STEEL, STEEL_KG_M } from "../design/materials";
import { STRUCTURE_LABELS } from "../design/schema";

/** Ejes (vertical/horizontal) con fallback de retícula razonable. */
export function axesOf(plan: FloorPlan): { vX: number[]; hY: number[]; labelsX: string[]; labelsY: string[] } {
  const { width: W, depth: D } = plan.outline;
  const as = plan.structure?.axes ?? [];
  const vs = as.filter((a) => a.orientation === "vertical").map((a) => a.at).sort((a, b) => a - b);
  const hs = as.filter((a) => a.orientation === "horizontal").map((a) => a.at).sort((a, b) => a - b);
  const vX = vs.length ? vs : [W * 0.33, W * 0.66];
  const hY = hs.length ? hs : [D * 0.5];
  return {
    vX, hY,
    labelsX: vX.map((_, i) => String.fromCharCode(65 + i)),
    labelsY: hY.map((_, i) => String(i + 1)),
  };
}

/** Retícula dash-dot con burbujas (mismo lenguaje del calculista). */
function reticula(plan: FloorPlan, out: Prim[]): void {
  const { width: W, depth: D } = plan.outline;
  const { vX, hY, labelsX, labelsY } = axesOf(plan);
  const bubble = (x: number, y: number, id: string) => {
    out.push({ t: "C", l: "EJES", x, y, r: 0.3 });
    out.push({ t: "T", l: "EJES", x: x - 0.1, y: y + 0.1, h: 0.22, s: id });
  };
  vX.forEach((x, i) => {
    out.push({ t: "L", l: "EJES", x1: x, y1: -1.4, x2: x, y2: D + 1.4, dash: true, thin: true });
    bubble(x, D + 1.75, labelsX[i]);
  });
  hY.forEach((y, i) => {
    out.push({ t: "L", l: "EJES", x1: -1.4, y1: y, x2: W + 1.4, y2: y, dash: true, thin: true });
    bubble(-1.75, y, labelsY[i]);
  });
}

/** Tabla de texto simple con filas rayadas (compartida por todas las S). */
function tabla(
  out: Prim[], x: number, y: number, title: string, headers: string[],
  rows: string[][], cw: number[], rh = 0.34,
): void {
  const totalW = cw.reduce((a, b) => a + b, 0);
  let yy = y;
  out.push({ t: "T", l: "TEXTOS", x, y: yy, h: 0.2, s: title });
  yy -= 0.34;
  out.push({ t: "L", l: "TEXTOS", x1: x, y1: yy, x2: x + totalW, y2: yy });
  let cx = x;
  headers.forEach((h2, i) => {
    out.push({ t: "T", l: "TEXTOS", x: cx, y: yy - 0.2, h: 0.12, s: h2.slice(0, Math.floor(cw[i] / 0.085)) });
    cx += cw[i];
  });
  yy -= 0.3;
  out.push({ t: "L", l: "TEXTOS", x1: x, y1: yy, x2: x + totalW, y2: yy });
  for (const r of rows) {
    cx = x;
    r.forEach((cell, i) => {
      out.push({ t: "T", l: "TEXTOS", x: cx, y: yy - 0.19, h: 0.12, s: cell.slice(0, Math.floor(cw[i] / 0.08)) });
      cx += cw[i];
    });
    yy -= rh;
    out.push({ t: "L", l: "TEXTOS", x1: x, y1: yy, x2: x + totalW, y2: yy, thin: true });
  }
}

/** S-00 — MEMORIA GRÁFICA: la hoja que abre el paquete estructural. Dos
 *  columnas de contenido real (el QA de plot exige lámina llena ≥40%). */
export function memoriaPrimitives(plan: FloorPlan): Prim[] {
  const out: Prim[] = [];
  const dl = deadLoads(plan);
  const ll = liveLoads(plan);
  const sw = seismicWeight(plan, dl.wPerM2, ll.weighted);
  const cc = columnCheck(plan, dl.wPerM2, ll.weighted);
  const Ey = Math.max(0.13 * dl.wPerM2, 30);
  const cb = combos(dl.wPerM2, ll.weighted, Ey);
  const sys = plan.structure?.system ?? "concreto";
  // Encabezado.
  out.push({ t: "T", l: "TEXTOS", x: 0, y: 0, h: 0.3, s: "MEMORIA GRÁFICA ESTRUCTURAL — NSR-10" });
  const sysLabel = STRUCTURE_LABELS[sys as keyof typeof STRUCTURE_LABELS] ?? sys;
  out.push({ t: "T", l: "TEXTOS", x: 0, y: -0.45, h: 0.17, s: `SISTEMA: ${sysLabel.toUpperCase()} · ${plan.levels} NIVEL(ES) · PISO A PISO ${plan.floorToFloor.toFixed(2)} m · ${plan.outline.width.toFixed(1)}×${plan.outline.depth.toFixed(1)} m` });

  // COMPOSICIÓN del sistema (Título E — cada sistema ES lo que es): el
  // revisor lee aquí de qué está HECHO el edificio, sin mezclas.
  const COMPOSICION: Record<string, string[]> = {
    mamposteria_confinada: [
      "E.3 · MAMPOSTERÍA CONFINADA: el mampuesto (ladrillo H-10)",
      "carga en pared; lo CONFINAN columnas y vigas (cadenas) de",
      "concreto en extremos, encuentros y cada ≤ 4.0 m (E.3.3).",
      "CUBIERTA liviana cerchada 2 aguas 30% s/cadenas — no diafragma.",
    ],
    bahareque_encamisado: [
      "E.4 · BAHAREQUE ENCEMENTADO: DIAFRAGMA de guadua angustifolia",
      "(montantes/riostras G.12) + esterilla + relleno de arcilla,",
      "encementado (mortero + malla) ambas caras. SIN pórticos",
      "RC: nodos de guadua sobre pedestales/zapatas menores.",
    ],
    concreto: [
      "TÍTULO C · PÓRTICOS RC — columnas y vigas",
      "armadas 4Ø5/8 + estribos (S-05).",
    ],
    acero_estructural: [
      "TÍTULO F · ACERO A36 — pórticos PERFIL I +",
      "RIOSTRAS L; PLETINAS e=8 y PERNOS A325 Ø5/8",
      "(F.4); placas base e=12 con anclajes.",
    ],
    madera: [
      "TIMBER/GUADUA — postes y vigas dobles",
      "con pletinas/pernos en cada nudo.",
    ],
  };
  const comp = COMPOSICION[sys];
  if (comp) {
    let yc = -0.78;
    for (const ln of comp) {
      out.push({ t: "T", l: "TEXTOS", x: 0, y: yc, h: 0.115, s: ln });
      yc -= 0.24;
    }
  }

  // ── COLUMNA IZQUIERDA (x=0, ancho 4.6): justificación + cargas + criterios.
  // (la justificación arranca DEBAJO de la composición del sistema)
  let y = comp ? -0.78 - comp.length * 0.24 - 0.32 : -1.0;
  out.push({ t: "T", l: "TEXTOS", x: 0, y, h: 0.18, s: "1 · JUSTIFICACIÓN (ING. CIVIL)" });
  y -= 0.32;
  const just = plan.structure?.justification ?? "Criterio del ingeniero civil según NSR-10.";
  const words = just.split(/\s+/);
  const jl: string[] = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > 50) { jl.push(cur.trim()); cur = w; } else cur += " " + w;
  }
  if (cur.trim()) jl.push(cur.trim());
  for (const ln of jl.slice(0, 8)) {
    out.push({ t: "T", l: "TEXTOS", x: 0, y, h: 0.12, s: ln.slice(0, 54) });
    y -= 0.27;
  }
  y -= 0.1;
  tabla(out, 0, y, "2 · CARGAS Y COMBINACIONES (TÍT. A/B)",
    ["COMB.", "VALOR", "REF."],
    cb.map((c) => [c.item, `${c.value}`, c.ref.replace("NSR-10 ", "")]),
    [1.7, 1.35, 1.55]);
  y -= 0.34 + 0.3 + cb.length * 0.34 + 0.45;
  tabla(out, 0, y, "3 · PESO SÍSMICO Y PREDIMENSIÓN",
    ["PARÁMETRO", "VALOR"],
    [
      ["D (muerta)", `${dl.wPerM2} kgf/m2`],
      ["L (viva pond.)", `${ll.weighted} kgf/m2`],
      ["W sísmico", `${Math.round(sw.W).toLocaleString("es-CO")} kgf`],
      ["Columna típica", `${cc.suggested}`],
      ["Pu estimado", `${Math.round(cc.Pu / 1000)} t`],
    ],
    [2.1, 2.4]);
  y -= 0.34 + 0.3 + 5 * 0.34 + 0.45;
  out.push({ t: "T", l: "TEXTOS", x: 0, y, h: 0.18, s: "4 · CRITERIOS DE DISEÑO" });
  y -= 0.3;
  for (const c of [
    "Deriva límite 0.010h (NSR-10 A.3) · diafragma rígido",
    "Pórticos/mampostería confinada C.21 · min 1% Acero",
    "Recubrimiento 5 cm exteriores (durabilidad A.4)",
    "Confinamiento en nudas: estribos @ 0.10",
    "Estudio de suelos (CTL) obligatorio antes de cimentar",
    "Diafragma rígido: placa armada en dos sentidos",
    "Vivienda D.1/D.2 — grupo de uso I (NSR-10 A.2)",
  ]) {
    out.push({ t: "T", l: "TEXTOS", x: 0, y, h: 0.12, s: `· ${c}`.slice(0, 54) });
    y -= 0.29;
  }

  // ── COLUMNA DERECHA (x=5.2, ancho 4.6): materiales + alcance + especifica.
  let y2 = -1.0;
  tabla(out, 5.2, y2, "5 · MATERIALES Y SECCIONES",
    ["ELEMENTO", "SECCIÓN"],
    [
      ["Columna", `${CONCRETE.column.w.toFixed(2)}×${CONCRETE.column.d.toFixed(2)} m`],
      ["Viga", `${CONCRETE.beam.w.toFixed(2)}×${CONCRETE.beam.d.toFixed(2)} m`],
      ["Placa maciza", `e = ${CONCRETE.slab.thickness.toFixed(2)} m`],
      ["Zapata aislada", `${CONCRETE.footing.pad.toFixed(2)}×${CONCRETE.footing.thickness.toFixed(2)} m`],
      ["Viga corrida", `0.20×0.25 m`],
    ],
    [1.9, 2.5]);
  y2 -= 0.34 + 0.3 + 5 * 0.34 + 0.45;
  out.push({ t: "T", l: "TEXTOS", x: 5.2, y: y2, h: 0.18, s: "6 · ALCANCE DEL PAQUETE S" });
  y2 -= 0.3;
  for (const c of [
    "S-01 Planta de cimentación — zapatas y corridas",
    "S-02 Planta estructural por nivel — C y vigas",
    "S-03 Corte de estructura completa",
    "S-04 Detalles de columna, viga, nuda y zapata",
    "S-05 Despieces de vigas, columnas y zapatas",
  ]) {
    out.push({ t: "T", l: "TEXTOS", x: 5.2, y: y2, h: 0.12, s: c.slice(0, 52) });
    y2 -= 0.29;
  }
  y2 -= 0.14;
  out.push({ t: "T", l: "TEXTOS", x: 5.2, y: y2, h: 0.18, s: "7 · ESPECIFICACIONES" });
  y2 -= 0.3;
  for (const c of [
    `Concreto ${CONCRETE.concretePSI} (f'c 21 MPa) a 28 días`,
    "Acero de refuerzo fy = 60000 psi (NTC 2289)",
    "Recubrimiento 5 cm cimentación · 4 cm interior",
    "Curado mínimo 7 días — resistividad y asentamiento",
    "Tolerancia vertical de columna: 1/500 de luz",
    "Recepción de acero por interventor antes de vaciado",
    "Esclerometría cada 50 m3 de concreto vaciado",
  ]) {
    out.push({ t: "T", l: "TEXTOS", x: 5.2, y: y2, h: 0.12, s: `· ${c}`.slice(0, 52) });
    y2 -= 0.29;
  }
  y2 -= 0.1;
  out.push({ t: "T", l: "TEXTOS", x: 5.2, y: y2, h: 0.13, s: "ESQUEMA DETERMINISTA — la numeración definitiva de" });
  out.push({ t: "T", l: "TEXTOS", x: 5.2, y: y2 - 0.24, h: 0.13, s: "refuerzo la diseña y FIRMA el ingeniero matriculado." });
  // Honestidad de alcance: los detalles S-04/S-05 están calibrados para
  // mampostería confinada. Otro sistema se DECLARA y su paquete propio
  // llega con su skill (timberframe/guadua, VIS C/F).
  if (sys !== "mamposteria_confinada" && sys !== "concreto") {
    out.push({ t: "T", l: "TEXTOS", x: 5.2, y: y2 - 0.52, h: 0.12, s: `NOTA: detalles S-04/S-05 esquemáticos de confinada — el` });
    out.push({ t: "T", l: "TEXTOS", x: 5.2, y: y2 - 0.76, h: 0.12, s: "despiece propio de este sistema llega en su skill." });
  }
  return out;
}

/** S-01 — PLANTA DE CIMENTACIÓN: zapatas + vigas corrida + retícula. */
export function cimentacionPrimitives(plan: FloorPlan): Prim[] {
  const out: Prim[] = [];
  const { width: W, depth: D } = plan.outline;
  const { vX, hY } = axesOf(plan);
  reticula(plan, out);
  // Vigas de cimentación corrida entre ejes (doble línea).
  const vb = 0.2;
  for (const y of hY) for (let i = 0; i < vX.length - 1; i++) {
    out.push({ t: "L", l: "ESTRUCTURA-CIMENTACION", x1: vX[i], y1: y - vb / 2, x2: vX[i + 1], y2: y - vb / 2 });
    out.push({ t: "L", l: "ESTRUCTURA-CIMENTACION", x1: vX[i], y1: y + vb / 2, x2: vX[i + 1], y2: y + vb / 2 });
  }
  for (const x of vX) for (let i = 0; i < hY.length - 1; i++) {
    out.push({ t: "L", l: "ESTRUCTURA-CIMENTACION", x1: x - vb / 2, y1: hY[i], x2: x - vb / 2, y2: hY[i + 1] });
    out.push({ t: "L", l: "ESTRUCTURA-CIMENTACION", x1: x + vb / 2, y1: hY[i], x2: x + vb / 2, y2: hY[i + 1] });
  }
  // Zapatas aisladas bajo cada cruce (discontinuas — van bajo placa).
  let nz = 0;
  for (const x of vX) for (const y of hY) {
    nz++;
    out.push({ t: "H", l: "ESTRUCTURA-CIMENTACION", x: x - 0.55, y: y - 0.55, w: 1.1, h: 1.1 });
    out.push({ t: "L", l: "ESTRUCTURA-CIMENTACION", x1: x - 0.55, y1: y - 0.55, x2: x + 0.55, y2: y + 0.55, dash: true, thin: true });
    out.push({ t: "L", l: "ESTRUCTURA-CIMENTACION", x1: x + 0.55, y1: y - 0.55, x2: x - 0.55, y2: y + 0.55, dash: true, thin: true });
    // EXCAVACIÓN por zapata (E.3.3): caja punteada 1.70 con su Df — el
    // revisor lee el volumen a remover sin abrir el corte.
    out.push({ t: "H", l: "TEXTOS", x: x - 0.85, y: y - 0.85, w: 1.7, h: 1.7 });
    out.push({ t: "T", l: "TEXTOS", x: x - 0.18, y: y + 0.62, h: 0.14, s: `Z-${nz}` });
  }
  // Cotas entre ejes (cadena inferior) + silueta de referencia.
  out.push({ t: "T", l: "TEXTOS", x: 0, y: -1.75, h: 0.16, s: "EXCAVACIÓN 1.70×1.70 POR ZAPATA · Df = 1.50 m — NSR-10 E.3.3 (mínimo hasta suelo firme)" });
  out.push({ t: "T", l: "TEXTOS", x: 0, y: -2.1, h: 0.16, s: "RELLENO COMPACTADO POR CAPAS DE 0.20 · PEDRESTAL 0.30×0.30 ZAPATA→NPT" });
  out.push({ t: "H", l: "ESTRUCTURA-LOSAS", x: 0, y: 0, w: W, h: D, });
  const xsChain = [0, ...vX, W];
  out.push({ t: "L", l: "COTAS", x1: 0, y1: -0.7, x2: W, y2: -0.7 });
  for (const x of xsChain) {
    out.push({ t: "L", l: "COTAS", x1: x - 0.07, y1: -0.77, x2: x + 0.07, y2: -0.63 });
  }
  for (let i = 0; i < xsChain.length - 1; i++) {
    const seg = xsChain[i + 1] - xsChain[i];
    if (seg > 0.3) out.push({ t: "T", l: "COTAS", x: (xsChain[i] + xsChain[i + 1]) / 2 - 0.16, y: -0.98, h: 0.16, s: seg.toFixed(2) });
  }
  // Notas del calculista a la derecha.
  const dl = deadLoads(plan);
  const cc = columnCheck(plan, dl.wPerM2, liveLoads(plan).weighted);
  const notes = [
    "NOTAS DE CIMENTACIÓN",
    `Zapatas aisladas ${CONCRETE.footing.pad.toFixed(2)}×${CONCRETE.footing.pad.toFixed(2)}×${CONCRETE.footing.thickness.toFixed(2)} m (${nz} u.)`,
    `Columna arranque ${cc.suggested} · Concreto ${CONCRETE.concretePSI}`,
    "Viga corrida 0.20×0.25 bajo muros portantes",
    "Descargar en suelo firme — verificar estudio de suelos (CTL)",
  ];
  notes.forEach((n, i) => out.push({ t: "T", l: "TEXTOS", x: W + 1.2, y: D - i * 0.4, h: i === 0 ? 0.2 : 0.15, s: n.slice(0, 46) }));
  out.push({ t: "T", l: "TEXTOS", x: 0, y: D + 2.4, h: 0.26, s: "PLANTA DE CIMENTACIÓN — ZAPATAS AISLADAS" });
  return out;
}

/** S-02 — PLANTA ESTRUCTURAL por nivel: columnas + vigas + placa. */
export function plantaEstructuralPrimitives(plan: FloorPlan, level = 0): Prim[] {
  const out: Prim[] = [];
  const { width: W, depth: D } = plan.outline;
  const { vX, hY } = axesOf(plan);
  reticula(plan, out);
  // Placa (silueta de losa del nivel).
  out.push({ t: "H", l: "ESTRUCTURA-LOSAS", x: 0, y: 0, w: W, h: D });
  // Columnas macizas en cruces.
  const col = CONCRETE.column.w;
  let nc = 0;
  for (const x of vX) for (const y of hY) {
    nc++;
    out.push({ t: "F", l: "ESTRUCTURA-COLUMNAS", x: x - col / 2, y: y - col / 2, w: col, h: col });
    out.push({ t: "T", l: "TEXTOS", x: x - 0.14, y: y + 0.22, h: 0.12, s: `C-${nc}` });
  }
  // Vigas en doble línea entre ejes.
  const vb = CONCRETE.beam.d;
  for (const y of hY) for (let i = 0; i < vX.length - 1; i++) {
    out.push({ t: "L", l: "ESTRUCTURA-VIGAS", x1: vX[i], y1: y - vb / 2, x2: vX[i + 1], y2: y - vb / 2 });
    out.push({ t: "L", l: "ESTRUCTURA-VIGAS", x1: vX[i], y1: y + vb / 2, x2: vX[i + 1], y2: y + vb / 2 });
  }
  for (const x of vX) for (let i = 0; i < hY.length - 1; i++) {
    out.push({ t: "L", l: "ESTRUCTURA-VIGAS", x1: x - vb / 2, y1: hY[i], x2: x - vb / 2, y2: hY[i + 1] });
    out.push({ t: "L", l: "ESTRUCTURA-VIGAS", x1: x + vb / 2, y1: hY[i], x2: x + vb / 2, y2: hY[i + 1] });
  }
  // Cotas entre ejes.
  const xsChain = [0, ...vX, W];
  out.push({ t: "L", l: "COTAS", x1: 0, y1: -0.7, x2: W, y2: -0.7 });
  for (const x of xsChain) out.push({ t: "L", l: "COTAS", x1: x - 0.07, y1: -0.77, x2: x + 0.07, y2: -0.63 });
  for (let i = 0; i < xsChain.length - 1; i++) {
    const seg = xsChain[i + 1] - xsChain[i];
    if (seg > 0.3) out.push({ t: "T", l: "COTAS", x: (xsChain[i] + xsChain[i + 1]) / 2 - 0.16, y: -0.98, h: 0.16, s: seg.toFixed(2) });
  }
  const notas = [
    `PLACA MACIZA e = ${CONCRETE.slab.thickness.toFixed(2)} m · ${nc} columnas ${col.toFixed(2)}×${col.toFixed(2)}`,
    `Vigas ${CONCRETE.beam.w.toFixed(2)}×${CONCRETE.beam.d.toFixed(2)} · Concreto ${CONCRETE.concretePSI}`,
    `NPT +${(level * plan.floorToFloor).toFixed(2)} m`,
  ];
  notas.forEach((n, i) => out.push({ t: "T", l: "TEXTOS", x: W + 1.2, y: D - i * 0.4, h: 0.15, s: n.slice(0, 46) }));
  out.push({ t: "T", l: "TEXTOS", x: 0, y: D + 2.4, h: 0.26, s: plan.levels > 1 ? `PLANTA ESTRUCTURAL NIVEL ${level + 1}` : "PLANTA ESTRUCTURAL" });
  return out;
}

/** S-03 — CORTE DE ESTRUCTURA completo (por la escalera — cutLines). */
export function seccionEstructuralPrimitives(plan: FloorPlan): Prim[] {
  const out: Prim[] = [];
  const L = "ESTRUCTURA-LOSAS";
  const { width: W } = plan.outline;
  const { vX } = axesOf(plan);
  const fft = plan.floorToFloor;
  const levels = Math.max(1, plan.levels);
  const totalH = fft * levels;
  const GROUND = -0.3;
  // Terreno + terrain hatch.
  out.push({ t: "L", l: L, x1: -0.6, y1: GROUND, x2: W + 0.6, y2: GROUND });
  for (let i = 0; i < Math.ceil((W + 1.2) / 0.25); i++) {
    const x = -0.6 + i * 0.25;
    out.push({ t: "L", l: L, x1: x, y1: GROUND, x2: x - 0.18, y2: GROUND - 0.22, thin: true });
  }
  // Por cada eje vertical: zapata + columna de piso a piso.
  for (const x of vX) {
    const pad = CONCRETE.footing.pad, th = CONCRETE.footing.thickness;
    out.push({ t: "F", l: "ESTRUCTURA-CIMENTACION", x: x - pad / 2, y: -1.4, w: pad, h: th });
    out.push({ t: "F", l: "ESTRUCTURA-COLUMNAS", x: x - CONCRETE.column.w / 2, y: -1.1, w: CONCRETE.column.w, h: totalH + 1.1 });
    out.push({ t: "L", l: "EJES", x1: x, y1: -1.8, x2: x, y2: totalH + 0.9, dash: true, thin: true });
  }
  // Placas (poché de losa) + vigas ocultas por nivel.
  for (let lvl = 0; lvl <= levels; lvl++) {
    const z = lvl * fft;
    out.push({ t: "F", l: L, x: -0.02, y: z, w: W + 0.04, h: 0.2 });
    if (lvl < levels) {
      out.push({ t: "T", l: "TEXTOS", x: -1.3, y: z + 0.55, h: 0.15, s: `+${z.toFixed(2)}` });
    }
  }
  // Vigas en perfil (rectángulo sobre cada eje en cada nivel).
  for (let lvl = 1; lvl <= levels; lvl++) {
    const z = lvl * fft;
    for (const x of vX) {
      out.push({ t: "H", l: "ESTRUCTURA-VIGAS", x: x - CONCRETE.beam.w / 2, y: z - CONCRETE.beam.d, w: CONCRETE.beam.w, h: CONCRETE.beam.d });
    }
  }
  // Parapeto/remate estructural (continúa el lenguaje de las fachadas).
  out.push({ t: "L", l: L, x1: 0, y1: totalH, x2: W, y2: totalH });
  out.push({ t: "L", l: L, x1: 0, y1: totalH + 0.45, x2: W, y2: totalH + 0.45 });
  out.push({ t: "L", l: L, x1: 0, y1: totalH, x2: 0, y2: totalH + 0.45 });
  out.push({ t: "L", l: L, x1: W, y1: totalH, x2: W, y2: totalH + 0.45 });
  // PROFUNDIDAD de cimentación (cadena izquierda: NPT → fondo de zapata).
  const xz = -1.1;
  out.push({ t: "L", l: "COTAS", x1: xz, y1: 0, x2: xz, y2: -1.7 });
  out.push({ t: "L", l: "COTAS", x1: xz - 0.07, y1: -0.07, x2: xz + 0.07, y2: 0.07 });
  out.push({ t: "L", l: "COTAS", x1: xz - 0.07, y1: -1.77, x2: xz + 0.07, y2: -1.63 });
  out.push({ t: "T", l: "COTAS", x: xz - 0.62, y: -0.85, h: 0.15, s: "Df=1.50", r: 90 });
    out.push({ t: "T", l: "TEXTOS", x: xz + 0.18, y: -0.9, h: 0.15, s: "EXCAVACIÓN 1.70×1.70 (E.3.3)" });
  out.push({ t: "T", l: "TEXTOS", x: -1.6, y: -2.15, h: 0.13, s: "NPT ±0.00" });
  // Cadenas de cotas VERTICALES (por nivel + total) — como el corte A-02.
  const xd = W + 1.4;
  out.push({ t: "L", l: "COTAS", x1: xd, y1: 0, x2: xd, y2: totalH });
  for (let lvl = 1; lvl <= levels; lvl++) {
    out.push({ t: "L", l: "COTAS", x1: xd - 0.07, y1: lvl * fft - 0.07, x2: xd + 0.07, y2: lvl * fft + 0.07 });
    out.push({ t: "L", l: "COTAS", x1: xd - 0.12, y1: lvl * fft, x2: xd - 0.28, y2: lvl * fft, thin: true });
    out.push({ t: "T", l: "COTAS", x: xd + 0.18, y: (lvl - 0.5) * fft, h: 0.16, s: fft.toFixed(2) });
  }
  out.push({ t: "L", l: "COTAS", x1: xd + 0.7, y1: 0, x2: xd + 0.7, y2: totalH });
  out.push({ t: "T", l: "COTAS", x: xd + 0.88, y: totalH / 2, h: 0.18, s: totalH.toFixed(2), r: 90 });
  // Cota horizontal entre ejes (cadena inferior).
  const xsChain = [0, ...vX, W];
  out.push({ t: "L", l: "COTAS", x1: 0, y1: -2.5, x2: W, y2: -2.5 });
  for (const x of xsChain) out.push({ t: "L", l: "COTAS", x1: x - 0.07, y1: -2.57, x2: x + 0.07, y2: -2.43 });
  for (let i = 0; i < xsChain.length - 1; i++) {
    const seg = xsChain[i + 1] - xsChain[i];
    if (seg > 0.3) out.push({ t: "T", l: "COTAS", x: (xsChain[i] + xsChain[i + 1]) / 2 - 0.16, y: -2.78, h: 0.16, s: seg.toFixed(2) });
  }
  // Notas del calculista + título.
  const notas = [
    `Columnas ${CONCRETE.column.w.toFixed(2)}×${CONCRETE.column.d.toFixed(2)} m en CADA cruce de ejes · ${vX.length} planos`,
    `Placas macizas e = ${CONCRETE.slab.thickness.toFixed(2)} m · vigas ${CONCRETE.beam.w.toFixed(2)}×${CONCRETE.beam.d.toFixed(2)} m`,
    `Zapatas ${CONCRETE.footing.pad.toFixed(2)}×${CONCRETE.footing.pad.toFixed(2)}×${CONCRETE.footing.thickness.toFixed(2)} m a −1.40 m`,
    "Ejes proyectados desde S-01/S-02 — correspondencia planta↔corte",
  ];
  notas.forEach((n, i) => out.push({ t: "T", l: "TEXTOS", x: 0, y: -4.4 - i * 0.34, h: 0.13, s: n.slice(0, 60) }));
  out.push({ t: "T", l: "TEXTOS", x: 0, y: totalH + 1.4, h: 0.26, s: "CORTE DE ESTRUCTURA — POR LA ESCALERA" });
  return out;
}

/** Detalle E1 — COLUMNA en sección (refuerzo esquemático). */
function detalleE1Columna(): Prim[] {
  const out: Prim[] = [];
  const s = CONCRETE.column.w; // 0.30 — dibujado a escala 5:1
  const k = 5, S = s * k, cx = 0.8, cy = 0.6;
  out.push({ t: "H", l: "ESTRUCTURA-COLUMNAS", x: cx, y: cy, w: S, h: S });
  out.push({ t: "H", l: "ESTRUCTURA-VIGAS", x: cx + 0.12, y: cy + 0.12, w: S - 0.24, h: S - 0.24 }); // estribo
  for (const [dx, dy] of [[0.12, 0.12], [S - 0.12, 0.12], [0.12, S - 0.12], [S - 0.12, S - 0.12]] as const) {
    out.push({ t: "C", l: "ESTRUCTURA-VIGAS", x: cx + dx, y: cy + dy, r: 0.06 }); // barra
  }
  out.push({ t: "T", l: "TEXTOS", x: cx + S + 0.25, y: cy + S - 0.1, h: 0.13, s: `4 Ø 5/8"` });
  out.push({ t: "T", l: "TEXTOS", x: cx + S + 0.25, y: cy + S - 0.35, h: 0.13, s: "Estribo Ø 1/4\" @ 0.15" });
  out.push({ t: "T", l: "TEXTOS", x: cx - 0.15, y: cy - 0.3, h: 0.13, s: `COL ${s.toFixed(2)}×${s.toFixed(2)} m (5:1)` });
  return out;
}

/** Detalle E2 — VIGA en elevación con estribos. */
function detalleE2Viga(): Prim[] {
  const out: Prim[] = [];
  const w = 1.6, d = 0.25, x = 0.3, y = 0.9;
  out.push({ t: "H", l: "ESTRUCTURA-VIGAS", x, y, w, h: d });
  out.push({ t: "L", l: "ESTRUCTURA-VIGAS", x1: x + w / 2, y1: y, x2: x + w / 2, y2: y + d, thin: true });
  // Estribos concentrados en extremos (convención: @0.10 en 1/4, @0.20 centro).
  for (let i = 0; i < 6; i++) {
    const xx = x + 0.08 + i * 0.14;
    out.push({ t: "L", l: "ESTRUCTURA-COLUMNAS", x1: xx, y1: y, x2: xx, y2: y + d, thin: true });
    out.push({ t: "L", l: "ESTRUCTURA-COLUMNAS", x1: x + w - 0.08 - i * 0.14, y1: y, x2: x + w - 0.08 - i * 0.14, y2: y + d, thin: true });
  }
  for (let i = 0; i < 5; i++) {
    const xx = x + w / 2 - 0.45 + i * 0.22;
    out.push({ t: "L", l: "ESTRUCTURA-COLUMNAS", x1: xx, y1: y, x2: xx, y2: y + d, thin: true });
  }
  out.push({ t: "T", l: "TEXTOS", x, y: y + d + 0.15, h: 0.13, s: "Ø 1/4\" @ 0.10 EXT · @ 0.20 CENTRO" });
  out.push({ t: "T", l: "TEXTOS", x, y: y - 0.28, h: 0.13, s: `VIGA 0.30×0.25 · NEG (-) 2Ø1/2" · POS (+) 2Ø5/8"` });
  return out;
}

/** Detalle E3 — UNIÓN VIGA-COLUMA (esquema de confinamiento). */
function detalleE3Union(): Prim[] {
  const out: Prim[] = [];
  out.push({ t: "F", l: "ESTRUCTURA-COLUMNAS", x: 0.9, y: 0, w: 0.3 * 4, h: 2.2 });
  out.push({ t: "H", l: "ESTRUCTURA-VIGAS", x: 0, y: 0.95, w: 2.1, h: 0.25 * 4 * 0.6 });
  out.push({ t: "H", l: "ESTRUCTURA-VIGAS", x: 0.6, y: 1.55, w: 1.5, h: 0.25 * 4 * 0.6 });
  // Estribos de confinamiento en el nudo (más densos).
  for (let i = 0; i < 5; i++) {
    out.push({ t: "L", l: "ESTRUCTURA-VIGAS", x1: 0.95 + i * 0.2, y1: 0.85, x2: 0.95 + i * 0.2, y2: 1.05, thin: true });
  }
  out.push({ t: "T", l: "TEXTOS", x: 0, y: 2.38, h: 0.13, s: "NUDA: estribos Ø1/4\" @ 0.10 (confinamiento NSR-10 C.21)" });
  out.push({ t: "T", l: "TEXTOS", x: 0, y: -0.28, h: 0.13, s: "UNIÓN VIGA-COLUMNA — ESQUEMA" });
  return out;
}

/** Detalle E4 — ZAPATA en sección con malla. */
function detalleE4Zapata(): Prim[] {
  const out: Prim[] = [];
  const pad = 1.1, th = 0.3, x = 0.6, y = 0.4;
  out.push({ t: "F", l: "ESTRUCTURA-CIMENTACION", x, y, w: pad, h: th });
  // Pedestal + columna arranque.
  out.push({ t: "F", l: "ESTRUCTURA-COLUMNAS", x: x + pad / 2 - 0.15, y: y + th, w: 0.3, h: 0.9 });
  // Malla en ambos sentidos (cruces).
  for (let i = 0; i <= 6; i++) {
    const xx = x + (i * pad) / 6;
    out.push({ t: "C", l: "ESTRUCTURA-VIGAS", x: xx, y: y + 0.08, r: 0.04 });
    out.push({ t: "C", l: "ESTRUCTURA-VIGAS", x: xx, y: y + th - 0.08, r: 0.04 });
  }
  out.push({ t: "T", l: "TEXTOS", x: x + pad + 0.25, y: y + th + 0.85, h: 0.13, s: `ZAPATA ${pad.toFixed(2)}×${pad.toFixed(2)}×${th.toFixed(2)} m` });
  out.push({ t: "T", l: "TEXTOS", x: x + pad + 0.25, y: y + th + 0.58, h: 0.13, s: "Malla Ø 3/8\" @ 0.20 AMBOS SENTIDOS" });
  out.push({ t: "T", l: "TEXTOS", x, y: -0.28, h: 0.13, s: "DESCANSA EN SUELO FIRME (q admisible del estudio)" });
  return out;
}

/** Cuadrícula 2×2 de cajas rotuladas (mismo patrón de la lámina A-07) —
 *  la composición que pasa el QA de llenado. */
function gridBoxes(boxes: Array<{ code: string; title: string; prims: Prim[] }>): Prim[] {
  const BW = 4.5, BH = 4.4;
  const out: Prim[] = [];
  boxes.forEach((b, i) => {
    const row = Math.floor(i / 2), col = i % 2;
    const x0 = col * (BW + 0.8), y0 = -row * (BH + 0.9);
    out.push({ t: "H", l: "ESTRUCTURA-LOSAS", x: x0, y: y0 - BH, w: BW, h: BH });
    out.push({ t: "C", l: "CORTE", x: x0 + 0.35, y: y0 - 0.35, r: 0.24 });
    out.push({ t: "T", l: "CORTE", x: x0 + 0.35 - b.code.length * 0.07, y: y0 - 0.42, h: 0.16, s: b.code });
    out.push({ t: "T", l: "TEXTOS", x: x0 + 0.75, y: y0 - 0.42, h: 0.15, s: b.title });
    // Escala del contenido a SU caja (sin deformar).
    const bb = primsBoundsOf(b.prims);
    const s = Math.min((BW - 0.8) / (bb.maxX - bb.minX), (BH - 1.0) / (bb.maxY - bb.minY));
    const dx = x0 + 0.4 + ((BW - 0.8) - (bb.maxX - bb.minX) * s) / 2;
    const dy = y0 - 0.8 - (bb.maxY - bb.minY) * s;
    for (const p of b.prims) {
      if (p.t === "L") out.push({ ...p, x1: dx + (p.x1 - bb.minX) * s, y1: dy + (p.y1 - bb.minY) * s, x2: dx + (p.x2 - bb.minX) * s, y2: dy + (p.y2 - bb.minY) * s });
      else if (p.t === "T") out.push({ ...p, x: dx + (p.x - bb.minX) * s, y: dy + (p.y - bb.minY) * s, h: p.h * Math.min(s, 1) });
      else if (p.t === "C") out.push({ ...p, x: dx + (p.x - bb.minX) * s, y: dy + (p.y - bb.minY) * s, r: p.r * s });
      else out.push({ ...p, x: dx + (p.x - bb.minX) * s, y: dy + (p.y - bb.minY) * s, w: p.w * s, h: p.h * s });
    }
  });
  return out;
}

/** S-04 — DETALLES E1…E4 en cuadrícula 2×2 (mismo patrón de la A-07). */
export function detallesEstructuralesPrimitives(): Prim[] {
  return gridBoxes([
    { code: "E1", title: "COLUMNA — SECCIÓN Y REFUERZO", prims: detalleE1Columna() },
    { code: "E2", title: "VIGA — ELEVACIÓN Y ESTRIBOS", prims: detalleE2Viga() },
    { code: "E3", title: "UNIÓN VIGA-COLUMNA", prims: detalleE3Union() },
    { code: "E4", title: "ZAPATA AISLADA — SECCIÓN", prims: detalleE4Zapata() },
  ]);
}
function primsBoundsOf(prims: Prim[]): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of prims) {
    if (p.t === "L") {
      minX = Math.min(minX, p.x1, p.x2); minY = Math.min(minY, p.y1, p.y2);
      maxX = Math.max(maxX, p.x1, p.x2); maxY = Math.max(maxY, p.y1, p.y2);
    } else if (p.t === "T") {
      minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x + p.s.length * p.h * 0.7); maxY = Math.max(maxY, p.y + p.h);
    } else if (p.t === "C") {
      minX = Math.min(minX, p.x - p.r); minY = Math.min(minY, p.y - p.r);
      maxX = Math.max(maxX, p.x + p.r); maxY = Math.max(maxY, p.y + p.r);
    } else {
      minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x + p.w); maxY = Math.max(maxY, p.y + p.h);
    }
  }
  return { minX, minY, maxX, maxY };
}

/** S-05 — DESPIECES: cuadros de vigas, columnas y zapatas por retícula,
 *  banco de barras y esquema de refuerzo — en cuadrícula 2×2 (QA de plot). */
export function despiecesPrimitives(plan: FloorPlan): Prim[] {
  if (plan.structure?.system === "acero_estructural") return despiecesAceroPrimitives(plan);
  const { vX, hY, labelsX, labelsY } = axesOf(plan);
  const W = plan.outline.width;
  const D = plan.outline.depth;
  const levels = Math.max(1, plan.levels ?? 1);
  const fft = plan.floorToFloor || 2.8;
  const BAR_LEN = 6.0; // largo comercial estándar en Colombia (m)
  const LAP = 0.45;    // traslapo mínimo NSR-10 >= 40·db (m)

  // Conteo real de vigas (perimetrales + interiores) y columnas (cruces X×Y)
  const nCols = vX.length * hY.length;
  const beamLensX = hY.length; // número de vigas continuas en X (largo W)
  const beamLensY = vX.length; // número de vigas continuas en Y (largo D)
  const totalVigasN = (beamLensX + beamLensY) * (levels + 1); // +1 por cimentación

  // Helper: cantidad de varillas comerciales de 6.00 m y traslapos para una longitud L
  const barPlan = (L: number) => {
    if (L <= BAR_LEN) return { tramos: 1, traslapos: 0, mlPorBarra: L };
    const tramos = Math.ceil((L - LAP) / (BAR_LEN - LAP));
    const traslapos = tramos - 1;
    return { tramos, traslapos, mlPorBarra: L + traslapos * LAP };
  };

  const boxL = (arr: Prim[], l: string, x: number, y: number, w: number, h: number) => {
    arr.push(
      { t: "L", l, x1: x, y1: y, x2: x + w, y2: y },
      { t: "L", l, x1: x + w, y1: y, x2: x + w, y2: y + h },
      { t: "L", l, x1: x + w, y1: y + h, x2: x, y2: y + h },
      { t: "L", l, x1: x, y1: y + h, x2: x, y2: y },
    );
  };

  // ── CAJA 1: ELEVACIÓN LONGITUDINAL DE VIGA TIPO (LARGO REAL W) + TRASLAPOS 6m + SECCIÓN ──
  const b1: Prim[] = [];
  const scaleL = Math.min(3.4 / Math.max(W, 4), 0.55);
  const drawW = W * scaleL;
  const vH = 0.65;
  const vY = 1.1;
  // Contorno de concreto de la viga
  boxL(b1, "ESTRUCTURA-VIGAS", 0, vY, drawW, vH);
  // Barras longitudinales superior e inferior (capa S-ACERO-LONG rojo)
  b1.push({ t: "L", l: "S-ACERO-LONG", x1: 0.08, y1: vY + 0.10, x2: drawW - 0.08, y2: vY + 0.10 });
  b1.push({ t: "L", l: "S-ACERO-LONG", x1: 0.08, y1: vY + vH - 0.10, x2: drawW - 0.08, y2: vY + vH - 0.10 });
  // Traslapos físicos si W > 6.00 m (capa S-ACERO-TRASLAPO amarillo)
  const bpW = barPlan(W);
  if (bpW.traslapos > 0) {
    for (let k = 1; k <= bpW.traslapos; k++) {
      const tx = ((k * (BAR_LEN - LAP)) / W) * drawW;
      const tLen = Math.max(0.22, (LAP / W) * drawW);
      b1.push({ t: "L", l: "S-ACERO-TRASLAPO", x1: tx, y1: vY + 0.15, x2: Math.min(drawW - 0.1, tx + tLen), y2: vY + 0.15, dash: true });
      b1.push({ t: "L", l: "S-ACERO-TRASLAPO", x1: tx, y1: vY + vH - 0.15, x2: Math.min(drawW - 0.1, tx + tLen), y2: vY + vH - 0.15, dash: true });
      b1.push({ t: "T", l: "S-DESPIECE", x: Math.min(tx, drawW - 1.4), y: vY + vH + 0.12, h: 0.095, s: `TRASLAPO Lt=${LAP.toFixed(2)}m` });
    }
  }
  // Flejes cerrados @0.10m en zonas de confinamiento (0.60m) y @0.20m en centro (capa S-ACERO-ESTRIBOS cyan)
  const confW = Math.min(0.60 * scaleL, drawW * 0.22);
  for (let x = 0.08; x <= drawW - 0.08; ) {
    const inConf = x <= confW || x >= drawW - confW;
    b1.push({ t: "L", l: "S-ACERO-ESTRIBOS", x1: x, y1: vY + 0.07, x2: x, y2: vY + vH - 0.07 });
    x += inConf ? 0.08 : 0.16;
  }
  b1.push({ t: "T", l: "S-DESPIECE", x: 0, y: vY + vH + 0.34, h: 0.12, s: `VIGA L=${W.toFixed(2)}m · 4Ø3/8" (Var. 6m · ${bpW.traslapos} trasl.)` });
  b1.push({ t: "T", l: "S-DESPIECE", x: 0, y: vY - 0.44, h: 0.10, s: `Est. Ø1/4" @0.10/@0.20 · Gancho 135°` });
  // Sección transversal acotada 0.20×0.25 m
  const sx = drawW + 0.45;
  boxL(b1, "ESTRUCTURA-VIGAS", sx, vY, 0.55, 0.65);
  boxL(b1, "S-ACERO-ESTRIBOS", sx + 0.08, vY + 0.08, 0.39, 0.49);
  for (const [cx, cy] of [[sx + 0.12, vY + 0.12], [sx + 0.43, vY + 0.12], [sx + 0.12, vY + 0.53], [sx + 0.43, vY + 0.53]]) {
    b1.push({ t: "C", l: "S-ACERO-LONG", x: cx, y: cy, r: 0.03 });
  }
  b1.push({ t: "T", l: "S-DESPIECE", x: sx, y: vY - 0.22, h: 0.10, s: "SECC 0.20×0.25" });

  // ── CAJA 2: ELEVACIÓN LONGITUDINAL DE COLUMNA TIPO + PATAS EN L + TRASLAPOS + SECCIÓN ──
  const b2: Prim[] = [];
  const totalH = fft * levels;
  const drawH = 2.4;
  const colDrawW = 0.48;
  boxL(b2, "ESTRUCTURA-COLUMNAS", 0.4, 0.2, colDrawW, drawH);
  // Barras longitudinales + patas en L en base (0.30 m)
  b2.push({ t: "L", l: "S-ACERO-LONG", x1: 0.15, y1: 0.24, x2: 0.48, y2: 0.24 });
  b2.push({ t: "L", l: "S-ACERO-LONG", x1: 0.48, y1: 0.24, x2: 0.48, y2: 0.2 + drawH - 0.06 });
  b2.push({ t: "L", l: "S-ACERO-LONG", x1: 0.4 + colDrawW - 0.08, y1: 0.24, x2: 0.4 + colDrawW + 0.25, y2: 0.24 });
  b2.push({ t: "L", l: "S-ACERO-LONG", x1: 0.4 + colDrawW - 0.08, y1: 0.24, x2: 0.4 + colDrawW - 0.08, y2: 0.2 + drawH - 0.06 });
  // Estribos @0.10 en confinamiento y @0.15 en centro
  for (let y = 0.30; y <= 0.2 + drawH - 0.10; ) {
    const inConf = y < 0.70 || y > 0.2 + drawH - 0.50;
    b2.push({ t: "L", l: "S-ACERO-ESTRIBOS", x1: 0.46, y1: y, x2: 0.4 + colDrawW - 0.06, y2: y });
    y += inConf ? 0.07 : 0.13;
  }
  // Traslapo en arranque de piso 2 si hay 2 pisos
  if (levels > 1) {
    const midY = 0.2 + drawH / 2;
    b2.push({ t: "L", l: "S-ACERO-TRASLAPO", x1: 0.52, y1: midY, x2: 0.52, y2: midY + 0.30, dash: true });
    b2.push({ t: "T", l: "S-DESPIECE", x: 1.05, y: midY + 0.10, h: 0.10, s: `Traslapo P2 Lt=${LAP.toFixed(2)}m` });
  }
  b2.push({ t: "T", l: "S-DESPIECE", x: 1.05, y: 2.35, h: 0.12, s: `COLUMNA CONFIN. (${nCols} u.) H=${totalH.toFixed(2)}m` });
  b2.push({ t: "T", l: "S-DESPIECE", x: 1.05, y: 2.08, h: 0.10, s: `4Ø3/8" · Patas L=0.30m en zapata` });
  b2.push({ t: "T", l: "S-DESPIECE", x: 1.05, y: 1.84, h: 0.10, s: `Est. Ø1/4" @0.10m (0.60m) / @0.15m centro` });
  b2.push({ t: "T", l: "S-DESPIECE", x: 1.05, y: 1.60, h: 0.10, s: `Recubrimiento 2.5 cm · Gancho 135°` });
  // Sección transversal 0.15×0.20 m
  boxL(b2, "ESTRUCTURA-COLUMNAS", 1.2, 0.35, 0.45, 0.55);
  boxL(b2, "S-ACERO-ESTRIBOS", 1.27, 0.42, 0.31, 0.41);
  for (const [cx, cy] of [[1.31, 0.46], [1.54, 0.46], [1.31, 0.79], [1.54, 0.79]]) {
    b2.push({ t: "C", l: "S-ACERO-LONG", x: cx, y: cy, r: 0.025 });
  }
  b2.push({ t: "T", l: "S-DESPIECE", x: 1.15, y: 0.15, h: 0.10, s: "SECC 0.15×0.20" });

  // ── CAJA 3: CUADRO TOTAL DE DESPIECE DE ACERO (CURADURÍA · VARILLAS 6.00 m + ALAMBRE #18) ──
  const bpD = barPlan(D);
  const mlVigLong = (beamLensX * bpW.mlPorBarra + beamLensY * bpD.mlPorBarra) * 4 * (levels + 1);
  const mlColLong = nCols * 4 * (totalH + 0.30 + (levels > 1 ? LAP : 0));
  const estVigCant = Math.round(((beamLensX * W + beamLensY * D) / 0.16) * (levels + 1));
  const estColCant = Math.round((nCols * totalH) / 0.13);
  const mlEstVig = estVigCant * 0.82; // perímetro fleje 0.15×0.20 + ganchos 135°
  const mlEstCol = estColCant * 0.68; // perímetro fleje 0.10×0.15 + ganchos 135°
  const mlZapParr = nCols * 12 * 0.90; // parrilla 6+6 Ø3/8" por zapata
  const kg38 = (mlVigLong + mlColLong + mlZapParr) * 0.56;
  const kg14 = (mlEstVig + mlEstCol) * 0.25;
  const totalKg = kg38 + kg14;
  const alambreKg = Math.max(5, Math.round(totalKg * 0.015 * 10) / 10);

  const b3: Prim[] = [];
  tabla(b3, 0, 0, `BANCO DE BARRAS (VARILLA 6.00 m)`,
    ["M.", "ELEMENTO", "Ø", "ML", "KG", "V6m"],
    [
      ["M1", `Vigas (${totalVigasN})`, `3/8"`, mlVigLong.toFixed(0), (mlVigLong * 0.56).toFixed(0), String(Math.ceil(mlVigLong / BAR_LEN))],
      ["M2", `Cols (${nCols})`, `3/8"`, mlColLong.toFixed(0), (mlColLong * 0.56).toFixed(0), String(Math.ceil(mlColLong / BAR_LEN))],
      ["M3", `Zapatas (${nCols})`, `3/8"`, mlZapParr.toFixed(0), (mlZapParr * 0.56).toFixed(0), String(Math.ceil(mlZapParr / BAR_LEN))],
      ["M4", `Est. Vig.`, `1/4"`, mlEstVig.toFixed(0), (mlEstVig * 0.25).toFixed(0), String(Math.ceil(mlEstVig / BAR_LEN))],
      ["M5", `Est. Col.`, `1/4"`, mlEstCol.toFixed(0), (mlEstCol * 0.25).toFixed(0), String(Math.ceil(mlEstCol / BAR_LEN))],
      ["TT", `Alamb.#18 ${alambreKg}k`, "-", (mlVigLong + mlColLong + mlZapParr + mlEstVig + mlEstCol).toFixed(0), totalKg.toFixed(0), String(Math.ceil((mlVigLong + mlColLong + mlZapParr) / BAR_LEN) + Math.ceil((mlEstVig + mlEstCol) / BAR_LEN))],
    ],
    [0.55, 1.65, 0.58, 0.68, 0.68, 0.62],
  );

  // ── CAJA 4: TABLA DE EJES DE VIGAS Y NOTAS NORMATIVAS CURADURÍA ──
  const vigasRows: string[][] = [];
  let nv = 0;
  hY.forEach((_y, yi) => {
    nv++;
    vigasRows.push([`VX-${nv}`, `Eje ${labelsY[yi]} (${labelsX[0]}-${labelsX[labelsX.length - 1]})`, `${W.toFixed(2)}m`, `4Ø3/8"`, `${bpW.traslapos} trasl.`]);
  });
  vX.forEach((_x, xi) => {
    nv++;
    vigasRows.push([`VY-${nv}`, `Eje ${labelsX[xi]} (${labelsY[0]}-${labelsY[labelsY.length - 1]})`, `${D.toFixed(2)}m`, `4Ø3/8"`, `${bpD.traslapos} trasl.`]);
  });
  const b4: Prim[] = [];
  tabla(b4, 0, 0, `VIGAS CONTINUAS (${nv} ejes × ${levels + 1} niv.)`,
    ["ID", "EJE", "L(m)", "ACERO", "TRASL."],
    vigasRows.slice(0, 7),
    [0.68, 1.55, 0.78, 0.85, 0.90],
  );
  b4.push({ t: "T", l: "S-DESPIECE", x: 0, y: -3.6, h: 0.12, s: "NSR-10 Título E · fy=420 MPa · f'c=21 MPa · Varilla 6.00 m" });
  b4.push({ t: "T", l: "S-DESPIECE", x: 0, y: -3.85, h: 0.12, s: "Alambre recocido #18 en todos los cruces y traslapos." });

  return gridBoxes([
    { code: "V", title: `DESPIECE DE VIGAS (6.00 m + TRASLAPOS)`, prims: b1 },
    { code: "C", title: `DESPIECE DE COLUMNAS (${nCols} u. · PATAS L)`, prims: b2 },
    { code: "T", title: `BANCO DE BARRAS Y PEDIDO (CURADURÍA)`, prims: b3 },
    { code: "E", title: `EJES DE VIGAS Y ESPECIFICACIONES NSR-10`, prims: b4 },
  ]);
}

/** S-05 (Skill 3 · Título F) — DESPIECE DE ACERO: perfiles, longitudes, pesos,
 *  placas base y cimentación por eje. La numeración DEFINITIVA la diseña y
 *  firma el ingeniero matriculado. */
function despiecesAceroPrimitives(plan: FloorPlan): Prim[] {
  const { vX, hY } = axesOf(plan);
  const W = plan.outline.width;
  const D = plan.outline.depth;
  const levels = Math.max(1, plan.levels ?? 1);
  const fft = plan.floorToFloor || 2.8;
  const nCols = vX.length * hY.length;
  const colKg = Math.round(STEEL_KG_M.column * 10) / 10, vigKg = Math.round(STEEL_KG_M.beam * 10) / 10, rioKg = Math.round(STEEL_KG_M.brace * 100) / 100;
  const lenCol = Math.round(nCols * fft * levels * 100) / 100;
  const lenVig = Math.round((hY.length * W + vX.length * D) * levels * 100) / 100;
  const nRio = 2 * Math.max(0, vX.length - 1) + 2 * Math.max(0, hY.length - 1);
  const lenRio = Math.round(nRio * levels * Math.hypot(Math.min(W, D) / Math.max(1, Math.min(vX.length, hY.length) - 1), fft - 0.45) * 100) / 100;
  const totKg = Math.round(lenCol * STEEL_KG_M.column + lenVig * STEEL_KG_M.beam + lenRio * STEEL_KG_M.brace);
  const b1: Prim[] = [], b2: Prim[] = [], b3: Prim[] = [], b4: Prim[] = [];
  tabla(b1, 0, 0, `DESPIECE DE PERFILES — TOTAL ${totKg.toLocaleString("es-CO")} kg (${(totKg / 1000).toFixed(1)} t)`,
    ["PERFIL", "n", "L (m)", "kg/m", "kg"],
    [
      ["Columna I 160×160×8×12", String(nCols * levels), String(lenCol), String(colKg), String(Math.round(lenCol * STEEL_KG_M.column))],
      ["Viga I 200×100×6×9", String((vX.length + hY.length) * levels), String(lenVig), String(vigKg), String(Math.round(lenVig * STEEL_KG_M.beam))],
      ["Riostra L 50×50×5", String(nRio * levels), String(lenRio), String(rioKg), String(Math.round(lenRio * STEEL_KG_M.brace))],
    ], [1.95, 0.5, 0.8, 0.6, 0.8]);
  tabla(b2, 0, 0, "UNIONES Y PLACAS",
    ["ELEMENTO", "DIMENSIÓN", "n", "PERNOS"],
    [
      ["Placa base", "220×220 e=12", String(nCols), "2 anclajes A325 Ø5/8"],
      ["Pletina de riostra", "260×260 e=8", String(nRio * levels * 2), "2 A325 Ø5/8 c/u"],
      ["Unión viga-columna", "articulada (F.4)", String((vX.length * hY.length) * levels), "según diseño"],
    ], [1.5, 1.25, 0.6, 1.5]);
  const ped = CONCRETE.pedestal;
  tabla(b3, 0, 0, "CIMENTACIÓN Y LOSAS",
    ["ELEMENTO", "DIMENSIÓN", "n / área", "NOTA"],
    [
      ["Zapata de concreto", `${ped.pad}×${ped.pad}×${ped.thickness}`, String(nCols), "21 MPa"],
      ["Pedestal", "0.30×0.30×" + ped.height, String(nCols), "21 MPa"],
      ["Losa sobre deck", `e=${STEEL.deck.thickness * 100} cm`, `${Math.round(W * D * levels)} m²`, "malla electrosoldada"],
    ], [1.5, 1.35, 1.0, 1.0]);
  b4.push({ t: "T", l: "S-DESPIECE", x: 0, y: 0, h: 0.12, s: `Retícula ${vX.length} ejes en X × ${hY.length} ejes en Y · ${levels} nivel(es) · altura piso a piso ${fft.toFixed(2)} m` });
  b4.push({ t: "T", l: "S-DESPIECE", x: 0, y: -0.25, h: 0.12, s: `Luces: X ${vX.slice(1).map((v, i) => (v - vX[i]).toFixed(2)).join(" · ") || "—"} m · Y ${hY.slice(1).map((v, i) => (v - hY[i]).toFixed(2)).join(" · ") || "—"} m` });
  b4.push({ t: "T", l: "S-DESPIECE", x: 0, y: -3.6, h: 0.12, s: "NSR-10 Título F · Acero ASTM A36 · uniones articuladas con pletinas y pernos A325 (F.4)" });
  b4.push({ t: "T", l: "S-DESPIECE", x: 0, y: -3.85, h: 0.12, s: "Predimensionamiento: la sección definitiva y el diseño sismo-resistente los firma el ingeniero." });
  return gridBoxes([
    { code: "P", title: "DESPIECE DE PERFILES", prims: b1 },
    { code: "U", title: "UNIONES Y PLACAS", prims: b2 },
    { code: "C", title: "CIMENTACIÓN Y LOSAS", prims: b3 },
    { code: "E", title: "RETÍCULA Y ESPECIFICACIONES NSR-10 TÍTULO F", prims: b4 },
  ]);
}
