/**
 * ✏️ Diseño IA — Puertas de verificación (gates) del pipeline.
 *
 * Cada etapa del estudio multi-agente pasa por aquí ANTES de continuar.
 * Norms-lite: valores de referencia inspirados en práctica residencial
 * colombiana (NTC 4595 / NSR-10 como guía). NO son certificación.
 *
 * ⚠️ TABLA EDITABLE — Diego (AEC Domain Expert del roadmap) debe ajustar
 * estos valores con su criterio profesional.
 */

import {
  type FloorPlan,
  type Room,
  roomArea,
  roomKey,
} from "./schema";
import { DIMENSIONAL_STANDARDS, CLEARANCES } from "./knowledge";
import { layoutFurniture } from "./symbols";

/**
 * Mínimos por tipo de espacio — fuente única: lib/design/knowledge.ts
 * (DIMENSIONAL_STANDARDS, con Neufert/Plazola/Panero). ⚠️ EDITABLE — Diego
 * (AEC Domain Expert del roadmap) ajusta los valores con su criterio.
 */
export const ROOM_MINIMUMS: Record<string, { minSide: number; minArea: number; label: string }> =
  Object.fromEntries(
    Object.entries(DIMENSIONAL_STANDARDS).map(([type, d]) => [
      type,
      { minSide: d.minSide, minArea: d.minArea, label: d.label },
    ]),
  );

/** Ancho mínimo de puertas (accesibilidad NSR-10 Cap. A.6 como guía). */
export const MIN_DOOR_WIDTH = CLEARANCES.doorMain.min;

export type GateCheck = {
  id: string;
  label: string;
  pass: boolean;
  detail: string;
  /** Referencia normativa orientativa (NO certificación). */
  ref?: string;
};

export type Gate = {
  stage: string;
  title: string;
  checks: GateCheck[];
};

function roomChecks(plan: FloorPlan, rooms: Room[]): GateCheck[] {
  const checks: GateCheck[] = [];
  for (const r of rooms) {
    const min = ROOM_MINIMUMS[r.type];
    if (!min) continue;
    const side = Math.min(r.width, r.depth);
    const area = roomArea(r);
    if (side < min.minSide) {
      checks.push({
        id: `lado-${roomKey(r.name)}`,
        label: `${r.name}: lado mínimo`,
        pass: false,
        detail: `${side.toFixed(2)} m < ${min.minSide.toFixed(2)} m requerido`,
        ref: `${min.label} — práctica NTC 4595 (ajustable)`,
      });
    }
    if (min.minArea > 0 && area < min.minArea) {
      checks.push({
        id: `area-${roomKey(r.name)}`,
        label: `${r.name}: área mínima`,
        pass: false,
        detail: `${area.toFixed(2)} m² < ${min.minArea.toFixed(1)} m² requerido`,
        ref: `${min.label} — práctica NTC 4595 (ajustable)`,
      });
    }
  }
  return checks;
}

function overlapChecks(rooms: Room[]): GateCheck[] {
  const checks: GateCheck[] = [];
  for (let i = 0; i < rooms.length; i++) {
    for (let j = i + 1; j < rooms.length; j++) {
      const a = rooms[i];
      const b = rooms[j];
      if (a.level !== b.level) continue;
      const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
      const overlapY = Math.min(a.y + a.depth, b.y + b.depth) - Math.max(a.y, b.y);
      if (overlapX > 0.15 && overlapY > 0.15) {
        checks.push({
          id: `solape-${roomKey(a.name)}-${roomKey(b.name)}`,
          label: `Solapamiento: ${a.name} ↔ ${b.name}`,
          pass: false,
          detail: `Los espacios se cruzan ${(overlapX * overlapY).toFixed(2)} m² — el arquitecto debe corregir la retícula`,
        });
      }
    }
  }
  return checks;
}

/** Programa AMUEBLABLE: el mismo solver que dibuja el mobiliario decide si
 *  el programa cabe. Si un mueble prioritario no encuentra posición válida
 *  (puertas + circulación + colisiones), el espacio es funcionalmente
 *  insuficiente — Neufert/Panero, no una corazonada. */
function furnishabilityChecks(plan: FloorPlan): GateCheck[] {
  const checks: GateCheck[] = [];
  const PRIORITY: Record<string, string[]> = {
    habitacion: ["cama"],
    "habitacion_principal": ["cama"],
    baño: ["wc", "lavamanos"],
    cocina: ["mostrador", "estufa"],
    sala: ["sofa"],
    comedor: ["comedor"],
    lavanderia: ["lavadora"],
  };
  for (const r of plan.rooms) {
    const wants = PRIORITY[r.type] ?? (/alcoba|habita|dormitorio|recamara/i.test(r.name) ? ["cama"] : null);
    if (!wants) continue;
    const placed = layoutFurniture(r, plan.doors, r.name.toLowerCase().includes("principal"));
    for (const kind of wants) {
      if (placed.some((p) => p.kind === kind)) continue;
      const LABEL: Record<string, string> = {
        cama: "la cama no cabe con circulación",
        wc: "el inodoro no cabe",
        lavamanos: "el lavamanos no cabe",
        mostrador: "el mostrador no cabe",
        estufa: "la estufa no cabe",
        sofa: "el sofá no cabe",
        comedor: "el comedor no cabe",
        lavadora: "la lavadora no cabe",
      };
      checks.push({
        id: `amuebla-${roomKey(r.name)}-${kind}`,
        label: `${r.name}: ${LABEL[kind] ?? kind}`,
        pass: false,
        detail: "El solver de mobiliario no encuentra posición válida (puertas, circulación 60 cm y colisiones). Amplía el espacio o reduce el programa.",
        ref: "Neufert — dimensiones de muebles y circulación; Panero — espacios interiores",
      });
    }
  }
  return checks;
}

function doorChecks(plan: FloorPlan): GateCheck[] {
  const checks: GateCheck[] = [];
  // Mínimo según tipo de puerta (Neufert/NSR-10 A.6 solo para la principal):
  // principal/accesible ≥0.90 · interior ≥0.70 · baño ≥0.60.
  const minFor = (d: FloorPlan["doors"][number]) => {
    const key = roomKey(d.to);
    if (d.from === "exterior") return CLEARANCES.doorMain.min;
    if (key.includes("bano") || key.includes("baño")) return CLEARANCES.doorBath.min;
    return CLEARANCES.doorInterior.min;
  };
  const narrow = plan.doors.filter((d) => d.width < minFor(d) - 0.01);
  for (const d of narrow) {
    const min = minFor(d);
    checks.push({
      id: `puerta-${roomKey(d.from)}-${roomKey(d.to)}`,
      label: `Puerta ${d.from} → ${d.to} angosta`,
      pass: false,
      detail: `${d.width.toFixed(2)} m < ${min.toFixed(2)} m mínimo (${d.from === "exterior" ? "accesible" : min === CLEARANCES.doorBath.min ? "baño" : "interior"})`,
      ref: d.from === "exterior" ? "NSR-10 A.6 (accesibilidad) — guía" : "Neufert (práctica) — ajustable",
    });
  }
  return checks;
}

function coverageCheck(plan: FloorPlan, rooms: Room[]): GateCheck {
  const outlineArea = plan.outline.width * plan.outline.depth;
  const roomsArea = rooms.filter((r) => r.level === 0).reduce((s, r) => s + r.width * r.depth, 0);
  const coverage = outlineArea > 0 ? roomsArea / outlineArea : 0;
  const ok = coverage > 0.55 && coverage < 1.01;
  return {
    id: "cobertura",
    label: "Ocupación del outline",
    pass: ok,
    detail: ok
      ? `${Math.round(coverage * 100)}% de la envolvente ocupada por espacios`
      : coverage <= 0.55
        ? `Solo ${Math.round(coverage * 100)}% ocupado — hay vacíos sin asignar en la planta`
        : `${Math.round(coverage * 100)}% ocupado — espacios exceden la envolvente`,
  };
}

/** Gate 1 — Boceto del arquitecto: geometría coherente + mínimos. */
export function gateDraft(plan: FloorPlan): Gate {
  const rooms0 = plan.rooms.filter((r) => r.level === 0);
  const extDoor = plan.doors.find((d) => d.level === 0 && (d.from === "exterior" || d.to === "exterior"));
  const stair0 = plan.rooms.find((r) => r.level === 0 && r.type === "escalera");
  const stairTop = (plan.levels ?? 1) > 1 ? plan.rooms.find((r) => r.level === 1 && r.type === "escalera") : undefined;
  const checks = [
    ...roomChecks(plan, plan.rooms),
    ...overlapChecks(plan.rooms),
    ...furnishabilityChecks(plan),
    coverageCheck(plan, rooms0),
    {
      id: "espacios",
      label: "El programa tiene espacios definidos",
      pass: plan.rooms.length >= 2,
      detail: `${plan.rooms.length} espacios definidos`,
    },
    {
      // Skill 1 = viviendas 1-2 pisos (Título E). Skill 2 = VIS 5-20.
      id: "niveles-skill",
      label: plan.skill === 2 ? "VIS 5-20 pisos (Skill 2 · Título C/F)" : plan.skill === 3 ? "Casa en acero 1-3 pisos (Skill 3 · Título F)" : "Vivienda 1-2 pisos (Skill 1 · Título E)",
      pass: plan.skill === 2
        ? (plan.levels ?? 1) >= 5 && (plan.levels ?? 1) <= 20
        : (plan.levels ?? 1) <= (plan.skill === 3 ? 3 : 2),
      detail: plan.skill === 2
        ? (plan.levels ?? 1) >= 5 && (plan.levels ?? 1) <= 20 ? `${plan.levels} pisos` : "VIS requiere 5-20 pisos"
        : (plan.levels ?? 1) <= (plan.skill === 3 ? 3 : 2) ? `${plan.levels} nivel(es)` : `${plan.skill === 3 ? "4+ pisos = Skill 2 (VIS · Títulos C/F)" : "3+ pisos = Skill 2 (VIS · Títulos C/F)"}`,
    },
    ...(plan.skill === 2 ? [{
      // Skill 2: la PLANTA TIPO es la esencia del producto VIS
      id: "planta-tipo",
      label: "Planta tipo modular (Skill 2 · VIS)",
      pass: plan.rooms.filter((r) => r.level >= 1 && (r as any).isTypical).length >= 3,
      detail: plan.rooms.filter((r) => r.level >= 1 && (r as any).isTypical).length >= 3
        ? `${plan.rooms.filter((r) => (r as any).isTypical).length} espacios tipo`
        : "Marca espacios de planta tipo con isTypical: true",
    } as { id: string; label: string; pass: boolean; detail: string }] : []),
    {
      // Instrucción de dibujo: el revisor localiza la entrada de PRIMERA —
      // el plano la marca con flecha ACCESO (planta baja).
      id: "acceso",
      label: "Acceso principal desde el exterior",
      pass: !!extDoor,
      detail: extDoor ? `Puerta ${extDoor.width.toFixed(2)} m → ${extDoor.from === "exterior" ? extDoor.to : extDoor.from}` : "Falta puerta principal (from exterior)",
    },
    {
      // 2 pisos ⇒ cómo se sube: local de escalera trazado (se dibuja en
      // planta 1 SUBE y planta 2 LLEGADA/BAJA; los cortes pasan por ella).
      id: "escalera",
      label: "Escalera trazada en ambos niveles",
      pass: (plan.levels ?? 1) <= 1 || (!!stair0 && !!stairTop),
      detail: (plan.levels ?? 1) <= 1
        ? "Un piso — no aplica"
        : `${stair0 ? "N1 ✓" : "N1 ✗"} · ${stairTop ? "N2 ✓" : "N2 ✗"} — local "Escalera" apilado en los dos niveles`,
    },
  ];
  return { stage: "draft", title: "Puerta 1 · Boceto arquitectónico", checks };
}

/** Gate 2 — Adaptación tras expertos: sistema estructural + retícula. */
export function gateAdapt(plan: FloorPlan): Gate {
  const checks: GateCheck[] = [
    {
      id: "sistema",
      label: "Sistema estructural decidido",
      pass: !!plan.structure,
      detail: plan.structure ? plan.structure.justification.slice(0, 140) || "Definido" : "Falta memo del ingeniero civil",
    },
    {
      id: "reticula",
      label: "Retícula estructural trazada",
      pass: !!plan.structure && plan.structure.axes.length >= 2,
      detail: plan.structure ? `${plan.structure.axes.length} ejes` : "—",
    },
    ...doorChecks(plan),
  ];
  return { stage: "adapt", title: "Puerta 2 · Estructura y retorno arquitectónico", checks };
}

/** Gate 3 — Instalaciones: puntos eléctricos e hidrosanitarios presentes. */
export function gateInstallations(plan: FloorPlan): Gate {
  const wet = plan.rooms.filter((r) => ["bano", "cocina", "lavanderia"].includes(r.type)).map((r) => roomKey(r.name));
  const hydroInWet = plan.hydro?.points.filter((p) => wet.includes(roomKey(p.room))) ?? [];
  const hasTablero = plan.electrical?.points.some((p) => p.kind === "tablero") ?? false;
  const checks: GateCheck[] = [
    {
      id: "electrico",
      label: "Diseño eléctrico con puntos",
      pass: (plan.electrical?.points.length ?? 0) >= plan.rooms.length,
      detail: `${plan.electrical?.points.length ?? 0} puntos eléctricos en ${plan.rooms.length} espacios`,
      ref: "RETIE (diseño definitivo) — guía",
    },
    {
      id: "tablero",
      label: "Tablero eléctrico ubicado",
      pass: hasTablero,
      detail: hasTablero ? "Tablero posicionado" : "Falta ubicar el tablero principal",
      ref: "RETIE — guía",
    },
    {
      id: "hidro",
      label: "Puntos hidrosanitarios en zonas húmedas",
      pass: wet.length === 0 || hydroInWet.length >= wet.length,
      detail: `${hydroInWet.length} puntos en ${wet.length} zonas húmedas`,
      ref: "RAS (Res. 25476) — guía",
    },
  ];
  return { stage: "installations", title: "Puerta 3 · Instalaciones", checks };
}

/** Puerta de GEOMETRÍA SANEADA (review de exportaciones): el sanitizador
 *  ajusta en silencio — esta gate hace que lo ajustado se VEA y que cualquier
 *  residuo (solape, cuarto fuera de envolvente, MEP fuera del local) salga
 *  en el reporte en vez de dibujarse como si nada. */
export function gateSanitized(plan: FloorPlan): Gate {
  const { width: W, depth: D } = plan.outline;
  const fuera = plan.rooms.filter((r) => r.x < -0.01 || r.y < -0.01 || r.x + r.width > W + 0.01 || r.y + r.depth > D + 0.01);
  const solapes: string[] = [];
  for (let i = 0; i < plan.rooms.length; i++) {
    for (let j = i + 1; j < plan.rooms.length; j++) {
      const a = plan.rooms[i], b = plan.rooms[j];
      if (a.level !== b.level) continue;
      const ox = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
      const oy = Math.min(a.y + a.depth, b.y + b.depth) - Math.max(a.y, b.y);
      if (ox > 0.05 && oy > 0.05) solapes.push(`${a.name}×${b.name} ${ox.toFixed(2)}×${oy.toFixed(2)} m`);
    }
  }
  const mep = [...(plan.electrical?.points ?? []), ...(plan.hydro?.points ?? [])];
  const mepFuera = mep.filter((p) => p.x < -0.01 || p.x > W + 0.01 || p.y < -0.01 || p.y > D + 0.01);
  const checks: GateCheck[] = [
    {
      id: "dentro-envolvente",
      label: "Espacios dentro de la envolvente",
      pass: fuera.length === 0,
      detail: fuera.length === 0 ? `${plan.rooms.length} espacios dentro del outline` : `${fuera.length} fuera: ${fuera.map((r) => r.name).slice(0, 4).join(", ")}`,
      ref: "Sanitizador — clamps",
    },
    {
      id: "sin-solapes",
      label: "Sin solapes entre espacios",
      pass: solapes.length === 0,
      detail: solapes.length === 0 ? "Cero traslapes residuales" : `${solapes.length} solape(s): ${solapes.slice(0, 3).join(" · ")}`,
      ref: "Sanitizador — resolveOverlaps",
    },
    {
      id: "mep-dentro",
      label: "Puntos MEP dentro de la envolvente",
      pass: mepFuera.length === 0,
      detail: mepFuera.length === 0 ? `${mep.length} puntos dentro` : `${mepFuera.length} fuera del outline`,
      ref: "RETIE/RAS — ubicación",
    },
  ];
  return { stage: "sanitized", title: "Puerta 0 · Geometría saneada", checks };
}

/** Todas las gates acumuladas del expediente. */
export function allGates(plan: FloorPlan): Gate[] {
  return [gateSanitized(plan), gateDraft(plan), gateAdapt(plan), gateInstallations(plan)];
}

export function gateFails(gate: Gate): number {
  return gate.checks.filter((c) => !c.pass).length;
}
