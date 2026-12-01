/**
 * 🌿 Skill 0.0 — Freestyle Estructural (Guadua · Timberframe · Steelframe).
 *
 * Modelo único (SSOT) basado en grafo paramétrico 3D: nodos + barras + uniones
 * + superficies + dados. Todo cálculo (IFC4, 2D, takeoff, chequeo NSR-10)
 * consume este objeto — la IA solo propone el JSON.
 */

export type FreestyleSystem = "guadua" | "timberframe" | "steelframe" | "mixto";

export type FreestyleTypology =
  | "umbral"
  | "paradero"
  | "kiosko"
  | "gradas"
  | "centro_comunitario"
  | "mirador"
  | "pergola"
  | "libre";

export type FreestyleNodeRole = "apoyo" | "nudo" | "cumbrera" | "alero" | "grada";

export type FreestyleNode = {
  id: string;
  x: number;
  y: number;
  z: number;
  role: FreestyleNodeRole;
};

export type MemberProfile =
  | { kind: "guadua_hueca"; d: number; t: number }
  | { kind: "madera_rect"; w: number; h: number }
  | { kind: "acero_i"; d: number; b: number; tw: number; tf: number }
  | { kind: "acero_tubo"; w: number; h: number; t: number };

export type FreestyleMemberRole =
  | "columna"
  | "viga"
  | "par"
  | "tirante"
  | "diagonal"
  | "correa"
  | "riostra"
  | "grada";

export type FreestyleMember = {
  id: string;
  from: string;
  to: string;
  role: FreestyleMemberRole;
  material: "guadua" | "madera" | "acero";
  profile: MemberProfile;
};

export type JointType =
  | "guadua_base_dado"
  | "guadua_boca_pescado"
  | "guadua_pletina_nudo"
  | "timber_base_herraje"
  | "timber_pletina_pernos"
  | "timber_caja_espiga"
  | "steel_placa_base"
  | "steel_cartela_empernada"
  | "steel_soldada_rigida";

export type FreestyleJoint = {
  nodeId: string;
  type: JointType;
  bolts: number;
  boltDiameterMm: number;
  plateThicknessMm?: number;
  grout?: boolean;
};

export type FreestyleSurfaceKind =
  | "cubierta"
  | "esterilla"
  | "panel"
  | "grada"
  | "placa_piso";

export type FreestyleSurface = {
  id: string;
  kind: FreestyleSurfaceKind;
  corners: Array<[number, number, number]>;
  thickness: number;
  material: string;
};

export type FreestyleFooting = {
  nodeId: string;
  w: number;
  d: number;
  h: number;
};

export type FreestyleModel = {
  version: 1;
  name: string;
  system: FreestyleSystem;
  typology: FreestyleTypology;
  description: string;
  nodes: FreestyleNode[];
  members: FreestyleMember[];
  joints: FreestyleJoint[];
  surfaces: FreestyleSurface[];
  footings: FreestyleFooting[];
};

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const num = (v: unknown, fb: number) => (typeof v === "number" && Number.isFinite(v) ? v : fb);

function defaultProfile(mat: "guadua" | "madera" | "acero"): MemberProfile {
  if (mat === "guadua") return { kind: "guadua_hueca", d: 0.11, t: 0.015 };
  if (mat === "madera") return { kind: "madera_rect", w: 0.12, h: 0.20 };
  return { kind: "acero_i", d: 0.16, b: 0.12, tw: 0.006, tf: 0.010 };
}

function defaultJointFor(system: FreestyleSystem, isBase: boolean, degree: number): Omit<FreestyleJoint, "nodeId"> {
  if (system === "steelframe") {
    return isBase
      ? { type: "steel_placa_base", bolts: 4, boltDiameterMm: 16, plateThicknessMm: 12 }
      : { type: "steel_cartela_empernada", bolts: Math.max(2, degree), boltDiameterMm: 16, plateThicknessMm: 8 };
  }
  if (system === "timberframe") {
    return isBase
      ? { type: "timber_base_herraje", bolts: 2, boltDiameterMm: 12, plateThicknessMm: 6 }
      : { type: "timber_pletina_pernos", bolts: Math.max(2, degree), boltDiameterMm: 12, plateThicknessMm: 6 };
  }
  // guadua o mixto
  return isBase
    ? { type: "guadua_base_dado", bolts: 2, boltDiameterMm: 12.7, plateThicknessMm: 6, grout: true }
    : degree >= 3
      ? { type: "guadua_pletina_nudo", bolts: Math.max(2, degree), boltDiameterMm: 12.7, plateThicknessMm: 6, grout: true }
      : { type: "guadua_boca_pescado", bolts: 1, boltDiameterMm: 12.7, grout: true };
}

/**
 * Sanitizador determinístico:
 *  1. Normaliza coordenadas (z >= 0; apoyos en z = 0).
 *  2. Filtra miembros inválidos (nodos inexistentes, from===to, largo < 5 cm).
 *  3. Garantiza dado de concreto en todo apoyo.
 *  4. Garantiza unión constructiva en todo apoyo y en todo nudo con >= 2 barras.
 */
export function sanitizeFreestyle(raw: Partial<FreestyleModel>): FreestyleModel {
  const system: FreestyleSystem =
    raw.system === "timberframe" || raw.system === "steelframe" || raw.system === "mixto"
      ? raw.system
      : "guadua";
  const typology: FreestyleTypology =
    raw.typology && ["umbral", "paradero", "kiosko", "gradas", "centro_comunitario", "mirador", "pergola", "libre"].includes(raw.typology)
      ? raw.typology
      : "umbral";

  const nodeMap = new Map<string, FreestyleNode>();
  for (const n of raw.nodes ?? []) {
    if (!n?.id) continue;
    const role: FreestyleNodeRole =
      ["apoyo", "nudo", "cumbrera", "alero", "grada"].includes(n.role) ? n.role : "nudo";
    const z = role === "apoyo" ? 0 : Math.max(0, r3(num(n.z, 0)));
    nodeMap.set(n.id, { id: String(n.id), x: r3(num(n.x, 0)), y: r3(num(n.y, 0)), z, role });
  }
  const nodes = [...nodeMap.values()];

  const members: FreestyleMember[] = [];
  const degree = new Map<string, number>();
  for (let i = 0; i < (raw.members ?? []).length; i++) {
    const m = raw.members![i];
    if (!m || m.from === m.to) continue;
    const a = nodeMap.get(m.from);
    const b = nodeMap.get(m.to);
    if (!a || !b) continue;
    const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    if (len < 0.05) continue;
    const mat: "guadua" | "madera" | "acero" =
      m.material === "madera" || m.material === "acero" || m.material === "guadua"
        ? m.material
        : system === "timberframe" ? "madera" : system === "steelframe" ? "acero" : "guadua";
    members.push({
      id: m.id || `M${i + 1}`,
      from: a.id,
      to: b.id,
      role: m.role || "columna",
      material: mat,
      profile: m.profile ?? defaultProfile(mat),
    });
    degree.set(a.id, (degree.get(a.id) ?? 0) + 1);
    degree.set(b.id, (degree.get(b.id) ?? 0) + 1);
  }

  // Dados en todo apoyo
  const footMap = new Map<string, FreestyleFooting>();
  for (const f of raw.footings ?? []) {
    if (f?.nodeId && nodeMap.has(f.nodeId)) {
      footMap.set(f.nodeId, {
        nodeId: f.nodeId,
        w: Math.max(0.3, r3(num(f.w, 0.7))),
        d: Math.max(0.3, r3(num(f.d, 0.7))),
        h: Math.max(0.2, r3(num(f.h, 0.3))),
      });
    }
  }
  for (const n of nodes) {
    if (n.role === "apoyo" && !footMap.has(n.id)) {
      footMap.set(n.id, { nodeId: n.id, w: 0.7, d: 0.7, h: 0.3 });
    }
  }

  // Uniones en todo apoyo y en todo nudo con >= 2 barras
  const jointMap = new Map<string, FreestyleJoint>();
  for (const j of raw.joints ?? []) {
    if (j?.nodeId && nodeMap.has(j.nodeId)) {
      jointMap.set(j.nodeId, {
        nodeId: j.nodeId,
        type: j.type,
        bolts: Math.max(1, Math.round(num(j.bolts, 2))),
        boltDiameterMm: num(j.boltDiameterMm, 12.7),
        plateThicknessMm: j.plateThicknessMm,
        grout: j.grout,
      });
    }
  }
  for (const n of nodes) {
    const deg = degree.get(n.id) ?? 0;
    if ((n.role === "apoyo" || deg >= 2) && !jointMap.has(n.id)) {
      jointMap.set(n.id, { nodeId: n.id, ...defaultJointFor(system, n.role === "apoyo", deg) });
    }
  }

  // Superficies válidas (mínimo 3 vértices)
  const surfaces: FreestyleSurface[] = (raw.surfaces ?? [])
    .filter((s) => s && Array.isArray(s.corners) && s.corners.length >= 3)
    .map((s, i) => ({
      id: s.id || `S${i + 1}`,
      kind: s.kind || "cubierta",
      corners: s.corners.map(([x, y, z]) => [r3(num(x, 0)), r3(num(y, 0)), Math.max(0, r3(num(z, 0)))]),
      thickness: Math.max(0.01, r3(num(s.thickness, 0.04))),
      material: s.material || "Cubierta",
    }));

  return {
    version: 1,
    name: (raw.name || "Estructura Freestyle").trim(),
    system,
    typology,
    description: (raw.description || "").trim(),
    nodes,
    members,
    joints: [...jointMap.values()],
    surfaces,
    footings: [...footMap.values()],
  };
}

/** Longitud real (m) de un miembro entre sus dos nodos. */
export function memberLength(m: FreestyleMember, nodeMap: Map<string, FreestyleNode>): number {
  const a = nodeMap.get(m.from);
  const b = nodeMap.get(m.to);
  if (!a || !b) return 0;
  return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
}
