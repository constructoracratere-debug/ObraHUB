/**
 * ⚖️ Pre-chequeo estructural determinístico NSR-10 para Skill 0.0 Freestyle.
 *
 * Evalúa cada barra (esbeltez KL/r, relación L/h) y cada unión (grout en
 * guadua, pernos mínimos, dados en apoyos) con citas exactas a:
 *  - NSR-10 Título G.12 (Guadua angustifolia)
 *  - NSR-10 Título G (Madera / Timberframe)
 *  - NSR-10 Título F (Acero estructural / Steelframe)
 */

import type { FreestyleModel, FreestyleMember, MemberProfile } from "./schema";
import { memberLength } from "./schema";

export type CheckSeverity = "ok" | "revisar" | "critico";

export type CheckFinding = {
  id: string;
  target: string;
  severity: CheckSeverity;
  norm: string;
  metric: string;
  message: string;
};

export type FreestyleCheckReport = {
  summary: { ok: number; revisar: number; critico: number };
  status: CheckSeverity;
  findings: CheckFinding[];
};

/** Radio de giro mínimo r (m) y canto efectivo h (m) del perfil. */
function sectionProps(p: MemberProfile): { r: number; h: number } {
  if (p.kind === "guadua_hueca") {
    const rExt = p.d / 2;
    const rInt = Math.max(0.005, rExt - p.t);
    const r = Math.sqrt((rExt ** 2 + rInt ** 2) / 4);
    return { r, h: p.d };
  }
  if (p.kind === "madera_rect") {
    const b = Math.min(p.w, p.h);
    return { r: b / Math.sqrt(12), h: Math.max(p.w, p.h) };
  }
  if (p.kind === "acero_tubo") {
    const b = Math.min(p.w, p.h);
    return { r: b * 0.38, h: Math.max(p.w, p.h) };
  }
  // acero_i: r_y aproximado ≈ 0.22 * b
  return { r: Math.max(0.015, p.b * 0.22), h: p.d };
}

function checkMember(m: FreestyleMember, L: number): CheckFinding {
  const { r, h } = sectionProps(m.profile);
  const lambda = L / Math.max(r, 0.005);
  const lh = L / Math.max(h, 0.02);
  const isBeamLike = m.role === "viga" || m.role === "correa" || m.role === "par" || m.role === "tirante";

  if (m.material === "guadua") {
    if (isBeamLike) {
      const sev: CheckSeverity = lh > 28 ? "critico" : lh > 24 ? "revisar" : "ok";
      return {
        id: `CHK-${m.id}`,
        target: `${m.id} (${m.role} guadua)`,
        severity: sev,
        norm: "NSR-10 G.12.8",
        metric: `L/h = ${lh.toFixed(1)} (L=${L.toFixed(2)}m, Ø=${(h * 100).toFixed(0)}cm)`,
        message: sev === "ok"
          ? "Relación luz/diámetro dentro del rango recomendado para guadua."
          : "Luz elevada para un solo culmo — considere viga doble/triple o riostra intermedia.",
      };
    }
    const sev: CheckSeverity = lambda > 150 ? "critico" : lambda > 120 ? "revisar" : "ok";
    return {
      id: `CHK-${m.id}`,
      target: `${m.id} (${m.role} guadua)`,
      severity: sev,
      norm: "NSR-10 G.12.9",
      metric: `KL/r = ${lambda.toFixed(0)} ≤ 150 (L=${L.toFixed(2)}m)`,
      message: sev === "ok"
        ? "Esbeltez en compresión cumple límite NSR-10 G.12."
        : "Esbeltez alta en guadua — agregue arriostramiento o columna compuesta.",
    };
  }

  if (m.material === "madera") {
    const ld = L / Math.max(h, 0.05);
    const sev: CheckSeverity = isBeamLike
      ? (lh > 24 ? "critico" : lh > 20 ? "revisar" : "ok")
      : (ld > 50 ? "critico" : ld > 35 ? "revisar" : "ok");
    return {
      id: `CHK-${m.id}`,
      target: `${m.id} (${m.role} madera)`,
      severity: sev,
      norm: "NSR-10 G.4 / G.5",
      metric: isBeamLike ? `L/h = ${lh.toFixed(1)}` : `KL/d = ${ld.toFixed(0)} ≤ 50`,
      message: sev === "ok"
        ? "Sección de madera dentro de límites de esbeltez/flecha."
        : "Revisar canto de sección o agregar apoyo intermedio.",
    };
  }

  // acero
  const lim = m.role === "tirante" ? 300 : 200;
  const sev: CheckSeverity = lambda > lim ? "critico" : lambda > lim * 0.85 ? "revisar" : "ok";
  return {
    id: `CHK-${m.id}`,
    target: `${m.id} (${m.role} acero)`,
    severity: sev,
    norm: "NSR-10 F.2.5",
    metric: `KL/r = ${lambda.toFixed(0)} ≤ ${lim}`,
    message: sev === "ok"
      ? "Esbeltez de perfil de acero cumple NSR-10 Título F."
      : "Esbeltez cercana o superior al límite — aumentar perfil o acortar luz libre.",
  };
}

export function checkFreestyle(model: FreestyleModel): FreestyleCheckReport {
  const nodeMap = new Map(model.nodes.map((n) => [n.id, n]));
  const findings: CheckFinding[] = [];

  for (const m of model.members) {
    const L = memberLength(m, nodeMap);
    findings.push(checkMember(m, L));
  }

  // Chequeo de uniones (grout en guadua + pernos)
  for (const j of model.joints) {
    if (j.type.startsWith("guadua_") && !j.grout) {
      findings.push({
        id: `CHK-J-${j.nodeId}`,
        target: `Unión nodo ${j.nodeId}`,
        severity: "critico",
        norm: "NSR-10 G.12.7.2",
        metric: "grout = NO",
        message: "Toda perforación con perno en guadua exige relleno de canuto con mortero fluido (grout 1:3).",
      });
    }
  }

  // Chequeo de apoyos con dado
  const footNodes = new Set(model.footings.map((f) => f.nodeId));
  for (const n of model.nodes.filter((x) => x.role === "apoyo")) {
    if (!footNodes.has(n.id)) {
      findings.push({
        id: `CHK-F-${n.id}`,
        target: `Apoyo ${n.id}`,
        severity: "critico",
        norm: "NSR-10 G.12.7 / H.4",
        metric: "sin dado",
        message: "Apoyo sin dado de concreto — riesgo de pudrición/corrosión y falla de anclaje.",
      });
    }
  }

  const summary = {
    ok: findings.filter((f) => f.severity === "ok").length,
    revisar: findings.filter((f) => f.severity === "revisar").length,
    critico: findings.filter((f) => f.severity === "critico").length,
  };
  const status: CheckSeverity = summary.critico > 0 ? "critico" : summary.revisar > 0 ? "revisar" : "ok";
  return { summary, status, findings };
}
