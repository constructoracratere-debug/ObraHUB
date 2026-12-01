/**
 * 🌿 5 plantillas con propósito para Skill 0.0 Freestyle:
 *  1. Umbral Tibabuyes en V (6×4 m, Guadua G.12)
 *  2. Paradero Urbano en Guadua (5×2.4 m)
 *  3. Kiosko Comunitario en Timberframe (6×6 m)
 *  4. Gradería Cubierta en Steelframe (8×4 m)
 *  5. Centro Comunitario con Cerchas Pratt (10×6 m, Mixto)
 */

import { sanitizeFreestyle, type FreestyleModel } from "./schema";

const G_COL = { kind: "guadua_hueca" as const, d: 0.12, t: 0.015 };
const G_VIG = { kind: "guadua_hueca" as const, d: 0.12, t: 0.015 };
const M_COL = { kind: "madera_rect" as const, w: 0.15, h: 0.15 };
const M_VIG = { kind: "madera_rect" as const, w: 0.12, h: 0.22 };
const S_COL = { kind: "acero_i" as const, d: 0.18, b: 0.14, tw: 0.007, tf: 0.011 };
const S_VIG = { kind: "acero_i" as const, d: 0.20, b: 0.12, tw: 0.006, tf: 0.010 };
const S_RIO = { kind: "acero_tubo" as const, w: 0.08, h: 0.08, t: 0.004 };

export function templateUmbralV(): FreestyleModel {
  // 3 pórticos en V a x = 0.5, 3.0, 5.5 m (largo 6m × ancho 4m)
  const nodes: FreestyleModel["nodes"] = [];
  const members: FreestyleModel["members"] = [];
  const xs = [0.5, 3.0, 5.5];
  xs.forEach((x, i) => {
    const k = i + 1;
    nodes.push(
      { id: `B${k}`, x, y: 2.0, z: 0, role: "apoyo" },
      { id: `TS${k}`, x, y: 0.4, z: 3.1, role: "alero" },
      { id: `TN${k}`, x, y: 3.6, z: 3.4, role: "alero" },
    );
    members.push(
      { id: `P${k}S`, from: `B${k}`, to: `TS${k}`, role: "columna", material: "guadua", profile: G_COL },
      { id: `P${k}N`, from: `B${k}`, to: `TN${k}`, role: "columna", material: "guadua", profile: G_COL },
      { id: `V${k}`, from: `TS${k}`, to: `TN${k}`, role: "viga", material: "guadua", profile: G_VIG },
    );
  });
  // Vigas longitudinales y correas
  for (let i = 1; i < xs.length; i++) {
    members.push(
      { id: `LS${i}`, from: `TS${i}`, to: `TS${i + 1}`, role: "correa", material: "guadua", profile: G_VIG },
      { id: `LN${i}`, from: `TN${i}`, to: `TN${i + 1}`, role: "correa", material: "guadua", profile: G_VIG },
    );
  }
  return sanitizeFreestyle({
    name: "Umbral Tibabuyes — Módulo 6×4 m en V",
    system: "guadua",
    typology: "umbral",
    description: "Pabellón umbral con 3 pórticos de columnas en V en guadua G.12, dados de concreto, pletinas A36 y cubierta inclinada con esterilla.",
    nodes,
    members,
    surfaces: [
      { id: "EST1", kind: "esterilla", corners: [[0, 0.2, 3.15], [6, 0.2, 3.15], [6, 3.8, 3.45], [0, 3.8, 3.45]], thickness: 0.03, material: "Esterilla de guadua" },
      { id: "CUB1", kind: "cubierta", corners: [[0, 0.1, 3.22], [6, 0.1, 3.22], [6, 3.9, 3.52], [0, 3.9, 3.52]], thickness: 0.05, material: "Cubierta termoacústica" },
      { id: "PAN1", kind: "panel", corners: [[3.0, 2.0, 0.8], [5.4, 2.0, 0.8], [5.4, 2.0, 2.3], [3.0, 2.0, 2.3]], thickness: 0.04, material: "Panel informativo" },
    ],
  });
}

export function templateParadero(): FreestyleModel {
  return sanitizeFreestyle({
    name: "Paradero Urbano en Guadua 5×2.4 m",
    system: "guadua",
    typology: "paradero",
    description: "Paradero con columnas inclinadas en guadua, cubierta en voladizo y panel posterior.",
    nodes: [
      { id: "B1", x: 0.6, y: 0.4, z: 0, role: "apoyo" },
      { id: "B2", x: 2.5, y: 0.4, z: 0, role: "apoyo" },
      { id: "B3", x: 4.4, y: 0.4, z: 0, role: "apoyo" },
      { id: "T1", x: 0.6, y: 0.4, z: 2.6, role: "nudo" },
      { id: "T2", x: 2.5, y: 0.4, z: 2.6, role: "nudo" },
      { id: "T3", x: 4.4, y: 0.4, z: 2.6, role: "nudo" },
      { id: "A1", x: 0.6, y: 2.4, z: 2.9, role: "alero" },
      { id: "A2", x: 2.5, y: 2.4, z: 2.9, role: "alero" },
      { id: "A3", x: 4.4, y: 2.4, z: 2.9, role: "alero" },
    ],
    members: [
      { id: "C1", from: "B1", to: "T1", role: "columna", material: "guadua", profile: G_COL },
      { id: "C2", from: "B2", to: "T2", role: "columna", material: "guadua", profile: G_COL },
      { id: "C3", from: "B3", to: "T3", role: "columna", material: "guadua", profile: G_COL },
      { id: "R1", from: "B1", to: "A1", role: "diagonal", material: "guadua", profile: G_VIG },
      { id: "R2", from: "B2", to: "A2", role: "diagonal", material: "guadua", profile: G_VIG },
      { id: "R3", from: "B3", to: "A3", role: "diagonal", material: "guadua", profile: G_VIG },
      { id: "V1", from: "T1", to: "A1", role: "par", material: "guadua", profile: G_VIG },
      { id: "V2", from: "T2", to: "A2", role: "par", material: "guadua", profile: G_VIG },
      { id: "V3", from: "T3", to: "A3", role: "par", material: "guadua", profile: G_VIG },
      { id: "L1", from: "T1", to: "T2", role: "correa", material: "guadua", profile: G_VIG },
      { id: "L2", from: "T2", to: "T3", role: "correa", material: "guadua", profile: G_VIG },
      { id: "L3", from: "A1", to: "A2", role: "correa", material: "guadua", profile: G_VIG },
      { id: "L4", from: "A2", to: "A3", role: "correa", material: "guadua", profile: G_VIG },
    ],
    surfaces: [
      { id: "CUB1", kind: "cubierta", corners: [[0.2, 0.2, 2.65], [4.8, 0.2, 2.65], [4.8, 2.5, 2.95], [0.2, 2.5, 2.95]], thickness: 0.05, material: "Cubierta teja liviana" },
    ],
  });
}

export function templateKioskoTimber(): FreestyleModel {
  return sanitizeFreestyle({
    name: "Kiosko Comunitario Timberframe 6×6 m",
    system: "timberframe",
    typology: "kiosko",
    description: "Kiosko de madera estructural con herrajes U galvanizados, 4 columnas perimetrales y cubierta piramidal.",
    nodes: [
      { id: "B1", x: 0.5, y: 0.5, z: 0, role: "apoyo" },
      { id: "B2", x: 5.5, y: 0.5, z: 0, role: "apoyo" },
      { id: "B3", x: 5.5, y: 5.5, z: 0, role: "apoyo" },
      { id: "B4", x: 0.5, y: 5.5, z: 0, role: "apoyo" },
      { id: "T1", x: 0.5, y: 0.5, z: 2.8, role: "nudo" },
      { id: "T2", x: 5.5, y: 0.5, z: 2.8, role: "nudo" },
      { id: "T3", x: 5.5, y: 5.5, z: 2.8, role: "nudo" },
      { id: "T4", x: 0.5, y: 5.5, z: 2.8, role: "nudo" },
      { id: "C0", x: 3.0, y: 3.0, z: 4.3, role: "cumbrera" },
    ],
    members: [
      { id: "COL1", from: "B1", to: "T1", role: "columna", material: "madera", profile: M_COL },
      { id: "COL2", from: "B2", to: "T2", role: "columna", material: "madera", profile: M_COL },
      { id: "COL3", from: "B3", to: "T3", role: "columna", material: "madera", profile: M_COL },
      { id: "COL4", from: "B4", to: "T4", role: "columna", material: "madera", profile: M_COL },
      { id: "V1", from: "T1", to: "T2", role: "viga", material: "madera", profile: M_VIG },
      { id: "V2", from: "T2", to: "T3", role: "viga", material: "madera", profile: M_VIG },
      { id: "V3", from: "T3", to: "T4", role: "viga", material: "madera", profile: M_VIG },
      { id: "V4", from: "T4", to: "T1", role: "viga", material: "madera", profile: M_VIG },
      { id: "P1", from: "T1", to: "C0", role: "par", material: "madera", profile: M_VIG },
      { id: "P2", from: "T2", to: "C0", role: "par", material: "madera", profile: M_VIG },
      { id: "P3", from: "T3", to: "C0", role: "par", material: "madera", profile: M_VIG },
      { id: "P4", from: "T4", to: "C0", role: "par", material: "madera", profile: M_VIG },
    ],
    surfaces: [
      { id: "CUB1", kind: "cubierta", corners: [[0, 0, 2.85], [6, 0, 2.85], [6, 6, 2.85], [0, 6, 2.85]], thickness: 0.06, material: "Teja de barro sobre entablado" },
    ],
  });
}

export function templateGradasSteel(): FreestyleModel {
  return sanitizeFreestyle({
    name: "Gradería Cubierta Steelframe 8×4 m",
    system: "steelframe",
    typology: "gradas",
    description: "Gradería metálica de 3 niveles con pórticos en perfil I A36, cartelas empernadas y cubierta en voladizo.",
    nodes: [
      { id: "B1", x: 0.5, y: 0.4, z: 0, role: "apoyo" },
      { id: "B2", x: 4.0, y: 0.4, z: 0, role: "apoyo" },
      { id: "B3", x: 7.5, y: 0.4, z: 0, role: "apoyo" },
      { id: "T1", x: 0.5, y: 0.4, z: 3.6, role: "nudo" },
      { id: "T2", x: 4.0, y: 0.4, z: 3.6, role: "nudo" },
      { id: "T3", x: 7.5, y: 0.4, z: 3.6, role: "nudo" },
      { id: "A1", x: 0.5, y: 4.0, z: 4.2, role: "alero" },
      { id: "A2", x: 4.0, y: 4.0, z: 4.2, role: "alero" },
      { id: "A3", x: 7.5, y: 4.0, z: 4.2, role: "alero" },
    ],
    members: [
      { id: "SC1", from: "B1", to: "T1", role: "columna", material: "acero", profile: S_COL },
      { id: "SC2", from: "B2", to: "T2", role: "columna", material: "acero", profile: S_COL },
      { id: "SC3", from: "B3", to: "T3", role: "columna", material: "acero", profile: S_COL },
      { id: "SV1", from: "T1", to: "A1", role: "viga", material: "acero", profile: S_VIG },
      { id: "SV2", from: "T2", to: "A2", role: "viga", material: "acero", profile: S_VIG },
      { id: "SV3", from: "T3", to: "A3", role: "viga", material: "acero", profile: S_VIG },
      { id: "SL1", from: "T1", to: "T2", role: "correa", material: "acero", profile: S_RIO },
      { id: "SL2", from: "T2", to: "T3", role: "correa", material: "acero", profile: S_RIO },
      { id: "SL3", from: "A1", to: "A2", role: "correa", material: "acero", profile: S_RIO },
      { id: "SL4", from: "A2", to: "A3", role: "correa", material: "acero", profile: S_RIO },
    ],
    surfaces: [
      { id: "GR1", kind: "grada", corners: [[0.4, 2.8, 0.45], [7.6, 2.8, 0.45], [7.6, 3.6, 0.45], [0.4, 3.6, 0.45]], thickness: 0.12, material: "Grada concreto 1" },
      { id: "GR2", kind: "grada", corners: [[0.4, 1.8, 0.90], [7.6, 1.8, 0.90], [7.6, 2.6, 0.90], [0.4, 2.6, 0.90]], thickness: 0.12, material: "Grada concreto 2" },
      { id: "GR3", kind: "grada", corners: [[0.4, 0.8, 1.35], [7.6, 0.8, 1.35], [7.6, 1.6, 1.35], [0.4, 1.6, 1.35]], thickness: 0.12, material: "Grada concreto 3" },
      { id: "CUB1", kind: "cubierta", corners: [[0.2, 0.2, 3.65], [7.8, 0.2, 3.65], [7.8, 4.1, 4.25], [0.2, 4.1, 4.25]], thickness: 0.05, material: "Cubierta metálica standing seam" },
    ],
  });
}

export function templateCentroComunitario(): FreestyleModel {
  const nodes: FreestyleModel["nodes"] = [];
  const members: FreestyleModel["members"] = [];
  const xs = [0.5, 3.5, 6.5, 9.5];
  xs.forEach((x, i) => {
    const k = i + 1;
    nodes.push(
      { id: `BS${k}`, x, y: 0.5, z: 0, role: "apoyo" },
      { id: `BN${k}`, x, y: 5.5, z: 0, role: "apoyo" },
      { id: `TS${k}`, x, y: 0.5, z: 3.0, role: "nudo" },
      { id: `TN${k}`, x, y: 5.5, z: 3.0, role: "nudo" },
      { id: `TC${k}`, x, y: 3.0, z: 3.0, role: "nudo" },
      { id: `CU${k}`, x, y: 3.0, z: 4.4, role: "cumbrera" },
    );
    members.push(
      { id: `CS${k}`, from: `BS${k}`, to: `TS${k}`, role: "columna", material: "guadua", profile: G_COL },
      { id: `CN${k}`, from: `BN${k}`, to: `TN${k}`, role: "columna", material: "guadua", profile: G_COL },
      { id: `TI1_${k}`, from: `TS${k}`, to: `TC${k}`, role: "tirante", material: "guadua", profile: G_VIG },
      { id: `TI2_${k}`, from: `TC${k}`, to: `TN${k}`, role: "tirante", material: "guadua", profile: G_VIG },
      { id: `PA1_${k}`, from: `TS${k}`, to: `CU${k}`, role: "par", material: "guadua", profile: G_VIG },
      { id: `PA2_${k}`, from: `TN${k}`, to: `CU${k}`, role: "par", material: "guadua", profile: G_VIG },
      { id: `PEND_${k}`, from: `TC${k}`, to: `CU${k}`, role: "diagonal", material: "acero", profile: S_RIO },
    );
  });
  for (let i = 1; i < xs.length; i++) {
    members.push(
      { id: `CUM${i}`, from: `CU${i}`, to: `CU${i + 1}`, role: "correa", material: "guadua", profile: G_VIG },
      { id: `COR_S${i}`, from: `TS${i}`, to: `TS${i + 1}`, role: "correa", material: "guadua", profile: G_VIG },
      { id: `COR_N${i}`, from: `TN${i}`, to: `TN${i + 1}`, role: "correa", material: "guadua", profile: G_VIG },
    );
  }
  return sanitizeFreestyle({
    name: "Centro Comunitario Cerchas Mixtas 10×6 m",
    system: "mixto",
    typology: "centro_comunitario",
    description: "Salón comunitario de 10×6 m con 3 cerchas trianguladas en guadua G.12 + pendolón de acero y cubierta a dos aguas.",
    nodes,
    members,
    surfaces: [
      { id: "CUB1", kind: "cubierta", corners: [[0.2, 0.2, 3.05], [9.8, 0.2, 3.05], [9.8, 5.8, 3.05], [0.2, 5.8, 3.05]], thickness: 0.05, material: "Cubierta a dos aguas" },
    ],
  });
}

export const FREESTYLE_TEMPLATES: Array<{ id: string; label: string; badge: string; build: () => FreestyleModel }> = [
  { id: "umbral-v", label: "Umbral en V 6×4 m", badge: "Guadua G.12", build: templateUmbralV },
  { id: "paradero", label: "Paradero Urbano 5×2.4 m", badge: "Guadua G.12", build: templateParadero },
  { id: "kiosko", label: "Kiosko Comunitario 6×6 m", badge: "Timberframe G", build: templateKioskoTimber },
  { id: "gradas", label: "Gradería Cubierta 8×4 m", badge: "Steelframe F", build: templateGradasSteel },
  { id: "centro", label: "Centro Comunitario 10×6 m", badge: "Mixto Cerchas", build: templateCentroComunitario },
];
