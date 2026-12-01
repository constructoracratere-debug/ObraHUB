/**
 * 🧩 Librería de Bloques Estructurales Paramétricos para Skill 0.0 Freestyle.
 *
 * Cada bloque recibe parámetros reales (luz L, altura H, módulos N) y genera
 * un FreestyleModel 100% determinístico, sanitizado y validado contra NSR-10.
 */

import { sanitizeFreestyle, type FreestyleModel, type MemberProfile } from "./schema";

export type BlockParams = { span: number; height: number; bays: number };

const G_12: MemberProfile = { kind: "guadua_hueca", d: 0.12, t: 0.015 };
const M_15: MemberProfile = { kind: "madera_rect", w: 0.14, h: 0.22 };
const S_I: MemberProfile = { kind: "acero_i", d: 0.18, b: 0.12, tw: 0.007, tf: 0.011 };
const S_T: MemberProfile = { kind: "acero_tubo", w: 0.08, h: 0.08, t: 0.004 };

/** 1. Cercha Pratt paramétrica (acero/guadua) — 2 pórticos paralelos. */
export function blockCerchaPratt({ span = 8, height = 3.2, bays = 4 }: BlockParams): FreestyleModel {
  const L = Math.max(4, Math.min(18, span));
  const H = Math.max(2.4, Math.min(6, height));
  const rise = Math.max(0.8, L * 0.18);
  const segs = Math.max(4, Math.min(8, bays % 2 === 0 ? bays : bays + 1));
  const half = segs / 2;
  const depth = 4.0;
  const nodes: FreestyleModel["nodes"] = [];
  const members: FreestyleModel["members"] = [];

  for (const [fi, y] of [0.5, 0.5 + depth].entries()) {
    const f = fi + 1;
    nodes.push(
      { id: `F${f}BL`, x: 0.5, y, z: 0, role: "apoyo" },
      { id: `F${f}BR`, x: 0.5 + L, y, z: 0, role: "apoyo" },
    );
    for (let i = 0; i <= segs; i++) {
      const x = 0.5 + (L * i) / segs;
      nodes.push({ id: `F${f}B${i}`, x, y, z: H, role: "nudo" });
      if (i > 0 && i < segs) {
        const zTop = H + rise * (1 - Math.abs(i - half) / half);
        nodes.push({ id: `F${f}T${i}`, x, y, z: zTop, role: i === half ? "cumbrera" : "nudo" });
      }
    }
    members.push(
      { id: `C${f}L`, from: `F${f}BL`, to: `F${f}B0`, role: "columna", material: "acero", profile: S_I },
      { id: `C${f}R`, from: `F${f}BR`, to: `F${f}B${segs}`, role: "columna", material: "acero", profile: S_I },
    );
    for (let i = 0; i < segs; i++) {
      members.push({ id: `TI${f}_${i}`, from: `F${f}B${i}`, to: `F${f}B${i + 1}`, role: "tirante", material: "acero", profile: S_T });
      const topA = i === 0 ? `F${f}B0` : `F${f}T${i}`;
      const topB = i + 1 === segs ? `F${f}B${segs}` : `F${f}T${i + 1}`;
      members.push({ id: `PA${f}_${i}`, from: topA, to: topB, role: "par", material: "acero", profile: S_T });
    }
    for (let i = 1; i < segs; i++) {
      members.push({ id: `MO${f}_${i}`, from: `F${f}B${i}`, to: `F${f}T${i}`, role: "diagonal", material: "acero", profile: S_T });
      if (i < half) {
        members.push({ id: `DG${f}_${i}`, from: `F${f}T${i}`, to: `F${f}B${i + 1}`, role: "diagonal", material: "acero", profile: S_T });
      } else if (i > half) {
        members.push({ id: `DG${f}_${i}`, from: `F${f}T${i}`, to: `F${f}B${i - 1}`, role: "diagonal", material: "acero", profile: S_T });
      }
    }
  }
  // Correas entre ambos pórticos
  members.push(
    { id: "COR_L", from: "F1B0", to: "F2B0", role: "correa", material: "acero", profile: S_T },
    { id: "COR_R", from: `F1B${segs}`, to: `F2B${segs}`, role: "correa", material: "acero", profile: S_T },
    { id: "COR_C", from: `F1T${half}`, to: `F2T${half}`, role: "correa", material: "acero", profile: S_T },
  );

  return sanitizeFreestyle({
    name: `Bloque Cercha Pratt ${L}×${depth} m`,
    system: "steelframe",
    typology: "centro_comunitario",
    description: `Cercha Pratt paramétrica en acero A36 (luz ${L} m, altura ${H} m, ${segs} paneles).`,
    nodes,
    members,
  });
}

/** 2. Arco Parabólico en Guadua G.12 (puentes peatonales, cubiertas orgánicas). */
export function blockArcoGuadua({ span = 9, height = 3.8, bays = 6 }: BlockParams): FreestyleModel {
  const L = Math.max(4, Math.min(16, span));
  const H = Math.max(2.2, Math.min(6, height));
  const segs = Math.max(6, Math.min(12, bays));
  const depth = 3.0;
  const nodes: FreestyleModel["nodes"] = [];
  const members: FreestyleModel["members"] = [];

  for (const [fi, y] of [0.5, 0.5 + depth].entries()) {
    const f = fi + 1;
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const x = 0.5 + L * u;
      const z = 4 * H * u * (1 - u); // parábola exacta z(0)=0, z(0.5)=H, z(1)=0
      nodes.push({ id: `A${f}_${i}`, x, y, z, role: i === 0 || i === segs ? "apoyo" : i === Math.round(segs / 2) ? "cumbrera" : "nudo" });
      if (i > 0) {
        members.push({ id: `ARC${f}_${i}`, from: `A${f}_${i - 1}`, to: `A${f}_${i}`, role: "par", material: "guadua", profile: G_12 });
      }
    }
  }
  for (let i = 1; i < segs; i++) {
    members.push({ id: `COR_${i}`, from: `A1_${i}`, to: `A2_${i}`, role: "correa", material: "guadua", profile: G_12 });
  }

  return sanitizeFreestyle({
    name: `Bloque Arco Parabólico Guadua ${L}×${depth} m`,
    system: "guadua",
    typology: "umbral",
    description: `Arco parabólico en guadua preservada G.12 (luz ${L} m, flecha ${H} m, ${segs} tramos).`,
    nodes,
    members,
  });
}

/** 3. Pórtico Timberframe con Jabalcones a 45° (madera estructural Título G). */
export function blockPorticoTimber({ span = 6, height = 3.0, bays = 2 }: BlockParams): FreestyleModel {
  const L = Math.max(3.5, Math.min(10, span));
  const H = Math.max(2.5, Math.min(5, height));
  const nFrames = Math.max(2, Math.min(4, bays));
  const spacing = 3.0;
  const nodes: FreestyleModel["nodes"] = [];
  const members: FreestyleModel["members"] = [];

  for (let k = 0; k < nFrames; k++) {
    const y = 0.5 + k * spacing;
    const f = k + 1;
    nodes.push(
      { id: `T${f}BL`, x: 0.5, y, z: 0, role: "apoyo" },
      { id: `T${f}BR`, x: 0.5 + L, y, z: 0, role: "apoyo" },
      { id: `T${f}JL`, x: 0.5, y, z: H - 0.9, role: "nudo" },
      { id: `T${f}JR`, x: 0.5 + L, y, z: H - 0.9, role: "nudo" },
      { id: `T${f}TL`, x: 0.5, y, z: H, role: "nudo" },
      { id: `T${f}TR`, x: 0.5 + L, y, z: H, role: "nudo" },
      { id: `T${f}VL`, x: 1.4, y, z: H, role: "nudo" },
      { id: `T${f}VR`, x: 0.5 + L - 0.9, y, z: H, role: "nudo" },
      { id: `T${f}CU`, x: 0.5 + L / 2, y, z: H + L * 0.22, role: "cumbrera" },
    );
    members.push(
      { id: `MC${f}L1`, from: `T${f}BL`, to: `T${f}JL`, role: "columna", material: "madera", profile: M_15 },
      { id: `MC${f}L2`, from: `T${f}JL`, to: `T${f}TL`, role: "columna", material: "madera", profile: M_15 },
      { id: `MC${f}R1`, from: `T${f}BR`, to: `T${f}JR`, role: "columna", material: "madera", profile: M_15 },
      { id: `MC${f}R2`, from: `T${f}JR`, to: `T${f}TR`, role: "columna", material: "madera", profile: M_15 },
      { id: `MV${f}1`, from: `T${f}TL`, to: `T${f}VL`, role: "viga", material: "madera", profile: M_15 },
      { id: `MV${f}2`, from: `T${f}VL`, to: `T${f}VR`, role: "viga", material: "madera", profile: M_15 },
      { id: `MV${f}3`, from: `T${f}VR`, to: `T${f}TR`, role: "viga", material: "madera", profile: M_15 },
      { id: `JAB${f}L`, from: `T${f}JL`, to: `T${f}VL`, role: "riostra", material: "madera", profile: M_15 },
      { id: `JAB${f}R`, from: `T${f}JR`, to: `T${f}VR`, role: "riostra", material: "madera", profile: M_15 },
      { id: `PAR${f}L`, from: `T${f}TL`, to: `T${f}CU`, role: "par", material: "madera", profile: M_15 },
      { id: `PAR${f}R`, from: `T${f}TR`, to: `T${f}CU`, role: "par", material: "madera", profile: M_15 },
    );
    if (k > 0) {
      members.push(
        { id: `CORL${f}`, from: `T${f - 1}TL`, to: `T${f}TL`, role: "correa", material: "madera", profile: M_15 },
        { id: `CORR${f}`, from: `T${f - 1}TR`, to: `T${f}TR`, role: "correa", material: "madera", profile: M_15 },
        { id: `CORC${f}`, from: `T${f - 1}CU`, to: `T${f}CU`, role: "correa", material: "madera", profile: M_15 },
      );
    }
  }

  return sanitizeFreestyle({
    name: `Bloque Timberframe Jabalcones ${L}×${(nFrames - 1) * spacing} m`,
    system: "timberframe",
    typology: "kiosko",
    description: `Pórticos de madera estructural con jabalcones a 45° y cubierta a dos aguas.`,
    nodes,
    members,
  });
}

/** 4. Torre Mirador 2 niveles arriostrada en X (Guadua G.12 / Mixto). */
export function blockTorreMirador({ span = 3.2, height = 5.6 }: BlockParams): FreestyleModel {
  const W = Math.max(2.4, Math.min(5, span));
  const H1 = Math.round((height / 2) * 100) / 100;
  const H2 = Math.max(4.5, Math.min(8, height));
  const nodes: FreestyleModel["nodes"] = [
    { id: "B1", x: 0.5, y: 0.5, z: 0, role: "apoyo" },
    { id: "B2", x: 0.5 + W, y: 0.5, z: 0, role: "apoyo" },
    { id: "B3", x: 0.5 + W, y: 0.5 + W, z: 0, role: "apoyo" },
    { id: "B4", x: 0.5, y: 0.5 + W, z: 0, role: "apoyo" },
    { id: "M1", x: 0.5, y: 0.5, z: H1, role: "nudo" },
    { id: "M2", x: 0.5 + W, y: 0.5, z: H1, role: "nudo" },
    { id: "M3", x: 0.5 + W, y: 0.5 + W, z: H1, role: "nudo" },
    { id: "M4", x: 0.5, y: 0.5 + W, z: H1, role: "nudo" },
    { id: "T1", x: 0.5, y: 0.5, z: H2, role: "nudo" },
    { id: "T2", x: 0.5 + W, y: 0.5, z: H2, role: "nudo" },
    { id: "T3", x: 0.5 + W, y: 0.5 + W, z: H2, role: "nudo" },
    { id: "T4", x: 0.5, y: 0.5 + W, z: H2, role: "nudo" },
    { id: "CU", x: 0.5 + W / 2, y: 0.5 + W / 2, z: H2 + 1.2, role: "cumbrera" },
  ];
  const members: FreestyleModel["members"] = [
    // Columnas 2 tramos
    ...[1, 2, 3, 4].flatMap((i) => [
      { id: `C1_${i}`, from: `B${i}`, to: `M${i}`, role: "columna" as const, material: "guadua" as const, profile: G_12 },
      { id: `C2_${i}`, from: `M${i}`, to: `T${i}`, role: "columna" as const, material: "guadua" as const, profile: G_12 },
    ]),
    // Vigas nivel intermedio y superior
    ...[1, 2, 3, 4].flatMap((i) => {
      const nxt = i === 4 ? 1 : i + 1;
      return [
        { id: `VM_${i}`, from: `M${i}`, to: `M${nxt}`, role: "viga" as const, material: "guadua" as const, profile: G_12 },
        { id: `VT_${i}`, from: `T${i}`, to: `T${nxt}`, role: "viga" as const, material: "guadua" as const, profile: G_12 },
        { id: `P_${i}`, from: `T${i}`, to: "CU", role: "par" as const, material: "guadua" as const, profile: G_12 },
        { id: `RX_${i}`, from: `B${i}`, to: `M${nxt}`, role: "riostra" as const, material: "guadua" as const, profile: G_12 },
      ];
    }),
  ];
  return sanitizeFreestyle({
    name: `Bloque Torre Mirador ${W}×${W} m (H=${H2}m)`,
    system: "guadua",
    typology: "mirador",
    description: `Torre mirador en guadua G.12 de 2 niveles con arriostramiento perimetral y cubierta piramidal.`,
    nodes,
    members,
    surfaces: [
      { id: "PLAT1", kind: "esterilla", corners: [[0.5, 0.5, H1], [0.5 + W, 0.5, H1], [0.5 + W, 0.5 + W, H1], [0.5, 0.5 + W, H1]], thickness: 0.05, material: "Plataforma mirador" },
    ],
  });
}

export const FREESTYLE_BLOCKS: Array<{
  id: string;
  label: string;
  badge: string;
  defaults: BlockParams;
  build: (p: BlockParams) => FreestyleModel;
}> = [
  { id: "pratt", label: "Cercha Pratt", badge: "Acero F", defaults: { span: 8, height: 3.2, bays: 6 }, build: blockCerchaPratt },
  { id: "arco", label: "Arco Parabólico", badge: "Guadua G.12", defaults: { span: 9, height: 3.8, bays: 8 }, build: blockArcoGuadua },
  { id: "timber", label: "Pórtico Jabalcones", badge: "Timberframe G", defaults: { span: 6, height: 3.0, bays: 3 }, build: blockPorticoTimber },
  { id: "mirador", label: "Torre Mirador 2N", badge: "Guadua G.12", defaults: { span: 3.2, height: 5.6, bays: 2 }, build: blockTorreMirador },
];
