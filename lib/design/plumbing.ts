/**
 * 🚰 RED HIDROSANITARIA DETERMINÍSTICA — Tuberías, acoples y registros.
 *
 * Fuente única (SSOT) de la instalación hidráulica de la vivienda. Convierte
 * los PUNTOS de aparato del plan (plan.hydro.points) en una RED completa:
 *
 *   ALIMENTACIÓN  (agua potable, Título B RAS): acometida Ø13 mm mínimo →
 *                  montante → ramal a cada aparato (baja al aparato por detrás).
 *   DESAGÜE       (aguas residuales, Título J RAS): sifón bajo cada aparato →
 *                  bajante con PENDIENTE → registro de inspección → salida Ø4".
 *   ACOPLES       (IFCPIPEFITTING): codos 90° en cada cambio de dirección,
 *                  tees en cada derivación, collar de derivación en la acometida.
 *
 * Norma verificada en kb/raw/ras-titulo-b.txt y kb/raw/ras-titulo-j.txt
 * (PDF oficiales Minvivienda) — NO de memoria:
 *   • B: "El diámetro mínimo de la acometida domiciliaria debe ser de 13 mm."
 *   • B: acometidas < 25 mm "mediante el uso de collares de derivación".
 *   • J: "100 mm (4") para las conexiones domiciliarias" de alcantarillado.
 *   • J: registro / caja de inspección "que recibe la tubería de desagüe de
 *     la instalación sanitaria de cada vivienda".
 *
 * NOTA HONESTA: los diámetros de ramales INTERNOS (Ø1/2", Ø3", Ø4") son
 * práctica común de diseño domiciliario colombiano, NO un artículo literal del
 * RAS (que regula acometidas y redes). Se marcan como `source: "práctica"`.
 */

import type { FloorPlan, HydroPoint } from "./schema";

export type PipeKind = "alimentacion" | "desague" | "ventilacion";
export type FittingKind = "codo90" | "tee" | "collar" | "sifon" | "registro" | "acometida";

export type Pipe = {
  id: string;
  kind: PipeKind;
  /** extremos en coordenadas de plano (m); z absoluto desde NPT */
  from: [number, number, number];
  to: [number, number, number];
  /** diámetro EXTERIOR en metros */
  dia: number;
  material: string;
  fixture?: string;
  source: "RAS" | "práctica";
};

export type Fitting = {
  id: string;
  kind: FittingKind;
  at: [number, number, number];
  dia: number;
  material: string;
  source: "RAS" | "práctica";
};

export type PlumbingNetwork = {
  pipes: Pipe[];
  fittings: Fitting[];
  /** aparatos de origen que quedaron efectivamente conectados */
  connected: string[];
  /** salida de desagüe a la red pública (registro principal) */
  outlet: [number, number, number] | null;
  /** punto de acometida de agua potable */
  inlet: [number, number, number] | null;
  stats: { pipes: number; fittings: number; lengthM: number };
};

// Diámetros exteriores (m) — PVC presión para alimentación, PVC sanitario para desagüe
export const DIA = {
  acometida: 0.013,     // 13 mm — RAS B, mínimo legal acometida domiciliaria
  alimentacion: 0.0213, // 1/2" (21.3 mm) — práctica
  desagueAparato: 0.050, // 2" (50 mm) — práctica: lavamanos, lavadero, cocina
  desagueSanitario: 0.075, // 3" (75 mm) — práctica: inodoro
  desaguePrincipal: 0.100, // 4" (100 mm) — RAS J: conexión domiciliaria
  ventilacion: 0.050,   // 2" — práctica
} as const;

/** PENDIENTE de desagüe: 2 % (2 cm por metro) — autolimpieza en redes domiciliarias. */
export const DRAIN_SLOPE = 0.02;

const MAT_PRESION = "Tubería PVC presión";
const MAT_SANITARIO = "Tubería PVC sanitario";
const MAT_FITTING = "Acople PVC";

/** Alturas de conexión (m desde NPT) por aparato — práctica de instalación. */
const H_IN: Record<string, number> = { lavamanos: 0.75, sanitario: 0.20, ducha: 1.0, lavaplatos: 0.85, lavadero: 0.85, calentador: 1.5, punto_hidraulico: 0.15 };
const H_OUT: Record<string, number> = { lavamanos: 0.45, sanitario: 0.15, ducha: 0.0, lavaplatos: 0.55, lavadero: 0.55, calentador: 1.5, punto_hidraulico: 0.1 };
const DESAGUE_DIA: Record<string, number> = { sanitario: DIA.desagueSanitario, ducha: DIA.desagueAparato };

const len3 = (a: [number, number, number], b: [number, number, number]) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
const r3 = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Genera la red hidráulica completa de un nivel. Determinista: los mismos
 * puntos producen exactamente los mismos tubos, acoples y registros.
 */
export function buildPlumbingNetwork(plan: FloorPlan, level: number): PlumbingNetwork {
  const pts = (plan.hydro?.points ?? []).filter((p) => p.level === level);
  const pipes: Pipe[] = [];
  const fittings: Fitting[] = [];
  const connected: string[] = [];
  const { width: W, depth: D } = plan.outline;
  const z0 = level * plan.floorToFloor;

  if (pts.length === 0) return { pipes, fittings, connected, outlet: null, inlet: null, stats: { pipes: 0, fittings: 0, lengthM: 0 } };

  // ── Acometida y salida: esquina suroeste del plano (lindero con la vía) ──
  const inlet: [number, number, number] = [0.15, 0.15, z0 + 0.30];
  const outlet: [number, number, number] = [0.15, 0.15, z0 - 0.60];
  let n = 0;
  const id = (s: string) => `${s}${++n}`;

  const addPipe = (kind: PipeKind, from: [number, number, number], to: [number, number, number], dia: number, material: string, source: "RAS" | "práctica", fixture?: string) =>
    pipes.push({ id: id(kind === "alimentacion" ? "AP" : kind === "desague" ? "DP" : "VP"), kind, from, to, dia, material, source, ...(fixture ? { fixture } : {}) });
  const addFitting = (kind: FittingKind, at: [number, number, number], dia: number, source: "RAS" | "práctica") =>
    fittings.push({ id: id("FT"), kind, at, dia, material: MAT_FITTING, source });

  // Registro de inspección principal (RAS Título J: uno por vivienda)
  addFitting("registro", outlet, DIA.desaguePrincipal, "RAS");

  // Acometida: del lindero sube al colector troncal a nivel de zócalo (z0 + 0.15 m)
  const zTrunk = z0 + 0.15;
  const manifold: [number, number, number] = [inlet[0], inlet[1], zTrunk];
  addPipe("alimentacion", inlet, manifold, DIA.acometida, MAT_PRESION, "RAS");
  addFitting("acometida", inlet, DIA.acometida, "RAS");
  addFitting("collar", manifold, DIA.acometida, "RAS");

  // Colector troncal único a lo largo del eje Y (de la acometida al aparato más lejano)
  const maxY = Math.max(inlet[1], ...pts.map((p) => p.y));
  const trunkEnd: [number, number, number] = [inlet[0], maxY, zTrunk];
  if (Math.abs(maxY - inlet[1]) > 0.05) {
    addPipe("alimentacion", manifold, trunkEnd, DIA.acometida, MAT_PRESION, "RAS");
  }

  // ── Por cada aparato: ramal ortogonal 90° de alimentación + desagüe con pendiente ─────
  for (const p of pts) {
    const hIn = H_IN[p.kind] ?? 0.75;
    const hOut = H_OUT[p.kind] ?? 0.3;
    const dOut = DESAGUE_DIA[p.kind] ?? DIA.desagueAparato;

    // ALIMENTACIÓN ORTOGONAL 90°: Tee en colector troncal → ramal en X → codo 90° → subida vertical al aparato
    const teeAt: [number, number, number] = [inlet[0], p.y, zTrunk];
    const foot: [number, number, number] = [p.x, p.y, zTrunk];
    const tap: [number, number, number] = [p.x, p.y, z0 + hIn];
    addFitting("tee", teeAt, DIA.alimentacion, "práctica");
    if (Math.abs(p.x - inlet[0]) > 0.05) {
      addPipe("alimentacion", teeAt, foot, DIA.alimentacion, MAT_PRESION, "práctica", p.kind);
    }
    addFitting("codo90", foot, DIA.alimentacion, "práctica");
    addPipe("alimentacion", foot, tap, DIA.alimentacion, MAT_PRESION, "práctica", p.kind);
    addFitting("codo90", tap, DIA.alimentacion, "práctica");

    // DESAGÜE: sifón → tubo con pendiente → baja al registro principal
    const sifon: [number, number, number] = [p.x, p.y, z0 + hOut];
    addFitting("sifon", sifon, dOut, "práctica");
    // Recorre ortogonalmente (eje X + codo 90° + eje Y) hacia el registro bajando al 2 %
    const dx = Math.abs(outlet[0] - p.x);
    const dy = Math.abs(outlet[1] - p.y);
    const flat = dx + dy;
    const drop = Math.min(hOut + 0.55, flat * DRAIN_SLOPE + 0.10);
    const low: [number, number, number] = [p.x, p.y, z0 + hOut - drop];
    const corner: [number, number, number] = [outlet[0], p.y, low[2] - dx * DRAIN_SLOPE];
    const exit: [number, number, number] = [outlet[0], outlet[1], corner[2] - dy * DRAIN_SLOPE];
    addPipe("desague", sifon, low, dOut, MAT_SANITARIO, "práctica", p.kind);
    addFitting("codo90", low, dOut, "práctica");
    if (dx > 0.05 && dy > 0.05) {
      addPipe("desague", low, corner, dOut, MAT_SANITARIO, "práctica", p.kind);
      addFitting("codo90", corner, dOut, "práctica");
      addPipe("desague", corner, exit, dOut, MAT_SANITARIO, "práctica", p.kind);
    } else {
      addPipe("desague", low, exit, dOut, MAT_SANITARIO, "práctica", p.kind);
    }
    addFitting("tee", exit, dOut, "práctica");

    // VENTILACIÓN: del desagüe sube hasta encima de la cubierta (evita sifonaje)
    if (level === 0) {
      const ventTop: [number, number, number] = [p.x, p.y, z0 + plan.floorToFloor * Math.max(1, plan.levels) + 0.5];
      addPipe("ventilacion", sifon, ventTop, DIA.ventilacion, MAT_SANITARIO, "práctica", p.kind);
      addFitting("codo90", ventTop, DIA.ventilacion, "práctica");
    }
    connected.push(`${p.kind}@${p.room}`);
  }

  // Bajante principal → registro → salida a la red (Ø4" RAS)
  const stackFoot: [number, number, number] = [outlet[0], outlet[1], outlet[2] + 0.2];
  addPipe("desague", stackFoot, outlet, DIA.desaguePrincipal, MAT_SANITARIO, "RAS");

  const lengthM = r3(pipes.reduce((s, q) => s + len3(q.from, q.to), 0));
  return {
    pipes: pipes.map((q) => ({ ...q, from: q.from.map(r3) as [number, number, number], to: q.to.map(r3) as [number, number, number] })),
    fittings: fittings.map((q) => ({ ...q, at: q.at.map(r3) as [number, number, number] })),
    connected,
    outlet,
    inlet,
    stats: { pipes: pipes.length, fittings: fittings.length, lengthM },
  };
}

/** Red completa de todos los niveles. */
export function buildPlumbingAllLevels(plan: FloorPlan): PlumbingNetwork[] {
  return Array.from({ length: Math.max(1, plan.levels) }, (_, lvl) => buildPlumbingNetwork(plan, lvl));
}

// ─────────────────────────────────────────────────────────────────────────────
// VERIFICADOR RAS — cada regla inspecciona la RED generada (mismo objeto que
// va al IFC). Devuelve hallazgos con el artículo citado.
// ─────────────────────────────────────────────────────────────────────────────

export type RasFinding = {
  rule: string;
  ok: boolean;
  requirement: string;
  measured: string;
};

export function checkRas(net: PlumbingNetwork, hydroPoints: HydroPoint[]): RasFinding[] {
  const out: RasFinding[] = [];
  const fixtures = hydroPoints.length;

  // 1. Conectividad: cada aparato debe tener su ramal de alimentación Y desagüe
  const fed = new Set(net.pipes.filter((p) => p.kind === "alimentacion" && p.fixture).map((p) => p.fixture));
  const drained = new Set(net.pipes.filter((p) => p.kind === "desague" && p.fixture).map((p) => p.fixture));
  const unconnected = hydroPoints.filter((p) => !fed.has(p.kind) || !drained.has(p.kind)).map((p) => `${p.kind}@${p.room}`);
  out.push({
    rule: "RAS B/J — conectividad",
    ok: fixtures === 0 || unconnected.length === 0,
    requirement: "Todo aparato sanitario debe quedar conectado a la red de agua potable y a la de desagüe (sin puntos sueltos).",
    measured: fixtures === 0 ? "Sin aparatos hidráulicos en este nivel." : unconnected.length === 0 ? `${fixtures}/${fixtures} aparatos con alimentación y desagüe.` : `${unconnected.length} aparatos sin conexión: ${unconnected.slice(0, 3).join(", ")}`,
  });

  // 2. Diámetro mínimo de acometida (RAS Título B: 13 mm)
  const feed = net.pipes.filter((p) => p.kind === "alimentacion");
  const thin = feed.filter((p) => p.dia < DIA.acometida - 1e-6);
  out.push({
    rule: "RAS B — acometida Ø ≥ 13 mm",
    ok: feed.length === 0 || thin.length === 0,
    requirement: "El diámetro mínimo de la acometida domiciliaria debe ser de 13 mm.",
    measured: feed.length === 0 ? "Sin alimentación en este nivel." : thin.length === 0 ? `${feed.length} tramos de alimentación ≥ Ø13 mm.` : `${thin.length} tramos por debajo de Ø13 mm.`,
  });

  // 3. Salida de desagüe Ø4" (RAS Título J: 100 mm conexiones domiciliarias)
  const mains = net.pipes.filter((p) => p.kind === "desague" && !p.fixture);
  const badMain = mains.filter((p) => p.dia < DIA.desaguePrincipal - 1e-6);
  out.push({
    rule: "RAS J — salida desagüe Ø ≥ 100 mm (4\")",
    ok: mains.length === 0 || badMain.length === 0,
    requirement: "Se adopta 100 mm (4\") para las conexiones domiciliarias de alcantarillado.",
    measured: mains.length === 0 ? "Sin bajante principal." : badMain.length === 0 ? `${mains.length} tramo(s) principal(es) ≥ Ø100 mm.` : `${badMain.length} tramos principales < Ø100 mm.`,
  });

  // 4. Pendiente de desagüe ≥ 2 % en tramos horizontales.
  //    Tolerancia 1 mm de desnivel: las coordenadas se redondean a 1 mm al
  //    emitir, y en tramos cortos eso puede recortar la pendiente un 0.02 %.
  const SLOPE_TOL_M = 0.001;
  const drains = net.pipes.filter((p) => p.kind === "desague");
  const isHorizontal = (p: Pipe) => Math.hypot(p.to[0] - p.from[0], p.to[1] - p.from[1]) >= 0.2;
  const flatBad = drains.filter((p) => {
    if (!isHorizontal(p)) return false;
    const horiz = Math.hypot(p.to[0] - p.from[0], p.to[1] - p.from[1]);
    const fall = p.from[2] - p.to[2];
    return fall + SLOPE_TOL_M < horiz * DRAIN_SLOPE;
  });
  out.push({
    rule: "RAS J — pendiente de desagüe ≥ 2 %",
    ok: flatBad.length === 0,
    requirement: "Los tramos horizontales de desagüe deben guardar pendiente suficiente para autolimpieza (se adopta 2 % en instalación domiciliaria).",
    measured: flatBad.length === 0 ? `${drains.filter(isHorizontal).length} tramos horizontales con pendiente ≥ 2 %.` : `${flatBad.length} tramos horizontales sin pendiente.`,
  });

  // 5. Registro de inspección presente (RAS Título J: uno por vivienda)
  const hasRegistro = net.fittings.some((f) => f.kind === "registro");
  out.push({
    rule: "RAS J — registro de inspección",
    ok: fixtures === 0 || hasRegistro,
    requirement: "Debe existir un registro o caja de inspección que reciba la tubería de desagüe de la instalación sanitaria de la vivienda.",
    measured: hasRegistro ? "Registro de inspección en la salida." : "Sin registro de inspección.",
  });

  return out;
}
