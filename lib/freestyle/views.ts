/**
 * 📐 Proyecciones 2D ortogonales y ficha de detalles de uniones para Skill 0.0.
 *
 * Lee el mismo FreestyleModel (SSOT) y produce líneas 2D listas para SVG y DXF:
 *  - Planta (X, Y)
 *  - Elevación frontal (X, Z)
 *  - Elevación lateral (Y, Z)
 *  - Resumen de uniones usadas (para lámina de detalles constructivos)
 */

import type { FreestyleModel, JointType } from "./schema";
import { JOINT_CATALOG, type JointSpec } from "./joints";

export type Line2D = {
  id: string;
  x1: number; y1: number;
  x2: number; y2: number;
  material: "guadua" | "madera" | "acero";
  role: string;
};

export type Node2D = {
  id: string;
  x: number; y: number;
  role: string;
  hasJoint: boolean;
};

export type Projection2D = {
  kind: "planta" | "frontal" | "lateral";
  label: string;
  width: number;
  height: number;
  minX: number; minY: number;
  lines: Line2D[];
  nodes: Node2D[];
};

export type JointDetailCard = {
  spec: JointSpec;
  count: number;
  totalBolts: number;
  totalGroutL: number;
  nodes: string[];
};

function project(model: FreestyleModel, kind: "planta" | "frontal" | "lateral", label: string): Projection2D {
  const nodeMap = new Map(model.nodes.map((n) => [n.id, n]));
  const jointNodes = new Set(model.joints.map((j) => j.nodeId));
  const mapPt = (n: { x: number; y: number; z: number }): [number, number] =>
    kind === "planta" ? [n.x, n.y] : kind === "frontal" ? [n.x, n.z] : [n.y, n.z];

  const nodes: Node2D[] = model.nodes.map((n) => {
    const [x, y] = mapPt(n);
    return { id: n.id, x, y, role: n.role, hasJoint: jointNodes.has(n.id) };
  });
  const lines: Line2D[] = [];
  for (const m of model.members) {
    const a = nodeMap.get(m.from);
    const b = nodeMap.get(m.to);
    if (!a || !b) continue;
    const [x1, y1] = mapPt(a);
    const [x2, y2] = mapPt(b);
    lines.push({ id: m.id, x1, y1, x2, y2, material: m.material, role: m.role });
  }
  const xs = nodes.map((n) => n.x);
  const ys = nodes.map((n) => n.y);
  const minX = xs.length ? Math.min(...xs) : 0;
  const maxX = xs.length ? Math.max(...xs) : 1;
  const minY = ys.length ? Math.min(...ys) : 0;
  const maxY = ys.length ? Math.max(...ys) : 1;
  return {
    kind,
    label,
    minX,
    minY,
    width: Math.max(0.5, maxX - minX),
    height: Math.max(0.5, maxY - minY),
    lines,
    nodes,
  };
}

export function freestyleProjections(model: FreestyleModel): {
  planta: Projection2D;
  frontal: Projection2D;
  lateral: Projection2D;
  jointDetails: JointDetailCard[];
} {
  const byType = new Map<JointType, { count: number; bolts: number; groutL: number; nodes: string[] }>();
  for (const j of model.joints) {
    const spec = JOINT_CATALOG[j.type];
    const cur = byType.get(j.type) ?? { count: 0, bolts: 0, groutL: 0, nodes: [] };
    cur.count += 1;
    cur.bolts += j.bolts;
    cur.groutL += j.grout ? (spec?.groutLiters ?? 0) : 0;
    cur.nodes.push(j.nodeId);
    byType.set(j.type, cur);
  }
  const jointDetails: JointDetailCard[] = [...byType.entries()].map(([t, info]) => ({
    spec: JOINT_CATALOG[t],
    count: info.count,
    totalBolts: info.bolts,
    totalGroutL: Math.round(info.groutL * 10) / 10,
    nodes: info.nodes,
  }));

  return {
    planta: project(model, "planta", "Planta estructural (X–Y)"),
    frontal: project(model, "frontal", "Elevación frontal (X–Z)"),
    lateral: project(model, "lateral", "Elevación lateral (Y–Z)"),
    jointDetails,
  };
}
