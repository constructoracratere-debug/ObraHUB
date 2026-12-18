/**
 * MEDIDAS DEL PLANO DEL KIT — todo lo que se puede medir de un modelo, en cifras.
 *
 * El kit del proyecto guarda el plano que publicó el Diseño Arquitectónico con
 * TODAS sus dimensiones. Presupuesto, estructura y cronograma deben trabajar
 * sobre esas medidas y no sobre lo que alguien escriba a mano. Aquí se miden
 * una sola vez y se entregan como texto para el presupuesto.
 */
import { roomArea, totalArea, STRUCTURE_LABELS, type FloorPlan, type Room } from "@/lib/design/schema";

export type PlanMeasures = {
  name: string;
  levels: number;
  /** ancho × fondo de la planta (m) */
  width: number;
  depth: number;
  floorToFloor: number;
  /** suma de los interiores de todos los espacios del plano (m²) */
  interiorM2: number;
  /** área construida: planta × niveles (m²) */
  builtM2: number;
  footprintM2: number;
  perimeterM: number;
  /** muros exteriores + divisiones interiores, las dos caras del nivel tipo (m²) */
  wallGrossM2: number;
  /** huecos de puertas y ventanas (m²) */
  openingsM2: number;
  wallNetM2: number;
  doors: number;
  windows: number;
  structure: string;
  rooms: Array<{ name: string; level: number; area: number }>;
};

const r2 = (v: number) => Math.round(v * 100) / 100;

/** Altura de puerta y ventana cuando el plano no la trae (NSR-10 / práctica). */
const DOOR_H = 2.1;

export function measurePlan(plan: FloorPlan): PlanMeasures {
  const levels = Math.max(1, plan.levels || 1);
  const width = plan.outline?.width ?? 0;
  const depth = plan.outline?.depth ?? 0;
  const h = plan.floorToFloor || 2.5;
  const rooms = (plan.rooms ?? []).filter((r: Room) => r && typeof r.width === "number" && typeof r.depth === "number");
  // divisiones interiores: cada muro interior se comparte entre dos espacios → se cuenta una vez
  const interiorM = rooms.reduce((s, r) => s + r.width + r.depth, 0) / 2;
  const perimeter = 2 * (width + depth);
  const wallGrossM2 = r2((perimeter + interiorM) * h * levels);
  const doors = (plan.doors ?? []).length;
  const windows = (plan.windows ?? []).length;
  const openingsM2 = r2(
    doors * 0.8 * DOOR_H + (plan.windows ?? []).reduce((s, w) => s + (Number(w.width) || 0) * (Number(w.height) || 1.2), 0),
  );
  return {
    name: plan.name || "Proyecto",
    levels,
    width,
    depth,
    floorToFloor: h,
    interiorM2: totalArea({ ...plan, rooms }),
    builtM2: r2(width * depth * levels),
    footprintM2: r2(width * depth),
    perimeterM: r2(perimeter),
    wallGrossM2,
    openingsM2,
    wallNetM2: r2(Math.max(0, wallGrossM2 - openingsM2)),
    doors,
    windows,
    structure: (plan.structure?.system && STRUCTURE_LABELS[plan.structure.system]) || "por definir",
    rooms: rooms.map((r) => ({ name: r.name, level: r.level ?? 0, area: roomArea(r) })),
  };
}

const n = (v: number) => v.toLocaleString("es-CO", { maximumFractionDigits: 2 });

/** Las medidas como renglones en español: así viajan al presupuesto. */
export function planMeasuresText(m: PlanMeasures): string {
  const byLevel = new Map<number, number>();
  for (const r of m.rooms) byLevel.set(r.level, (byLevel.get(r.level) ?? 0) + r.area);
  const spaces = m.rooms.map((r) => `${r.name} ${n(r.area)} m²`).join("; ");
  return [
    `Plano del kit: "${m.name}" — ${m.rooms.length} espacios en ${m.levels} nivel(es), planta de ${n(m.width)} m × ${n(m.depth)} m, altura piso a piso ${n(m.floorToFloor)} m.`,
    `Área construida: ${n(m.builtM2)} m² (huella ${n(m.footprintM2)} m² por nivel). Suma de interiores del plano: ${n(m.interiorM2)} m².`,
    byLevel.size ? `Interiores por nivel: ${[...byLevel.entries()].sort((a, b) => a[0] - b[0]).map(([l, a]) => `nivel ${l + 1}: ${n(a)} m²`).join(", ")}.` : "",
    `Espacios y sus áreas: ${spaces || "sin detallar"}.`,
    `Perímetro exterior: ${n(m.perimeterM)} m. Muros exteriores + divisiones interiores: ${n(m.wallGrossM2)} m² de muro bruto en total (${m.levels} nivel(es) × ${n(m.floorToFloor)} m de altura).`,
    `Vanos: ${m.doors} puerta(s) y ${m.windows} ventana(s) = ${n(m.openingsM2)} m²; muro neto ${n(m.wallNetM2)} m².`,
    `Sistema estructural: ${m.structure}.`,
    "Estas medidas salen del modelo: úsalas como cantidades de obra y no las cambies por otras.",
  ].filter(Boolean).join("\n");
}

/** Mede un plano guardado en el kit (llega como JSON) y devuelve el texto; null si no es un plano válido. */
export function kitMeasuresText(raw: unknown): string | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Partial<FloorPlan>;
  if (p.version !== 2 || !Array.isArray(p.rooms) || p.rooms.length === 0 || !p.outline) return null;
  try {
    return planMeasuresText(measurePlan(p as FloorPlan));
  } catch {
    return null;
  }
}
